---
sidebar_position: 5
---

# SRT (Pure Safe Rust Live SRT)

XIU includes a pure safe Rust Live SRT implementation (`xsrt`) with zero C/C++ FFI dependencies. It supports MPEG-TS ingest and egress over UDP with Live ARQ, **StreamID routing**, configurable latency, and **AES-128 / 192 / 256** encryption.

## Configuration

Enable `[srt]` in `config.toml` (or pass `-u 9000` via CLI):

```toml
[srt]
enabled = true
bind = "0.0.0.0"
port = 9000
latency_ms = 120
# Optional AES encryption (passphrase must be 10..=79 characters)
# passphrase = "my-secret-passphrase"
# pbkeylen = 16          # 16 (AES-128) | 24 (AES-192) | 32 (AES-256)
initial_gops = 1
ring_capacity = 2048
```

## StreamID Routing Format

XIU follows the standard SRT Access Control StreamID convention:

- **Publish**: `#!::r=<app>/<stream>,m=publish`
- **Subscribe (Play)**: `#!::r=<app>/<stream>,m=request`

When `[srt.auth]` is enabled, include the token in StreamID or URL parameters as configured.

## Push (Publish)

### FFmpeg

```shell
ffmpeg -re -stream_loop -1 -i test.mp4 \
  -c:v copy -c:a copy \
  -f mpegts "srt://127.0.0.1:9000?streamid=#!::r=live/test,m=publish"
```

### FFmpeg with AES Passphrase & Custom Latency

```shell
ffmpeg -re -stream_loop -1 -i test.mp4 \
  -c:v copy -c:a copy \
  -f mpegts "srt://127.0.0.1:9000?streamid=#!::r=live/test,m=publish&passphrase=my-secret-passphrase&pbkeylen=16&latency=120000"
```

### OBS Studio

In OBS **Settings → Stream → Service: Custom**:
- **Server**: `srt://127.0.0.1:9000?streamid=#!::r=live/test,m=publish&latency=120000`
- **Stream Key**: *(leave empty)*

## Play (Subscribe)

```shell
ffplay -i "srt://127.0.0.1:9000?streamid=#!::r=live/test,m=request"
```

With AES encryption:

```shell
ffplay -i "srt://127.0.0.1:9000?streamid=#!::r=live/test,m=request&passphrase=my-secret-passphrase&pbkeylen=16"
```

## Cross-Protocol Interoperability

Streams published via SRT are immediately available for playback over **RTMP / Enhanced RTMP, RTSP, WebRTC (WHEP), MoQ, HTTP-FLV, and HLS / LL-HLS**, and streams published via any of those protocols can be played over SRT.
