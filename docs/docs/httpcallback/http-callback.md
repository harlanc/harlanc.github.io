---
sidebar_position: 1
---

# Webhooks (HTTP Callbacks)

XIU sends HTTP `POST` JSON notifications to your backend service on stream lifecycle events.

## Configuration

Configure `[webhooks]` in `config.toml`:

```toml
[webhooks]
enabled = true
timeout_ms = 3000
on_publish = "http://127.0.0.1:3001/on_publish"
on_unpublish = "http://127.0.0.1:3001/on_unpublish"
on_play = "http://127.0.0.1:3001/on_play"
on_stop = "http://127.0.0.1:3001/on_stop"
on_hls = "http://127.0.0.1:3001/on_hls"
```

## Delivery Semantics

| Event | Mode | Behavior |
| :--- | :--- | :--- |
| `on_publish` | **Synchronous admission control** | Blocks the publish handshake up to `timeout_ms`. Returning HTTP `2xx` allows publishing; any non-`2xx` response or timeout immediately rejects the publisher. |
| `on_unpublish` | Async (fire-and-forget) | Fired when a publisher disconnects or is kicked (`detail: "kicked"`). |
| `on_play` | Async (fire-and-forget) | Fired when a subscriber starts playing a stream. |
| `on_stop` | Async (fire-and-forget) | Fired when a subscriber disconnects. |
| `on_hls` | Async (fire-and-forget) | Fired when an HLS segment is generated (`detail` carries the segment path). |

## JSON Payloads

### `on_publish`

```json
{
  "event": "on_publish",
  "app": "live",
  "stream": "test",
  "protocol": "rtmp",
  "remote_addr": "127.0.0.1:57792"
}
```

### `on_unpublish` / `on_play` / `on_stop` / `on_hls`

```json
{
  "event": "on_play",
  "app": "live",
  "stream": "test",
  "protocol": "httpflv",
  "detail": "127.0.0.1:57196"
}
```

```json
{
  "event": "on_hls",
  "app": "live",
  "stream": "test",
  "protocol": "hls",
  "detail": "./live/test/0.ts"
}
```

## Local Test HTTP Server

For local testing, XIU ships a sample webhook receiver binary (`http-server`). After building the workspace:

```shell
./target/debug/http-server
```

Point your `[webhooks]` URLs to the test server to inspect incoming JSON payloads.
