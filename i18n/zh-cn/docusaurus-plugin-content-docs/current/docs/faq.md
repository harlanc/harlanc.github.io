---
title: 常见问题 (FAQ)
sidebar_position: 9
description: XIU 部署与使用中的常见问题解答
---

# 常见问题 (FAQ)

## 升级到 v0.15 / v0.16 后启动报错 `unknown field`？

XIU v2 TOML 配置启用了 `#[serde(deny_unknown_fields)]`，防止旧配置被静默忽略。诸如 `gop_num`、`need_record`、`[httpapi]`、`[httpnotify]`、`[authsecret]`、`relay_enabled` 等旧版 v1 字段均已重命名或移除。

请对照 [v1 → v2 迁移指南](./configurations/migration-v2.md) 更新 `config.toml`。

## 为什么推流后没有立刻生成 HLS 切片文件？

默认情况下 `[hls]` 以 `mode = "on_demand"`（按需模式）运行，以节省无观众时的 CPU 和磁盘 I/O。只有在第一位观众请求 `.m3u8` 时才开始切片，并在无访问超过 `idle_timeout_secs`（默认 15 秒）后自动停止回收。

如需推流即生成切片（如录制或 S3 归档），请配置 `record = true` 或 `mode = "eager_record"`。

## 为什么 Safari / iOS 无法通过 HTTP 播放 LL-HLS？

Apple LL-HLS 规范要求 Safari 与 iOS 必须通过 **HTTPS + HTTP/2** 进行阻塞列表重载与预加载提示。请在 `[hls]` 中配置 `tls_cert` 与 `tls_key` 启用 XIU 内置的 `rustls` HTTPS + HTTP/2 服务，或在前端部署支持 HTTP/2 TLS 的 Nginx / Caddy 反向代理。

## 旧版 FLV 播放器无法解码 H.265 (HEVC) 流？

从 v0.16.0 起，`[httpflv]` 默认输出标准 **Enhanced FLV（`hvc1`）**。如果使用旧版 `flv.js` / Jessibuca 等仅支持传统 `CodecID=12`（`0x1C`）的播放器：

- 可在 `[httpflv]` 中全局设置 `legacy_hevc = true`，**或者**
- 仅在特定客户端的播放 URL 上追加 `?hevc=legacy`：`http://127.0.0.1:8080/live/test.flv?hevc=legacy`。

## WebRTC（Opus）与 RTMP / HLS（AAC）之间的音频如何互通？

默认编译的 `xiu` 已启用 `audio-transcode` 特性。当出现编解码不匹配的观众接入时，`xiu-core` 会自动为该路流按需创建唯一一个共享的 `Opus ↔ AAC` 转码桥接，观众全部离开后自动释放。

如果推拉两端均支持 Opus（例如 Enhanced RTMP `Opus`、RTSP、WebRTC、MoQ 或带 `?audio=opus` 的 HTTP-FLV），音频全程**零转码透传**。

## 为什么外部机器无法访问 HTTP 管理 API？

出于安全考虑，`[api]` 默认仅绑定本地回环地址 `bind = "127.0.0.1"`。如需远程访问，请设置 `bind = "0.0.0.0"` 并务必同时配置强 `token = "..."`（Bearer 鉴权）。

## SRT 推拉流的 StreamID 应该怎么写？

使用标准 SRT Access Control 语法：

- 推流：`srt://<host>:9000?streamid=#!::r=<app>/<stream>,m=publish`
- 播放：`srt://<host>:9000?streamid=#!::r=<app>/<stream>,m=request`

## 为什么在远程 IP 上未配置 `tls_cert` 时浏览器无法连接 MoQ WebTransport？

浏览器的 WebTransport 与 WebCodecs 要求运行在**安全上下文**（`https://` 或 `http://localhost`）。本地使用 `localhost` 测试时，XIU 会自动生成 Chrome 兼容的 13 天 ECDSA P-256 自签证书并通过 `GET /certificate.sha256` 为内置 WebCodecs 页面引导指纹；生产环境或远程主机访问时，请在 `[moq]` 中配置由受信任 CA 签发的 `tls_cert` 与 `tls_key`。
