---
sidebar_position: 1
---

# Authentication

XIU supports **Simple Password**, **MD5 Token**, and **Webhook Admission Control** authentication across all protocols (`rtmp`, `rtsp`, `webrtc`, `srt`, `moq`, `httpflv`, `hls`).

Shared secrets are defined under `[auth]`, while each protocol enables push/pull checks independently under `[<protocol>.auth]`.

## Simple Authentication

Configure `[auth]` in `config.toml`:

```toml
[auth]
password = "pull-or-default-password"
push_password = "optional-separate-push-password"  # Optional: if omitted, falls back to `password`

[rtmp.auth]
push_enabled = true
pull_enabled = true
algorithm = "simple"
```

Pass the password via `?token=...` query parameter (or `Authorization: Bearer <token>` header for HTTP-based protocols such as WHIP/WHEP, or MOQT `AUTHORIZATION_TOKEN (0x03)` for MoQ):

```text
rtmp://127.0.0.1:1935/live/test?token=optional-separate-push-password
rtsp://127.0.0.1:5544/live/test?token=pull-or-default-password
http://127.0.0.1:8080/live/test.flv?token=pull-or-default-password
http://127.0.0.1:8081/live/test/test.m3u8?token=pull-or-default-password
http://127.0.0.1:8900/whip?app=live&stream=test&token=optional-separate-push-password
http://127.0.0.1:8900/whep?app=live&stream=test&token=pull-or-default-password
moqt://127.0.0.1:4443/live/test?token=pull-or-default-password
```

## MD5 Authentication

Configure `[auth].key` and set `algorithm = "md5"` on the desired protocol:

```toml
[auth]
key = "md5string"

[rtmp.auth]
push_enabled = true
pull_enabled = true
algorithm = "md5"
```

The token is computed as:

```text
token = md5("{key}{stream_name}")
```

For example, with `key = "md5string"` and `stream_name = "test"`:

```text
md5("md5stringtest") = 7c90e1d36795f97972e45f5032c19b4a
```

Authenticated URL:

```text
rtmp://127.0.0.1:1935/live/test?token=7c90e1d36795f97972e45f5032c19b4a
```

## Dynamic / Custom Authentication (Webhooks + API)

For dynamic JWT, database, or per-user authorization:

1. Configure `[webhooks].on_publish` — XIU performs a **synchronous** HTTP POST before accepting any publish stream. Returning a non-`2xx` status code immediately denies the publisher.
2. To revoke an active stream later, call `DELETE /api/streams/{app}/{stream}` on the [Management HTTP API](../httpapi/http-api.md#kick-active-stream).

See [Webhooks](../httpcallback/http-callback.md) for payload details.
