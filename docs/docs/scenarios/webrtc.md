---
sidebar_position: 4
---

# WebRTC (WHIP / WHEP)

XIU implements standard **WHIP** (WebRTC-HTTP Ingestion Protocol) and **WHEP** (WebRTC-HTTP Egress Protocol) for sub-second browser and OBS streaming, and includes a **built-in zero-dependency Web UI** served directly on the WebRTC signaling port.

## Supported Codecs & Interoperability

- **Video**: H.264, H.265, and **AV1 (AOM AV1 RTP v1.0)**
- **Audio**: Opus, G.711 (PCMA / PCMU)
- **Cross-Protocol Bridging**:
  - WHIP streams can be played directly via Enhanced RTMP, RTSP, SRT, **MoQ**, HTTP-FLV, and HLS / LL-HLS.
  - Streams ingested via RTMP, RTSP, SRT, or **MoQ** can be played via WHEP in browsers with automatic on-demand **AAC → Opus** audio transcoding (when compiled with the default `audio-transcode` feature).

## Single-UDP-Port Multiplexing & NAT Deployment

XIU's WebRTC engine (`xwebrtc`) is built on a **Sans-IO** architecture with `ICE-Lite` and **single-UDP-port multiplexing**:

- **Minimal firewall footprint**: All concurrent WHIP/WHEP media sessions share a single pre-bound UDP port (`udp_port`, defaulting to the HTTP signaling `port`, i.e. `8900/tcp` + `8900/udp`), eliminating ephemeral UDP port ranges.
- **1:1 NAT / Cloud deployment**: Set `public_ips` in `[webrtc]` to advertise your server's public IPv4/IPv6 address(es) as ICE Host Candidates when running behind cloud NAT or Docker port mapping:

```toml
[webrtc]
enabled = true
bind = "0.0.0.0"
port = 8900
# udp_port = 8900
public_ips = ["203.0.113.10"]
```

## Signaling Endpoints

XIU accepts standard HTTP `POST` (SDP Offer → `201 Created` SDP Answer), `PATCH` (Trickle ICE), and `DELETE` (session teardown) on any of the following path conventions:

```text
POST http://127.0.0.1:8900/whip?app=live&stream=test
POST http://127.0.0.1:8900/whip/live/test
POST http://127.0.0.1:8900/live/test/whip

POST http://127.0.0.1:8900/whep?app=live&stream=test
POST http://127.0.0.1:8900/whep/live/test
POST http://127.0.0.1:8900/live/test/whep
```

## Built-in WHIP / WHEP Web UI

No external static files or frontend build steps are required — the built-in browser player and publisher are served automatically on the `[webrtc]` port (default `8900`):

| Endpoint | Description |
| :--- | :--- |
| `GET /{app}/{stream}` (or `GET /`) | Built-in **WHEP Player** |
| `GET /{app}/{stream}/publish` (or `GET /publish`) | Built-in **WHIP Publisher** (Camera + Mic, Screen Share, or Local File) |

### Play in Browser (WHEP)

1. Open `http://localhost:8900/live/test` (or `http://localhost:8900/`) in your browser.
2. Confirm `app` (`live`), `stream` (`test`), and optional `token`.
3. Click **Connect & Play** for sub-second playback.

![WebRTC Built-in WHEP Player](/img/docs/scenarios/webrtc/play_whep.png)

### Publish from Browser (WHIP)

1. Open `http://localhost:8900/live/test/publish` (or `http://localhost:8900/publish`) in your browser.
2. Select the source: **Camera + Mic**, **Screen Share**, or **Local File (MP4/WebM)**.
3. Choose the preferred video codec (**H.264**, **H.265 (HEVC)**, or **AV1**) and resolution (`640x360`, `1280x720`, or `1920x1080` @ 30fps).
4. Click **Start Publish**.

![WebRTC Built-in WHIP Publisher](/img/docs/scenarios/webrtc/publish_whip.png)

## Push via OBS (WHIP)

OBS **30.0+** supports WHIP natively.

![Push WHIP](/img/docs/scenarios/webrtc/obs_whip_push_en.png)

Configure OBS **Service = WHIP**:
- **Server**: `http://127.0.0.1:8900/whip?app=live&stream=test`
- **Bearer Token**: optional token when `[webrtc.auth]` is enabled (you can also pass `&token=123` in the query string).
