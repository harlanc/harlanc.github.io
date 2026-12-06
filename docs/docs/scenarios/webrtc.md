---
sidebar_position: 4
---

# WebRTC (WHIP / WHEP)

XIU implements standard **WHIP** (WebRTC-HTTP Ingestion Protocol) and **WHEP** (WebRTC-HTTP Egress Protocol) for sub-second browser and OBS streaming.

## Supported Codecs & Interoperability

- **Video**: H.264, H.265, and **AV1 (AOM AV1 RTP v1.0)**
- **Audio**: Opus, G.711 (PCMA / PCMU)
- **Cross-Protocol Bridging**:
  - WHIP streams can be played directly via Enhanced RTMP, RTSP, SRT, HTTP-FLV, and HLS / LL-HLS.
  - Streams ingested via RTMP, RTSP, or SRT can be played via WHEP in browsers with automatic on-demand **AAC → Opus** audio transcoding (when compiled with the default `audio-transcode` feature).

## Push via OBS (WHIP)

OBS **30.0+** supports WHIP natively.

![Push WHIP](/img/docs/scenarios/webrtc/obs_whip_push_en.png)

Configure OBS **Service = WHIP**:
- **Server**: `http://127.0.0.1:8900/whip?app=live&stream=test`
- **Bearer Token**: optional token when `[webrtc.auth]` is enabled (you can also pass `&token=123` in the query string).

## Play in Browser (WHEP)

The WHEP endpoint is:

```text
POST http://127.0.0.1:8900/whep?app=live&stream=test
```

You can test playback quickly with the bundled demo client:

1. Copy the files from `protocol/webrtc/src/clients/` (`index.html`, `whep.js`) into the same directory as the `xiu` binary (already included in the official Docker image).
2. Open `http://localhost:8900` in your browser.
3. Enter `app` (`live`), `stream` (`test`), and optional `token`.
4. Click **Start WHEP** to play with sub-second latency.

![Play Whep](/img/docs/scenarios/webrtc/play_whep.png)
