---
sidebar_position: 1
title: Non-Blocking Structured Logging & Cross-Task Tracing in XIU
description: How XIU designs non-blocking structured logging, zero-allocation trace_id propagation across 7 streaming protocols, and zero-disconnect live stream hot-debugging.
---

# Non-Blocking Structured Logging & Cross-Task Tracing in XIU

Observability in a high-concurrency live media server is deceptively tricky. A single server handles thousands of concurrent TCP/UDP/QUIC connections across RTMP, RTSP, WebRTC, SRT, MoQ, HTTP-FLV, and HLS — where blocking a Tokio worker thread on synchronous disk I/O can cause frame jitter, and losing session context across `tokio::spawn` boundaries makes diagnosing a single stalled stream nearly impossible.

In **XIU v0.18.0**, we redesigned the logging subsystem from the ground up around Rust's `tracing` ecosystem. This post walks through the architecture, design trade-offs, configuration options, and live production debugging workflows.

---

## 1. Architecture Overview

XIU's logging architecture follows four core principles:

1. **Facade / Subscriber Decoupling**: All `protocol/*` and `library/*` crates depend **only** on the lightweight `tracing` facade (never `tracing-subscriber` or `tracing-appender`). When used as standalone Rust SDK crates, they never hijack the host application's global logger. The global subscriber, file rotation, and background writer live exclusively in `application/xiu/src/logger.rs`.
2. **Non-Blocking Background Disk I/O**: File output uses `tracing_appender::non_blocking` paired with `rolling::Builder`. Tokio worker threads only format events in memory and push them into a non-blocking channel; a dedicated background thread flushes them to disk in batches. On graceful shutdown (`SIGINT` / `SIGTERM`), holding `LoggerGuard` (`#[must_use]`) until `service.shutdown().await` completes ensures buffered logs are flushed cleanly before process exit.
3. **Zero-Allocation `TraceId` & Unified Two-Layer Spans**: Every client session and shared background stream job carries a structured `tracing::Span` with consistent field names across all 7 protocols.
4. **Zero-Disconnect Runtime Hot-Reload (`HotFilter`)**: Through `GET/PUT /api/log`, operators can dynamically adjust log filters — including retroactively turning on `debug` or `trace` for an **already-active** live stream without restarting the server or disconnecting the publisher.

```mermaid
flowchart TD
    App["application/xiu<br/>logger.rs: HotFilter (reload) + Console / Non-Blocking Rolling File<br/>api.rs: GET/PUT /api/log + HTTP X-Trace-Id Middleware"]

    subgraph Protocols["Protocol Layer (tracing facade + commonlib::trace)"]
        RTMP["RTMP / Enhanced RTMP"]
        FLV["HTTP-FLV"]
        HLS["HLS / CMAF / LL-HLS"]
        RTSP["RTSP (TCP & UDP)"]
        WebRTC["WebRTC (WHIP / WHEP)"]
        SRT["SRT"]
        MoQ["MoQ (QUIC & WebTransport)"]
    end

    subgraph Core["Core & Common Layer"]
        Hub["xiu-core (Hub)<br/>Webhook Span Propagation + Audio Bridge stream_job"]
        Common["commonlib::trace<br/>Stack-Allocated TraceId & Anti-Injection Extractor"]
    end

    App --> Protocols & Core
    Protocols --> Hub & Common
    Hub --> Common
```

Third-party crates that still emit standard `log::*` records (such as the Sans-IO WebRTC stack) are automatically captured via `tracing-log` and inherit the active session's `trace_id` and span fields.

---

## 2. Configuration

### Precedence Order

XIU resolves the initial log filter directive in the following order of precedence:

1. `RUST_LOG` environment variable (highest priority)
2. `[log].filter` in `config.toml`
3. `[log].level` in `config.toml` or CLI `--log <level>` (defaults to `"info"`)

### CLI Quick Start

```shell
xiu --rtmp 1935 --httpflv 8080 --api 8000 --log debug
```

Or override fine-grained targets via `RUST_LOG`:

```shell
RUST_LOG="info,rtmp=debug,xwebrtc=debug" xiu -c config.toml
```

### TOML Configuration

```toml title="config.toml"
[log]
level = "info"                     # trace | debug | info | warn | error
# filter = "info,rtmp=debug"       # Optional fine-grained EnvFilter directive (RUST_LOG overrides)
format = "text"                    # "text" (default) | "json" (flattened structured JSON)
console = true                     # Write to stdout (can stay enabled alongside [log.file])

[log.file]
enabled = false                    # Enable non-blocking rotating file output
rotate = "day"                     # "day" | "hour" | "minute" | "never"
path = "./logs"                    # Output directory (created automatically)
max_files = 7                      # Keep latest N rotated files (0 disables cleanup)
prefix = "xiu"                     # Pattern: <prefix>.YYYY-MM-DD.log
```

