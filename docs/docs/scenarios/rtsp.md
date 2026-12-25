---
sidebar_position: 3
---

# RTSP

XIU supports publishing and subscribing **H.264 / H.265 / AV1 (RFC 9628) / AAC / Opus / G.711 (PCMA / PCMU)** streams over both **TCP (Interleaved)** and **UDP**, with zero-copy integration into `xiu-core` for full cross-protocol conversion to RTMP, WebRTC (WHEP), SRT, MoQ, HTTP-FLV, and HLS / LL-HLS.

## Push (Publish)

### Over TCP (Interleaved Mode)

```shell
ffmpeg -re -stream_loop -1 -i test.mp4 \
  -c:v copy -c:a copy \
  -rtsp_transport tcp \
  -f rtsp "rtsp://127.0.0.1:5544/live/test"
```

### Over UDP

```shell
ffmpeg -re -stream_loop -1 -i test.mp4 \
  -c:v copy -c:a copy \
  -f rtsp "rtsp://127.0.0.1:5544/live/test"
```

With token authentication enabled, append `?token=123` to the URL.

## Play (Subscribe)

### Over TCP

```shell
ffplay -rtsp_transport tcp -i "rtsp://127.0.0.1:5544/live/test"
```

### Over UDP

```shell
ffplay -i "rtsp://127.0.0.1:5544/live/test"
```

## Pull Remote RTSP Stream (IP Camera / NVR)

You can dynamically pull an RTSP stream from a remote IP camera or upstream RTSP server into XIU and distribute it via RTMP, WebRTC, SRT, MoQ, HTTP-FLV, or HLS — no extra `relay_enabled` flag is needed in v2 config.

1. Ensure `[api]` (and any desired egress protocols such as `[hls]`, `[webrtc]`, `[httpflv]`) are enabled in `config.toml`.
2. Start a pull job via the [Management HTTP API](../httpapi/http-api.md#rtsp-pull-relays):

```shell
curl -X POST http://127.0.0.1:8000/api/relays/rtsp-pull \
  -H "Content-Type: application/json" \
  -d '{
    "id": "cam-01",
    "app": "live",
    "stream": "camera1",
    "server_address": "192.168.1.50:554"
  }'
```

3. Stop the pull job when no longer needed:

```shell
curl -X DELETE http://127.0.0.1:8000/api/relays/rtsp-pull/cam-01
```
