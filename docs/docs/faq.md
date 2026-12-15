---
title: Frequently Asked Questions
sidebar_position: 9
description: Answers to common questions when deploying and operating XIU
---

# Frequently Asked Questions

## Startup fails with `unknown field` after upgrading to v0.15 / v0.16

XIU v2 TOML uses `#[serde(deny_unknown_fields)]` to prevent silent misconfigurations. Legacy v1 fields such as `gop_num`, `need_record`, `[httpapi]`, `[httpnotify]`, `[authsecret]`, and `relay_enabled` have been renamed or removed.

Follow the [v1 → v2 Migration Guide](./configurations/migration-v2.md) to update your `config.toml`.

## Why are no HLS files generated immediately when I publish a stream?

By default, `[hls]` runs in `mode = "on_demand"` to save CPU and disk I/O when no HLS viewers are connected. Segmenting starts automatically on the first `.m3u8` request and stops after `idle_timeout_secs` (default `15s`).

If you want segments generated immediately on publish (for recording or S3 upload), set `record = true` or `mode = "eager_record"`.

## Why doesn't LL-HLS work in Safari / iOS over plain HTTP?

Apple's Low-Latency HLS specification requires **HTTPS + HTTP/2** for blocking playlist reload and preload hints in Safari/iOS. Configure `tls_cert` and `tls_key` under `[hls]` to enable XIU's built-in `rustls` HTTPS + HTTP/2 server, or place Nginx/Caddy with HTTP/2 TLS in front of XIU.

## My older FLV player cannot decode H.265 (HEVC) streams

Starting in v0.16.0, `[httpflv]` outputs standard **Enhanced FLV (`hvc1`)** by default. For legacy players (such as older `flv.js` / Jessibuca builds) that expect the China/legacy `CodecID=12` (`0x1C`) format:

- Set `legacy_hevc = true` under `[httpflv]` globally, **or**
- Append `?hevc=legacy` to the playback URL for specific clients: `http://127.0.0.1:8080/live/test.flv?hevc=legacy`.

## How does audio work between WebRTC (Opus) and RTMP/HLS (AAC)?

By default, `xiu` is compiled with the `audio-transcode` feature enabled. `xiu-core` automatically creates a single shared **on-demand** `Opus ↔ AAC` transcoding bridge per stream only when a mismatched viewer connects, and tears it down when they leave.

If both ingest and egress support Opus (e.g., Enhanced RTMP `Opus`, RTSP, WebRTC, MoQ, or HTTP-FLV with `?audio=opus`), audio passes through with **zero transcoding**.

## Why can't I access the HTTP API from another machine?

For security, `[api]` defaults to `bind = "127.0.0.1"`. To expose it remotely, set `bind = "0.0.0.0"` and configure a strong `token = "..."` (Bearer authentication) under `[api]`.

## What StreamID format should I use for SRT?

Use the standard SRT Access Control syntax:

- Publish: `srt://<host>:9000?streamid=#!::r=<app>/<stream>,m=publish`
- Play: `srt://<host>:9000?streamid=#!::r=<app>/<stream>,m=request`

## Why does MoQ WebTransport fail on a remote IP without `tls_cert`?

Browser WebTransport and WebCodecs require a **Secure Context** (`https://` or `http://localhost`). For local testing on `localhost`, XIU automatically generates a 13-day ECDSA P-256 self-signed certificate and serves its SHA-256 fingerprint at `GET /certificate.sha256` for the built-in WebCodecs UI. For production or remote host access, configure `tls_cert` and `tls_key` under `[moq]` with a CA-trusted certificate.
