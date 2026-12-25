---
sidebar_position: 1
---

# HTTP Management API & Prometheus Metrics

XIU provides a non-blocking RESTful management HTTP API and a built-in **Prometheus `/metrics`** exporter.

Configure `[api]` in your `config.toml` (see [Configuration File](../configurations/config-file.md#api)) or pass `-a 8000` via CLI.

```toml
[api]
enabled = true
bind = "127.0.0.1"
port = 8000
token = "replace-with-strong-bearer-token"
```

## Authentication

When `[api].token` is configured, **every endpoint** requires a Bearer token (verified in constant time):

```shell
curl -H "Authorization: Bearer replace-with-strong-bearer-token" \
  http://127.0.0.1:8000/api/streams
```

Unauthorized requests return `401 Unauthorized` with `WWW-Authenticate: Bearer`.

---

## Endpoints

### Health Check

```shell
curl http://127.0.0.1:8000/healthz
```

Response (`200 OK`):

```json
{ "status": "ok" }
```

---

### List Active Streams

Query all active streams along with aggregate hub stats. Supports optional `?top=N` (sorted by subscriber count & ingress bytes) and `?app=<app>` filters.

```shell
curl "http://127.0.0.1:8000/api/streams?top=10&app=live"
```

Response (`200 OK`):

```json
{
  "stats": {
    "active_streams": 1,
    "active_subscribers": 3,
    "publishes_total": 4,
    "kicks_total": 0
  },
  "streams": [
    {
      "app": "live",
      "stream": "test",
      "generation": 1,
      "source_protocol": "rtmp",
      "uptime_ms": 42180,
      "readers": 3,
      "in_bytes": 12451840,
      "in_frames": 2530,
      "out_bytes": 37355520,
      "out_frames": 7590,
      "video": {
        "codec": "h264",
        "width": 1280,
        "height": 720
      },
      "audio": {
        "codec": "aac",
        "sample_rate": 48000,
        "channels": 2
      },
      "aac_bridge_active": false,
      "opus_bridge_active": true
    }
  ]
}
```

---

### Get Single Stream

```shell
curl http://127.0.0.1:8000/api/streams/live/test
```

Returns `200 OK` with a single `StreamSnapshot` object, or `404 Not Found` if the stream is not active.

---

### Kick Active Stream

Disconnects the publisher and closes the stream's ring buffer, triggering an `on_unpublish` webhook with `"detail": "kicked"`.

```shell
curl -X DELETE http://127.0.0.1:8000/api/streams/live/test
```

Response (`200 OK`):

```json
{
  "kicked": true,
  "app": "live",
  "stream": "test"
}
```

---

### RTSP Pull Relays

#### List Active RTSP Pull Relays

```shell
curl http://127.0.0.1:8000/api/relays/rtsp-pull
```

Response (`200 OK` — embedded `user:password@` credentials and `?query` tokens in `server_address` are automatically redacted):

```json
{
  "relays": [
    {
      "id": "cam-01",
      "app": "live",
      "stream": "camera1",
      "server_address": "192.168.1.50:554"
    }
  ]
}
```

#### Start an RTSP Pull Relay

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

Response (`201 Created`):

```json
{
  "id": "cam-01",
  "app": "live",
  "stream": "camera1",
  "status": "started"
}
```

Returns `409 Conflict` if a relay with the same `id` is already running.

#### Stop an RTSP Pull Relay

```shell
curl -X DELETE http://127.0.0.1:8000/api/relays/rtsp-pull/cam-01
```

Response (`200 OK`):

```json
{
  "stopped": true,
  "id": "cam-01"
}
```

---

### Runtime Log Filter

Inspect or hot-reload the active `tracing` `EnvFilter` directive at runtime without restarting XIU. All API responses also echo an `X-Trace-Id` header (honoring incoming `X-Trace-Id` or `X-Request-Id`) for log correlation.

#### Get Current Log Filter

```shell
curl http://127.0.0.1:8000/api/log
```

Response (`200 OK`):

```json
{
  "filter": "info"
}
```

#### Update Log Filter

```shell
curl -X PUT http://127.0.0.1:8000/api/log \
  -H "Content-Type: application/json" \
  -d '{ "filter": "info,rtmp=debug,xwebrtc=debug" }'
```

Response (`200 OK`):

```json
{
  "filter": "info,rtmp=debug,xwebrtc=debug"
}
```

Returns `400 Bad Request` if the filter directive syntax is invalid.

---

## Prometheus Metrics (`GET /metrics`)

XIU exposes Prometheus text exposition metrics (`text/plain; version=0.0.4`):

```shell
curl http://127.0.0.1:8000/metrics
```

| Metric | Type | Labels | Description |
| :--- | :--- | :--- | :--- |
| `xiu_active_streams` | gauge | — | Number of currently published streams |
| `xiu_active_subscribers` | gauge | — | Total active subscribers across all streams |
| `xiu_publishes_total` | counter | — | Total streams published since startup |
| `xiu_kicks_total` | counter | — | Total streams kicked via API |
| `xiu_rtsp_pull_relays_active` | gauge | — | Active RTSP pull relay workers |
| `xiu_stream_in_bytes_total` | counter | `app`, `stream`, `protocol` | Ingress media bytes per stream |
| `xiu_stream_in_frames_total` | counter | `app`, `stream`, `protocol` | Ingress media frames per stream |
| `xiu_stream_out_bytes_total` | counter | `app`, `stream`, `protocol` | Egress media bytes per stream |
| `xiu_stream_out_frames_total` | counter | `app`, `stream`, `protocol` | Egress media frames per stream |
| `xiu_stream_subscribers` | gauge | `app`, `stream`, `protocol` | Active subscribers per stream |
| `xiu_stream_uptime_seconds` | gauge | `app`, `stream`, `protocol` | Stream uptime in seconds |