Key behaviors:
- **Dual Output**: `console = true` remains enabled even when `[log.file].enabled = true`, so you can inspect stdout locally while persisting files to disk.
- **ANSI Handling**: Console output automatically enables ANSI colors only when stdout is an interactive TTY (`IsTerminal`); file output always disables ANSI escape codes (`with_ansi(false)`) to keep log files clean.
- **Local RFC3339 Timestamps**: Timestamps are formatted with `ChronoLocal` (`YYYY-MM-DDTHH:MM:SS.mmm±HH:MM`), avoiding POSIX `localtime_r` multi-threaded fallback issues under Tokio.

For the complete v2 configuration schema, see [Configuration File](../docs/configurations/config-file.md#log).

---

## 3. Output Formats: Text vs JSON

### Text Format (`format = "text"`)

Compact and human-readable for local development and terminal debugging:

```text
2026-12-25T20:30:12.418+08:00  INFO session{trace_id=a3f91c0200000042 proto="rtmp" peer=127.0.0.1:54321 stream="live/demo" gen=1}: rtmp::session::server_session: stream published
2026-12-25T20:30:12.421+08:00  INFO session{trace_id=a3f91c0200000042 proto="rtmp" peer=127.0.0.1:54321 stream="live/demo" gen=1}: xiu_core::hub: webhook delivered event="on_publish"
```

### JSON Format (`format = "json"`)

Designed for production log pipelines (Loki, ELK, Vector, Datadog). XIU enables `flatten_event(true)` and `with_current_span(true)` (with `with_span_list(false)` to keep payloads compact), placing the active span fields directly under `span`:

```json
{
  "timestamp": "2026-12-25T20:30:12.418+08:00",
  "level": "INFO",
  "message": "stream published",
  "target": "rtmp::session::server_session",
  "span": {
    "name": "session",
    "trace_id": "a3f91c0200000042",
    "proto": "rtmp",
    "peer": "127.0.0.1:54321",
    "stream": "live/demo",
    "gen": 1
  }
}
```

---

## 4. Structured Tracing & Cross-Task `trace_id`

### Zero-Heap-Allocation `TraceId`

High-traffic gateways handle frequent short-lived requests (e.g., LL-HLS `.m4s` segments or health probes). In `commonlib::trace`, both internal and external trace identifiers are stack-allocated `Copy` types with **zero heap allocation**:

- **`TraceId`**: Fixed 16-byte lowercase hexadecimal buffer (`[u8; 16]`), generated via a process-seeded SplitMix64 mixer over an `AtomicU64` counter.
- **`SpanTraceId`**: Fixed 64-byte stack buffer supporting both internal `TraceId` values and validated upstream HTTP headers.

### Upstream `X-Trace-Id` Propagation & Anti-Injection Validation

All HTTP-based entry points (Management API, HTTP-FLV, HLS, and WebRTC WHIP/WHEP) automatically inspect incoming `X-Trace-Id` (falling back to `X-Request-Id`) and echo `X-Trace-Id` back in the HTTP response headers.

To prevent CRLF log injection and oversized memory abuse, `SpanTraceId::from_header_or_next` enforces a strict whitelist:
- Length must be within `1..=64` bytes (after trimming HTTP OWS `' '` / `'\t'`).
- Every byte must belong to `[0-9a-zA-Z._-]`.
- Any invalid input (newlines, ANSI escape sequences, spaces, quotes, non-ASCII, or > 64 bytes) is silently discarded and replaced with a freshly generated 16-hex internal `TraceId`.

### Two-Layer Span Contract: `session` vs `stream_job`

Across all protocols, XIU enforces a strict two-layer span model and never creates spans inside per-frame or per-packet media hot loops:

1. **`session` (Per-Client Connection / Request)**:
   - Created immediately on connection accept or HTTP request entry with `trace_id`, `proto`, and `peer`.
   - Dynamic fields `stream` and `gen` (stream generation counter) start as `field::Empty` and are populated via `Span::current().record(...)` once the protocol handshake resolves the target stream.
   - All child tasks spawned for that session (`tokio::spawn` and `JoinSet::spawn`) propagate the span using `.instrument(Span::current())` — never `span.enter()` across `.await`.
2. **`stream_job` (Shared Stream-Level Background Task)**:
   - Tasks shared across multiple viewers — such as on-demand HLS muxers (`hls_mux`), on-demand Opus/AAC audio transcoding bridges (`audio_bridge`), and static/dynamic RTMP/RTSP relays — **must not** inherit the first viewer's `trace_id`.
   - Instead, each gets an independent `stream_job` span (`trace_id`, `job`, `stream`, `gen`), cleanly separating shared stream lifecycle logs from individual viewer sessions.

| Component / Protocol | Span Type | Standard Fields | Propagation Highlights |
| :--- | :--- | :--- | :--- |
| **RTMP** | `session` / `stream_job` | `trace_id`, `proto="rtmp"`, `peer`, `stream`, `gen` | Dynamically records `stream`/`gen` on `publish`/`play`; `PullClient`/`PushClient` use `stream_job`. |
| **HTTP-FLV** | `session` | `trace_id`, `proto="httpflv"`, `peer`, `stream`, `gen` | Extracts `X-Trace-Id`; records `stream`/`gen` upon Hub subscription. |
| **HLS / LL-HLS** | `session` / `stream_job` | HTTP: `trace_id`, `proto="hls"`, `method`, `uri`<br/>Muxer: `trace_id`, `job="hls_mux"`, `stream`, `gen` | Axum middleware extracts & echoes `X-Trace-Id`; background muxer & S3 uploads run under independent `stream_job`. |
| **RTSP** | `session` / `stream_job` | `trace_id`, `proto="rtsp"`, `peer`, `stream`, `gen` | Propagates `session` span into UDP `spawn_udp_reader` / `spawn_udp_drain` tasks; pull relays use `stream_job`. |
| **WebRTC (WHIP/WHEP)** | `session` | `trace_id`, `proto="whip"\|"whep"`, `peer`, `stream`, `gen` | Stores `TraceId` in `SessionHandle` so `POST`, background Sans-IO media loop, Trickle ICE `PATCH`, and `DELETE` share one `trace_id`. |
| **SRT** | `session` | `trace_id`, `proto="srt"`, `peer`, `sockid`, `stream`, `gen` | Propagates into SRT connection timer and send/recv child tasks. |
| **MoQ** | `session` | `trace_id`, `proto="moq"`, `peer`, `mode`, `stream`, `gen` | Propagates across QUIC/WebTransport session `JoinSet` tasks (`ingest`, `egress`, `end_watchers`). |
| **Hub (`xiu-core`)** | `stream_job` / Propagated | `job="audio_bridge"`, `stream`, `gen` | Async webhook queue carries the triggering caller's `tracing::Span`, so webhook delivery/retry logs retain the originating session's `trace_id`. |
| **Management API** | `session` | `trace_id`, `proto="api"`, `method`, `path` | Extracts & echoes `X-Trace-Id`; audit logs for stream kicks, relays, and `/api/log` updates carry the request's `trace_id`. |

---

## 5. Runtime Hot-Reload & Zero-Disconnect Live Debugging

In production, globally switching a busy media server to `debug` or `trace` causes a log storm. XIU solves this with a custom reloadable filter layer (`HotFilter`) exposed through the management HTTP API (see [HTTP API](../docs/httpapi/http-api.md#runtime-log-filter)).

### Inspect Current Filter

```shell
curl http://127.0.0.1:8000/api/log
```

```json
{ "filter": "info" }
```

### Hot-Update Filter

```shell
curl -X PUT http://127.0.0.1:8000/api/log \
  -H "Content-Type: application/json" \
  -d '{ "filter": "info,rtmp=debug,xwebrtc=debug" }'
```

If the directive syntax is invalid, XIU returns `400 Bad Request` and leaves the active filter untouched.

### Targeted Debugging on an Already-Active Stream

Standard `EnvFilter` span matching only evaluates span fields when a span is created — which means a long-lived RTMP or WebRTC session that started before a reload would miss new span-scoped rules.

XIU's `HotFilter` caches recorded span fields in `Registry` span extensions and retroactively evaluates span-scoped rules against active spans. This lets you enable `debug` or `trace` on a **single live stream** or a **single `trace_id`** with zero restarts and zero viewer disconnects:

```shell
# Turn on debug logging ONLY for stream "live/test" (even if already publishing)
curl -X PUT http://127.0.0.1:8000/api/log \
  -H "Content-Type: application/json" \
  -d '{ "filter": "info,[{stream=\"live/test\"}]=debug" }'

# Turn on trace logging ONLY for a specific session trace_id
curl -X PUT http://127.0.0.1:8000/api/log \
  -H "Content-Type: application/json" \
  -d '{ "filter": "info,[{trace_id=\"a3f91c0200000042\"}]=trace" }'

# Restore default level after troubleshooting
curl -X PUT http://127.0.0.1:8000/api/log \
  -H "Content-Type: application/json" \
  -d '{ "filter": "info" }'
```

---

## 6. Production Best Practices

### Recommended Production Config

For containerized or systemd deployments with centralized log collection (Loki / ELK / Vector), use JSON output with file rotation and retention limits:

```toml
[log]
level = "info"
format = "json"
console = false      # Set true if your container runtime collects stdout instead of files

[log.file]
enabled = true
rotate = "day"       # Use "hour" for very high-volume nodes
path = "/var/log/xiu"
max_files = 7
prefix = "xiu"
```

### Fast Incident Triage with `jq`

Because every JSON log line includes `span.trace_id` and `span.stream`, correlating an entire publish → webhook → play → disconnect timeline takes a single command:

```shell
# Follow all events for a specific stream
tail -f /var/log/xiu/xiu.$(date +%F).log | jq 'select(.span.stream == "live/demo")'

# Trace a single session across protocol handlers and async webhooks
jq 'select(.span.trace_id == "a3f91c0200000042")' /var/log/xiu/xiu.$(date +%F).log
```

Combined with `PUT /api/log` targeted hot-reloading and Prometheus `/metrics`, you can go from alerting on a stream anomaly to inspecting its exact frame/signaling events in seconds — without ever interrupting live traffic.
