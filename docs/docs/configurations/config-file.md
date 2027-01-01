---
sidebar_position: 2
---

# Configuration File (v2 TOML)

XIU uses a strict **v2 TOML** configuration schema (`#[serde(deny_unknown_fields)]`). Unknown or legacy v1 fields fail fast on startup, and all configured TCP/UDP ports (plus HLS and MoQ TLS PEM files) are validated and pre-bound before serving traffic.

:::tip Upgrading from v0.14 or earlier?
See the [v1 → v2 Migration Guide](./migration-v2.md) for a complete field-by-field mapping.
:::

## Complete Example

```toml title="config.toml"
# xiu v2 configuration (StreamKey = "<app>/<stream>")

[runtime]
mode = "multi"           # "multi" (default, multi-thread Tokio) | "current" (single-thread Tokio, lowest CPU under single-core load)
# worker_threads = 4     # Optional worker thread count when mode = "multi" (defaults to CPU core count)
merged_write_ms = 100    # TCP egress (HTTP-FLV/RTMP/RTSP-TCP) steady-state coalescing window in ms (0 disables; auto-disabled for RTSP-UDP)
gop_cache = true         # Retain recent GOPs when no readers are attached (false = 0-GOP cache, lowest idle RSS)

[rtmp]
enabled = true
bind = "0.0.0.0"
port = 1935
initial_gops = 1
ring_capacity = 2048

[rtsp]
enabled = true
bind = "0.0.0.0"
port = 5544

[webrtc]
enabled = true
bind = "0.0.0.0"
port = 8900              # HTTP signaling (/whip, /whep) & built-in browser publish/play Web UI (TCP)
# udp_port = 8900        # Optional single multiplexed WebRTC media UDP port (defaults to `port`, i.e. 8900/udp)
# public_ips = ["203.0.113.10"] # Optional 1:1 NAT public IP(s) advertised as ICE Host Candidates

[srt]
enabled = true
bind = "0.0.0.0"
port = 9000
latency_ms = 120
# passphrase = "optional-10-to-79-char-secret"
# pbkeylen = 16
initial_gops = 1
ring_capacity = 2048

[moq]
enabled = true
bind = "0.0.0.0"
port = 4443              # UDP QUIC (ALPN: h3 + moqt-22); same-port TCP serves /certificate.sha256 & WebCodecs UI
web_ui = true
initial_gops = 1
ring_capacity = 2048
# tls_cert = "/path/to/fullchain.pem"
# tls_key  = "/path/to/privkey.pem"

[httpflv]
enabled = true
bind = "0.0.0.0"
port = 8080
legacy_hevc = false

[hls]
enabled = true
bind = "0.0.0.0"
port = 8081
variant = "mpegts"       # "mpegts" (default) | "fmp4" | "low_latency"
mode = "on_demand"       # "on_demand" | "eager_record"
idle_timeout_secs = 15
record = false
fragment = 2
part_duration_ms = 200
live_ts_count = 6
# tls_cert = "/path/to/fullchain.pem"
# tls_key  = "/path/to/privkey.pem"

[api]
enabled = true
bind = "127.0.0.1"
port = 8000
# token = "replace-with-strong-bearer-token"

[webhooks]
enabled = false
timeout_ms = 3000
# on_publish = "http://127.0.0.1:3001/on_publish"
# on_unpublish = "http://127.0.0.1:3001/on_unpublish"
# on_play = "http://127.0.0.1:3001/on_play"
# on_stop = "http://127.0.0.1:3001/on_stop"
# on_hls = "http://127.0.0.1:3001/on_hls"

[auth]
key = ""
password = ""
# push_password = ""

[log]
level = "info"           # trace | debug | info | warn | error
# filter = "info,rtmp=debug" # Optional fine-grained EnvFilter directive (RUST_LOG env overrides)
format = "text"          # "text" (default) | "json" (structured JSON with flattened active span fields)
console = true           # Output to stdout (can remain enabled alongside [log.file])

[log.file]
enabled = false
rotate = "day"           # "day" | "hour" | "minute" | "never"
path = "./logs"
max_files = 7            # Retain latest N rotated log files (0 disables cleanup)
prefix = "xiu"           # File pattern: <prefix>.YYYY-MM-DD.log
```

---

## Section Reference

### `[runtime]`

Controls Tokio runtime threading and `xiu-core` ring-buffer delivery defaults. Environment variables override CLI flags, which override `config.toml` (`ENV > CLI > config.toml > defaults`).

```toml
[runtime]
mode = "multi"           # "multi" (default) | "current" (single-thread Tokio; alias "single")
# worker_threads = 4     # Optional worker thread count when mode = "multi" (must be >= 1)
merged_write_ms = 100    # Steady-state TCP coalescing window in ms (default: 100; 0 disables)
gop_cache = true         # Retain recent GOPs when no readers are attached (default: true)
```

