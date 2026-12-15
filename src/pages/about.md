---
title: About XIU
description: Who builds XIU, the open source pure Rust live media server, what the project is for, and how to contact the maintainers.
---

# About XIU

XIU is an open source live media server written in pure Rust. It receives a live stream once and delivers it to viewers over many protocols, using a zero-copy microkernel so that every additional viewer costs as little memory and CPU as possible.

## Who is behind XIU?

XIU was started in 2020 by [harlanc](https://github.com/harlanc) and is developed in the open on [GitHub](https://github.com/harlanc/xiu) together with community contributors. This website, www.openmedia.rs, is the official home of the project's documentation and blog.

## What problem does XIU solve?

Live video workflows usually mix several protocols: encoders such as OBS or FFmpeg push RTMP or SRT, browsers play WebRTC or HLS, and IP cameras speak RTSP. XIU bridges all of them in one process, so you can publish in one format and play back in another without running a chain of separate servers.

## What does XIU support?

- **Ingest and playback:** Enhanced RTMP, RTSP, WebRTC (WHIP/WHEP), SRT, Media over QUIC (`moqt-22`), HTTP-FLV, HLS and LL-HLS.
- **Codecs:** H.264, H.265 (HEVC), AV1, AAC, Opus and G.711.
- **Operations:** a Bearer-protected REST API, Prometheus metrics, publish webhooks, token authentication, HLS recording and S3 upload.
- **Deployment:** a single binary, a strict v2 TOML configuration, or the multi-platform Docker image.

## Is XIU free?

Yes. XIU is free software released under the MIT license. The documentation on this site is shared under CC-BY.

## How can I contact the project?

- Email: [contact@openmedia.rs](mailto:contact@openmedia.rs)
- Bug reports and feature requests: [GitHub Issues](https://github.com/harlanc/xiu/issues)
- Community chat: [Discord](https://discord.gg/gS5wBRtpcB)

See also the [Quick Start guide](/docs/getting-started/quickstart) and the [privacy policy](/privacy).
