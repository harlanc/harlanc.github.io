---
sidebar_position: 1
---

# Protocol Conversion (Remuxing)

Powered by the zero-copy **`xiu-core` microkernel**, every ingest protocol publishes canonical media frames into a shared `GopRingBuffer` keyed by a unified `StreamKey` (`<app>/<stream>`). Any enabled egress protocol can subscribe to that stream simultaneously with zero redundant frame copies.

## 5×7 Conversion Matrix

Rows represent **ingest (publish / pull)** protocols and columns represent **egress (play)** protocols:

| Ingest \ Egress | RTMP / E-RTMP | RTSP | WebRTC (WHEP) | SRT | HTTP-FLV | HLS / LL-HLS | MoQ (`moqt-22` + MSF) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **RTMP / Enhanced RTMP** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **RTSP (TCP / UDP)** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **WebRTC (WHIP)** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **SRT (Live ARQ)** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **MoQ (`moqt-22` + MSF)** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

## Codec Interoperability

| Track | Supported Codecs | Notes |
| :--- | :--- | :--- |
| **Video** | H.264 (`avc1`), H.265 (`hvc1` & legacy `CodecID=12`), AV1 (`av01`) | AV1 supported end-to-end across Enhanced RTMP, WebRTC (AOM RTP v1.0), MoQ (`LOC`), HTTP-FLV (Enhanced FLV), and CMAF / LL-HLS. |
| **Audio** | AAC (`mp4a`), Opus (`Opus`), G.711 (`PCMA`/`PCMU` in WebRTC) | Zero-transcode passthrough whenever ingest and egress share the same codec. |

## On-Demand Audio Transcoding Bridge (`Opus ↔ AAC`)

When `xiu` is compiled with the default `audio-transcode` feature:

- **AAC ingest → WebRTC (WHEP) egress**: `xiu-core` lazily spawns a single shared `AAC → Opus` bridge per stream only when at least one WebRTC viewer subscribes, and shuts it down automatically when all Opus viewers disconnect.
- **Opus ingest (WHIP / Enhanced RTMP / RTSP / MoQ) → AAC-only egress (legacy RTMP / HTTP-FLV / MPEG-TS HLS / SRT)**: `xiu-core` lazily spawns a single shared `Opus → AAC` bridge only when needed.
- **Zero-transcode Opus & AAC paths**: Enhanced RTMP (`Opus` FourCC), RTSP, WebRTC, MoQ (native passthrough, or explicit `?audio=aac|opus` override), and HTTP-FLV with `?audio=opus` deliver Opus frames directly without transcoding.

## Instant Playback (`GopRingBuffer`)

Each stream maintains an in-memory lock-free `GopRingBuffer` holding the latest sequence headers (SPS/PPS/VPS/AV1 `av1C`, AAC `ASC`) and configurable GOPs (`initial_gops`, default `1`). New subscribers start immediately from a keyframe without waiting for the next IDR interval.
