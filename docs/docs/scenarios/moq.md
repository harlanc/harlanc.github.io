---
sidebar_position: 6
---

# Media over QUIC (MoQ)

XIU includes **`xmoq`**, a pure safe Rust Media over QUIC stack built directly on `quinn` and `xiu-core` (`Hub` + `GopRingBuffer`), implementing **IETF `moqt-22`**, **MSF (`draft-01`)**, and **LOC (`draft-04`)** with zero third-party relay dependencies.

## Standards & Capabilities

- **Single-Port Dual-ALPN Transport**: One UDP port (default `4443`) multiplexes **HTTP/3 WebTransport** (`ALPN: h3`, `WT-Protocol: moqt-22`) for browsers and **Raw QUIC** (`ALPN: moqt-22`) for native clients.
- **Catalog & Container**:
  - **MSF (`draft-ietf-moq-msf-01`, backward-compatible with `draft-00`)** on the `"catalog"` track (`packaging = "loc"`, `initDataList` / `initRef`).
  - **LOC (`draft-ietf-moq-loc-04`)** microsecond presentation timestamps carrying **H.264 (`avc1`)**, **H.265 (`hvc1`)**, **AV1 (`av01`)**, **Opus (`opus`)**, and **AAC (`mp4a.40.2`)**.
- **Dual Ingest & Transparent `.msf` Routing**:
  - Accepts both `PUBLISH_NAMESPACE (0x06)` reverse-subscription (`moq.dev` / WebCodecs) and direct `PUBLISH (0x1D)` push.
  - Automatically strips trailing `.msf` broadcast suffixes when mapping to `xiu-core`'s `StreamKey(app, stream)` for seamless `5×7` remuxing, while advertising `<stream>.msf` to `SUBSCRIBE_NAMESPACE (0x50)` live discovery clients.
- **Zero-Setup 13-Day ECDSA TLS**: When `tls_cert` / `tls_key` are omitted, XIU automatically generates a Chrome WebTransport-compatible **13-day ECDSA P-256** self-signed certificate and serves its SHA-256 fingerprint at `GET /certificate.sha256` (with `Access-Control-Allow-Origin: *`).
- **On-Demand Audio Bridging**: Delivers native Opus/AAC with zero transcoding by default, or requests on-demand transcoding per connection via `?audio=aac` or `?audio=opus`.

## Configuration

Enable `[moq]` in `config.toml` (or pass `-m 4443` via CLI):

```toml
[moq]
enabled = true
bind = "0.0.0.0"
port = 4443              # UDP QUIC (ALPN: h3 + moqt-22); same-port TCP serves /certificate.sha256 & Web UI when web_ui = true
web_ui = true
initial_gops = 1
ring_capacity = 2048
# Optional TLS certificate chain & private key (auto-generates 13-day ECDSA P-256 self-signed cert when omitted):
# tls_cert = "/path/to/fullchain.pem"
# tls_key  = "/path/to/privkey.pem"
```

Or start via CLI:

```shell
xiu -m 4443 -r 1935 -w 8900 -f 8080 -s 8081 -l info
```

## Built-in WebTransport + WebCodecs Web UI

When `web_ui = true` (default), XIU serves zero-dependency browser pages directly on the same TCP port (`http://<host>:4443`):

| Endpoint | Description |
| :--- | :--- |
| `GET /certificate.sha256` | Leaf certificate SHA-256 hex fingerprint (`CORS: *`) for self-signed WebTransport bootstrapping |
| `GET /{app}/{stream}` | Built-in **WebTransport + WebCodecs Player** (`VideoDecoder` + `AudioDecoder`) |
| `GET /{app}/{stream}/publish` | Built-in **WebTransport + WebCodecs Publisher** (`VideoEncoder` + `AudioEncoder`) |

### Play in Browser

1. Open `http://localhost:4443/live/test` in Chrome or Edge.
2. Click **Connect & Play** (the page automatically fetches `/certificate.sha256` when using the built-in self-signed certificate).
3. Use **Unmute Audio** / **Disconnect** as needed.

![MoQ Built-in WebCodecs Player](/img/docs/scenarios/moq/moq_play.png)

### Publish from Browser

1. Open `http://localhost:4443/live/test/publish` in Chrome or Edge.
2. Select a media source: **Camera + Mic**, **Screen Share**, or **Local File (MP4/WebM)**.
3. Choose the video codec (**H.264 `avc1`**, **H.265 `hvc1`**, or **AV1 `av01`**) and resolution (`640x360`, `1280x720`, or `1920x1080` @ 30fps).
4. Click **Start Publish**.

![MoQ Built-in WebCodecs Publisher](/img/docs/scenarios/moq/moq_publish.png)

:::note Browser Requirements
WebTransport and WebCodecs require a **Secure Context** (`https://` or `http://localhost`). For remote access over a non-localhost domain or IP, configure `tls_cert` and `tls_key` with a trusted certificate.
:::

## CLI Probe (`moq_probe`)

XIU ships with a native Rust `moq_probe` example in the `xmoq` crate for testing both HTTP/3 WebTransport and Raw QUIC (`moqt://`):

```shell
# Run in-process WebTransport <-> Hub <-> Raw QUIC self-test
cargo run -p xmoq --example moq_probe -- selftest

# Publish over HTTP/3 WebTransport (auto-fetches /certificate.sha256)
cargo run -p xmoq --example moq_probe -- publish --url http://127.0.0.1:4443/live/test.msf --video h264 --audio opus

# Subscribe over Raw QUIC (ALPN: moqt-22)
cargo run -p xmoq --example moq_probe -- subscribe --url moqt://127.0.0.1:4443/live/test

# Subscribe with on-demand Opus -> AAC audio transcoding
cargo run -p xmoq --example moq_probe -- subscribe --url "moqt://127.0.0.1:4443/live/test?audio=aac"
```

## Authentication

When `[moq.auth]` is enabled, pass the token via any of the following (checked in priority order):

1. Connection URL / `SETUP` `PATH` query string: `?token=<token>`
2. Per-request MOQT `AUTHORIZATION_TOKEN (0x03)` parameter
3. Connection-level `SETUP` `AUTHORIZATION_TOKEN (0x03)` parameter

## Cross-Protocol Interoperability

Streams published via MoQ are immediately available over **RTMP / Enhanced RTMP, RTSP, WebRTC (WHEP), SRT, HTTP-FLV, and HLS / LL-HLS**, and streams ingested via any of those protocols can be played back over MoQ (both HTTP/3 WebTransport and Raw QUIC).
