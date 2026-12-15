---
sidebar_position: 7
---

# HTTP-FLV & Enhanced FLV

XIU delivers low-latency HTTP-FLV streams from any ingest protocol (RTMP, RTSP, WebRTC WHIP, SRT, MoQ) with full **Enhanced FLV** support for modern codecs (`hvc1`, `av01`, `Opus`) as well as backward compatibility for legacy HEVC players.

## Configuration

```toml
[httpflv]
enabled = true
bind = "0.0.0.0"
port = 8080
legacy_hevc = false   # false (default): standard Enhanced FLV ('hvc1'); true: legacy CodecID=12 (0x1C)
```

## Playback URL

```text
http://<host>:8080/<app>/<stream>.flv
```

Example with `ffplay`:

```shell
ffplay -i http://127.0.0.1:8080/live/test.flv
```

## Query Parameters

| Parameter | Values | Description |
| :--- | :--- | :--- |
| `hevc` | `enhanced` \| `legacy` | Per-request override for H.265 encapsulation (`hvc1` Enhanced FLV vs legacy `CodecID=12` / `0x1C`). Overrides `legacy_hevc` in `config.toml`. |
| `audio` | `opus` | Request zero-transcode **Opus** audio passthrough in Enhanced FLV when the source stream carries Opus (otherwise defaults to AAC for maximum player compatibility). |
| `token` | `<string>` | Token for `[httpflv.auth]` verification when enabled. |

### Examples

```shell
# Force legacy HEVC (0x1C) for older flv.js / Jessibuca players
ffplay -i "http://127.0.0.1:8080/live/hevc_test.flv?hevc=legacy"

# Standard Enhanced FLV with AV1 + zero-transcode Opus
ffplay -i "http://127.0.0.1:8080/live/av1_test.flv?audio=opus"
```
