---
sidebar_position: 7
---

# HLS / CMAF fMP4 / LL-HLS

XIU supports three HLS packaging variants, two lifecycle trigger modes, native **HTTPS + HTTP/2** (ALPN `h2` + `http/1.1`), VOD recording, and optional **S3-compatible** cloud upload.

## Packaging Variants (`variant`)

| `variant` | Container | Video Codecs | Typical Latency | Notes |
| :--- | :--- | :--- | :---: | :--- |
| `"mpegts"` *(default)* | MPEG-TS (`.ts`) | H.264, H.265 | 6–15s | Maximum compatibility with all HLS players. |
| `"fmp4"` | CMAF fMP4 (`init.mp4` + `.m4s`) | H.264, H.265 (`hvc1`), AV1 (`av01`) | 4–10s | Modern CMAF packaging with AV1 support. |
| `"low_latency"` | CMAF fMP4 + Partial Segments | H.264, H.265 (`hvc1`), AV1 (`av01`) | **1–3s** | Full **LL-HLS** with blocking playlist reload (`_HLS_msn` / `_HLS_part`), `#EXT-X-PRELOAD-HINT`, and delta updates (`_HLS_skip`). |

## Trigger Modes (`mode`)

- **`"on_demand"` *(default)***: Remuxing starts only when the first HLS viewer requests the playlist, and automatically stops after `idle_timeout_secs` (default `15s`) of inactivity — saving CPU and disk I/O when no HLS viewers are watching.
- **`"eager_record"`**: Starts segmenting immediately when the stream is published. Automatically activated whenever `record = true` or `[hls.s3] enabled = true`.

## Low-Latency HLS (LL-HLS) Configuration

```toml
[hls]
enabled = true
bind = "0.0.0.0"
port = 8443
variant = "low_latency"
mode = "on_demand"
idle_timeout_secs = 15
fragment = 2              # Target parent segment duration in seconds (1..=2 recommended)
part_duration_ms = 200    # Partial segment duration in ms (100..=1000, must be < fragment * 1000)
live_ts_count = 6         # Sliding window parent segment count

# Native HTTPS + HTTP/2 (required by Safari / iOS for LL-HLS)
tls_cert = "/path/to/fullchain.pem"
tls_key  = "/path/to/privkey.pem"
```

:::tip Safari / iOS & HTTP/2
Apple's LL-HLS specification requires **HTTPS + HTTP/2** for Safari and iOS native playback. Setting both `tls_cert` and `tls_key` enables built-in `rustls` TLS with ALPN `h2` + `http/1.1` directly inside XIU (validated fail-fast on startup). You can also terminate TLS/HTTP2 in front of XIU with Nginx or Caddy.
:::

## Playback URL

```text
http(s)://<host>:<port>/<app>/<stream>/<stream>.m3u8
```

Example:

```shell
ffplay -i http://127.0.0.1:8081/live/test/test.m3u8
```

For HLS recording and S3 object storage uploads, see [Recording & S3 Upload](../record/introduction.md).