| Field | Env Override | Default | Description |
| :--- | :--- | :---: | :--- |
| `mode` | `XIU_RUNTIME` (or `--runtime`) | `"multi"` | `"multi"` scales crypto-heavy workloads (WebRTC/MoQ/SRT-AES) across cores; `"current"` eliminates cross-core scheduling overhead and cuts CPU by 35%–55% under single-core loads. |
| `worker_threads` | `XIU_WORKER_THREADS` | CPU cores | Optional Tokio worker thread count when `mode = "multi"`. |
| `merged_write_ms` | `XIU_MERGED_WRITE_MS` | `100` | Coalesces steady-state frames for HTTP-FLV, RTMP, and RTSP-over-TCP to reduce `writev` syscalls. Initial GOP always flushes immediately (zero TTFF penalty); automatically disabled (`0`) for RTSP-over-UDP. |
| `gop_cache` | `XIU_GOP_CACHE` | `true` | When `true`, idle streams retain the latest 3 GOPs (enabling instant playback and immediate on-demand HLS first-segment cut). When `false` (0-GOP), idle frames are dropped immediately and cached history is purged when the last reader disconnects. |

### `[rtmp]`

```toml
[rtmp]
enabled = true          # Enable RTMP / Enhanced RTMP server (default: true when section present)
bind = "0.0.0.0"        # Bind IP address (default: "0.0.0.0")
port = 1935             # Listening port (default: 1935)
initial_gops = 1        # Number of cached GOPs sent on subscriber join for instant playback (default: 1)
ring_capacity = 2048    # GopRingBuffer frame capacity (default: 2048)

# Optional static pull (origin relay when stream is not locally published)
[rtmp.pull]
enabled = false
address = "192.168.0.1"
port = 1935

# Optional static push (repush published streams to one or more remote RTMP nodes)
[[rtmp.push]]
enabled = false
address = "localhost"
port = 1936

[rtmp.auth]
pull_enabled = false
push_enabled = false
algorithm = "simple"    # "simple" | "md5"
```

### `[rtsp]`

```toml
[rtsp]
enabled = true          # Enable RTSP server (TCP Interleaved + UDP)
bind = "0.0.0.0"
port = 554              # Default: 554 (use 5544 for non-root)

[rtsp.auth]
pull_enabled = false
push_enabled = false
algorithm = "simple"
```

### `[webrtc]`

```toml
[webrtc]
enabled = true                  # Enable Sans-IO WebRTC WHIP/WHEP signaling & single-UDP-port media server
bind = "0.0.0.0"                # Bind IP address (default: "0.0.0.0")
port = 8900                     # HTTP signaling (/whip, /whep) & built-in Web UI TCP port (default: 8900)
# udp_port = 8900               # Optional single multiplexed media UDP port (defaults to `port`, pre-bound at startup)
# public_ips = ["203.0.113.10"] # Optional 1:1 NAT public IP(s) advertised as ICE Host Candidates

[webrtc.auth]
pull_enabled = false
push_enabled = false
algorithm = "simple"
```

### `[srt]`

```toml
[srt]
enabled = true          # Enable Pure Safe Rust Live SRT UDP listener
bind = "0.0.0.0"
port = 9000             # Default: 9000
latency_ms = 120        # TSBPD live latency in milliseconds (default: 120)
passphrase = "my-secret-passphrase" # Optional: 10..=79 chars for AES encryption
pbkeylen = 16           # Optional: AES key size in bytes (16 = AES-128, 24 = AES-192, 32 = AES-256)
max_packet_size = 1500  # Maximum UDP payload size (default: 1500)
max_flow_window = 8192  # Maximum packet flight window (default: 8192)
initial_gops = 1        # Initial GOPs replayed to new SRT subscribers (default: 1)
ring_capacity = 2048    # GopRingBuffer capacity for SRT-published streams (default: 2048)

[srt.auth]
pull_enabled = false
push_enabled = false
algorithm = "simple"
```

### `[moq]`

```toml
[moq]
enabled = true          # Enable Media over QUIC (moqt-22 over HTTP/3 WebTransport & Raw QUIC)
bind = "0.0.0.0"        # Bind IP address (default: "0.0.0.0", dual-stack upgraded to "[::]")
port = 4443             # UDP QUIC port & optional same-port TCP HTTP helper (default: 4443)
web_ui = true           # Serve GET /certificate.sha256 & built-in WebCodecs UI on same TCP port (default: true)
initial_gops = 1        # Initial cached GOPs replayed to new MoQ subscribers (default: 1)
ring_capacity = 2048    # GopRingBuffer capacity for MoQ-published streams (default: 2048)

# Optional PEM certificate chain & private key.
# Both must be set together or both omitted (auto-generates a 13-day ECDSA P-256 self-signed cert when omitted):
# tls_cert = "/path/to/fullchain.pem"
# tls_key  = "/path/to/privkey.pem"

[moq.auth]
pull_enabled = false
push_enabled = false
algorithm = "simple"
```

