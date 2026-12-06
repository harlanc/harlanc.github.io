---
sidebar_position: 3
---

# Migrating from v1 to v2

Starting with **v0.15.0 / v0.16.0**, XIU moved to a zero-copy microkernel (`xiu-core`) with a strict **v2 TOML** configuration schema, a redesigned **RESTful HTTP API**, and unified **Webhooks**.

This guide summarizes all breaking changes when upgrading from **v0.14.x (v1)** to **v0.15+ / v0.16 (v2)**.

## 1. Strict Fail-Fast Configuration Loading

- Only `.toml` configuration files are accepted.
- Every config struct uses `#[serde(deny_unknown_fields)]`: any leftover v1 key will immediately fail startup with a clear error message instead of being silently ignored.
- All enabled TCP/UDP listeners and HLS TLS certificate/key pairs are validated and pre-bound synchronously before any protocol worker starts.

## 2. Configuration Schema Changes

| v1 (≤ v0.14) | v2 (≥ v0.15 / v0.16) | Notes |
| :--- | :--- | :--- |
| `[httpapi]` | `[api]` | Added `enabled`, `bind` (**defaults to `127.0.0.1`**), and `token` (Bearer auth). |
| `[httpnotify]` | `[webhooks]` | Added `timeout_ms` and `on_hls`. `on_publish` is now **synchronous admission control**. |
| `[authsecret]` | `[auth]` | Added optional `push_password` to separate publish and subscribe passwords. |
| `[rtmp] gop_num`, `gop_max_frame_num` | `[rtmp] initial_gops`, `ring_capacity` | Controls `GopRingBuffer` (defaults: `initial_gops = 1`, `ring_capacity = 2048`). |
| `[rtsp] relay_enabled` | *(removed)* | RTSP pull relay manager is always available via the management API. |
| `[hls] need_record` | `[hls] record` | Added `variant` (`mpegts`/`fmp4`/`low_latency`), `mode` (`on_demand`/`eager_record`), `idle_timeout_secs`, `fragment`, `part_duration_ms`, `live_ts_count`, `tls_cert`/`tls_key`, `[hls.s3]`. |
| `[httpflv]` | `[httpflv] legacy_hevc` | Defaults to `false` (standard Enhanced FLV `hvc1`). Set `true` or pass `?hevc=legacy` for legacy players. |
| *(no `bind` option)* | `bind = "0.0.0.0"` on every protocol | Explicit bind IP supported on all protocol listeners. |
| *(none)* | `[srt]` | New pure Rust Live SRT listener section. |

### Side-by-Side Example

```toml title="Old v1 config (v0.14)"
[rtmp]
enabled = true
port = 1935
gop_num = 1

[hls]
enabled = true
port = 8081
need_record = true

[httpapi]
port = 8000

[httpnotify]
enabled = true
on_publish = "http://127.0.0.1:3001/on_publish"

[authsecret]
key = "secret-key"
password = "secret-password"
```

```toml title="New v2 config (v0.16)"
[rtmp]
enabled = true
bind = "0.0.0.0"
port = 1935
initial_gops = 1
ring_capacity = 2048

[hls]
enabled = true
bind = "0.0.0.0"
port = 8081
variant = "mpegts"
mode = "eager_record"
record = true

[api]
enabled = true
bind = "127.0.0.1"
port = 8000
token = "replace-with-strong-token"

[webhooks]
enabled = true
timeout_ms = 3000
on_publish = "http://127.0.0.1:3001/on_publish"

[auth]
key = "secret-key"
password = "secret-password"
```

## 3. Management HTTP API Changes

The v1 RPC-style endpoints and `{ error_code, desp, data }` envelope have been replaced by standard RESTful routes and HTTP status codes (`200`, `201`, `400`, `401`, `404`, `409`):

| v1 Endpoint | v2 Endpoint | Description |
| :--- | :--- | :--- |
| `GET /api/query_whole_streams` | `GET /api/streams` | List active streams (supports `?top=N&app=live`) |
| `POST /api/query_stream` | `GET /api/streams/{app}/{stream}` | Inspect a single stream |
| `POST /kick_off_client` | `DELETE /api/streams/{app}/{stream}` | Kick an active published stream |
| `POST /api/start_relay_stream` | `POST /api/relays/rtsp-pull` | Start an RTSP pull relay |
| `POST /api/stop_relay_stream` | `DELETE /api/relays/rtsp-pull/{id}` | Stop an RTSP pull relay |
| *(none)* | `GET /api/relays/rtsp-pull` | List active RTSP pull relays (credentials redacted) |
| *(none)* | `GET /healthz` | Health check (`{"status":"ok"}`) |
| *(none)* | `GET /metrics` | Prometheus text exposition metrics |

See [HTTP API](../httpapi/http-api.md) for full request/response examples.

## 4. Webhook Payload & Admission Changes

- **Flat JSON schema**: Replaced nested enum wrappers (`{"Publish": {"identifier": {"Rtmp": ...}}}`) with a uniform flat JSON object:
  ```json
  {
    "event": "on_publish",
    "app": "live",
    "stream": "test",
    "protocol": "rtmp",
    "remote_addr": "127.0.0.1:57792"
  }
  ```
- **Synchronous `on_publish`**: Returning any non-`2xx` HTTP status (or timing out after `timeout_ms`) immediately rejects the publish handshake — you no longer need to accept the stream and call kick afterward.

See [Webhooks](../httpcallback/http-callback.md) for details.

## 5. Default Behavior & CLI Changes

- **HLS On-Demand Mode**: `[hls]` now defaults to `mode = "on_demand"` (segments are only generated while viewers are active and cleaned up after `idle_timeout_secs`). Set `record = true` or `mode = "eager_record"` if you want segments generated immediately on publish.
- **CLI Flags**: Added `-u, --srt <port>` and `-a, --api <port>`. Passing `-c, --config` together with individual port flags is now rejected.
