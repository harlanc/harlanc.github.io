---
title: 关于 XIU
description: XIU 开源纯 Rust 直播流媒体服务器的维护者、项目定位与联系方式。
---

# 关于 XIU

XIU 是一个使用纯 Rust 编写的开源直播流媒体服务器。它只需接收一次推流，即可通过多种协议分发给观众；基于零拷贝微内核，每增加一个观众所需的内存与 CPU 开销都尽可能小。

## XIU 由谁维护？

XIU 由 [harlanc](https://github.com/harlanc) 于 2020 年发起，并与社区贡献者一起在 [GitHub](https://github.com/harlanc/xiu) 上公开开发。本网站 www.openmedia.rs 是项目文档与博客的官方站点。

## XIU 解决什么问题？

直播链路通常混用多种协议：OBS、FFmpeg 等编码器推送 RTMP 或 SRT，浏览器播放 WebRTC 或 HLS，网络摄像头使用 RTSP。XIU 在一个进程内打通这些协议，你可以用一种格式推流、用另一种格式播放，无需串联多个服务器。

## XIU 支持哪些功能？

- **推流与播放：** Enhanced RTMP、RTSP、WebRTC (WHIP/WHEP)、SRT、Media over QUIC（`moqt-22`）、HTTP-FLV、HLS 与 LL-HLS。
- **编解码：** H.264、H.265 (HEVC)、AV1、AAC、Opus 与 G.711。
- **运维：** Bearer 鉴权的 REST API、Prometheus 指标、推流回调、Token 鉴权、HLS 录制与 S3 上传。
- **部署：** 单一二进制、严格校验的 v2 TOML 配置，或多平台 Docker 镜像。

## XIU 免费吗？

是的。XIU 是基于 MIT 协议发布的自由软件，本站文档以 CC-BY 协议共享。

## 如何联系项目？

- 邮箱：[contact@openmedia.rs](mailto:contact@openmedia.rs)
- 问题反馈与功能建议：[GitHub Issues](https://github.com/harlanc/xiu/issues)
- 社区交流：[Discord](https://discord.gg/gS5wBRtpcB)

另请参阅 [快速开始](/docs/getting-started/quickstart) 与 [隐私政策](/privacy)。