### `[httpflv]`

```toml
[httpflv]
enabled = true
bind = "0.0.0.0"
port = 8080             # Default: 8080
legacy_hevc = false     # false (default): standard Enhanced FLV ('hvc1'); true: legacy CodecID=12 (0x1C)

[httpflv.auth]
pull_enabled = false
algorithm = "simple"
```

### `[hls]`

```toml
[hls]
enabled = true
bind = "0.0.0.0"
port = 8081             # Default: 8081
variant = "mpegts"      # "mpegts" (default) | "fmp4" (CMAF) | "low_latency" (LL-HLS)
mode = "on_demand"      # "on_demand" (default, starts on first viewer) | "eager_record" (starts on publish)
idle_timeout_secs = 15  # Idle timeout to reclaim on_demand remuxer when no viewers remain (default: 15)
record = false          # Keep segments and generate VOD playlist (vod_<stream>.m3u8); forces eager_record
path = "./"             # Optional output directory for HLS files
fragment = 2            # Target segment duration in seconds (>= 1; 1..=2 recommended for low_latency)
part_duration_ms = 200  # LL-HLS partial segment min duration in ms (100..=1000, must be < fragment * 1000)
aof_ratio = 5           # Optional audio-only segment duration ratio
live_ts_count = 6       # Sliding window parent segment count (default: 6)
prefix = ""             # Optional URL prefix for playlist segment entries

# Optional native HTTPS + HTTP/2 (ALPN h2 + http/1.1, required for Safari/iOS LL-HLS)
# Both must be set together or both omitted:
tls_cert = "/path/to/fullchain.pem"
tls_key = "/path/to/privkey.pem"

[hls.auth]
pull_enabled = false
algorithm = "simple"

# Optional S3-compatible object storage upload (AWS S3, MinIO, Cloudflare R2, etc.)
# Enabling S3 automatically switches HLS trigger mode to eager_record.
[hls.s3]
enabled = false
bucket = "my-live-bucket"
region = "us-east-1"
access_key = "AKIA..."              # Optional: falls back to AWS default credential chain
secret_key = "..."                  # Optional
endpoint = "http://127.0.0.1:9000"  # Optional: custom S3-compatible endpoint
prefix = "hls/"                     # Optional key prefix inside the bucket
```

### `[api]`

```toml
[api]
enabled = true
bind = "127.0.0.1"      # Default: loopback only for security
port = 8000             # Default: 8000
token = "strong-secret" # Optional Bearer token (Authorization: Bearer <token>)
```

:::warning Security Note
If you bind `[api]` to a non-loopback address (such as `0.0.0.0`) without setting `token`, XIU logs a warning on startup. Always configure `token` or place the API behind a trusted reverse proxy in production.
:::

### `[webhooks]`

```toml
[webhooks]
enabled = true
timeout_ms = 3000                                   # HTTP timeout in ms (default: 3000)
on_publish = "http://127.0.0.1:3001/on_publish"     # Synchronous admission check (non-2xx rejects publish)
on_unpublish = "http://127.0.0.1:3001/on_unpublish" # Async notification
on_play = "http://127.0.0.1:3001/on_play"           # Async notification
on_stop = "http://127.0.0.1:3001/on_stop"           # Async notification
on_hls = "http://127.0.0.1:3001/on_hls"             # Async notification on HLS segment generation
```

### `[auth]`

Shared secret settings used by per-protocol `[<proto>.auth]` blocks. See [Authentication](../authentication/introduction.md).

```toml
[auth]
key = ""                # Secret key for "md5" algorithm: md5("{key}{stream_name}")
password = ""           # Shared password for "simple" algorithm (pull & default push)
push_password = ""      # Optional: separate password for push when using "simple" algorithm
```

### `[log]`

XIU uses non-blocking structured `tracing` logging with cross-task `trace_id` propagation and runtime hot-reload via `GET/PUT /api/log` (see [HTTP API](../httpapi/http-api.md#runtime-log-filter)).

```toml
[log]
level = "info"               # "trace" | "debug" | "info" | "warn" | "error" (default: "info")
# filter = "info,rtmp=debug" # Optional fine-grained EnvFilter directive (RUST_LOG env var takes precedence)
format = "text"              # "text" (default) | "json" (structured JSON with flattened span fields & trace_id)
console = true               # Output to stdout (default: true; can remain enabled alongside [log.file])

[log.file]
enabled = false              # Write logs to rotating files via a non-blocking background writer
rotate = "day"               # "day" (default) | "hour" | "minute" | "never"
path = "./logs"              # Directory for log files (default: "./logs")
max_files = 7                # Retain latest N rotated log files (default: 7; 0 disables cleanup)
prefix = "xiu"               # File prefix, e.g. <prefix>.YYYY-MM-DD.log (default: "xiu")
```
