---
sidebar_position: 1
---

# 协议转换 (Remuxing)

基于零拷贝 **`xiu-core` 微内核**，所有输入协议都会将标准化的媒体帧写入以统一 `StreamKey`（`<app>/<stream>`）索引的共享 `GopRingBuffer` 中。任意已开启的输出协议都可以同时订阅该路流，实现零冗余拷贝的高并发分发。

## 5×7 全协议转换矩阵

每一行为**输入（推流 / 拉流）协议**，每一列为**输出（播放）协议**：

| 输入 \ 输出 | RTMP / E-RTMP | RTSP | WebRTC (WHEP) | SRT | HTTP-FLV | HLS / LL-HLS | MoQ (`moqt-22` + MSF) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **RTMP / Enhanced RTMP** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **RTSP (TCP / UDP)** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **WebRTC (WHIP)** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **SRT (Live ARQ)** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **MoQ (`moqt-22` + MSF)** | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

## 编解码器互通支持

| 轨道 | 支持的编解码器 | 说明 |
| :--- | :--- | :--- |
| **视频** | H.264（`avc1`）、H.265（`hvc1` 及传统 `CodecID=12`）、AV1（`av01`） | AV1 已实现 Enhanced RTMP、WebRTC（AOM RTP v1.0）、MoQ（`LOC`）、HTTP-FLV（Enhanced FLV）与 CMAF / LL-HLS 端到端全链路互通。 |
| **音频** | AAC（`mp4a`）、Opus（`Opus`）、G.711（WebRTC `PCMA`/`PCMU`） | 当输入与输出使用相同音频编码时全程零转码透传。 |

## 按需音频转码桥接（`Opus ↔ AAC`）

使用默认 `audio-transcode` 特性编译时：

- **AAC 推流 → WebRTC (WHEP) 播放**：`xiu-core` 仅在至少有一名 WebRTC 观众接入时，才为该路流按需启动唯一一个共享的 `AAC → Opus` 音频桥接任务，全部观众离开后自动销毁。
- **Opus 推流（WHIP / Enhanced RTMP / RTSP / MoQ）→ 仅支持 AAC 的输出（传统 RTMP / HTTP-FLV / MPEG-TS HLS / SRT）**：同样按需懒启动共享的 `Opus → AAC` 桥接。
- **零转码 Opus / AAC 直通路径**：Enhanced RTMP（`Opus` FourCC）、RTSP、WebRTC、MoQ（默认零转码直通，亦可按 `?audio=aac|opus` 按需转码）以及带 `?audio=opus` 参数的 HTTP-FLV 均直接零转码透传 Opus。

## 秒开缓存（`GopRingBuffer`）

每路流在内存中维护无锁 `GopRingBuffer`，缓存最新序列头（SPS/PPS/VPS/AV1 `av1C`、AAC `ASC`）及可配置数量的 GOP（`initial_gops`，默认 `1`），新观众接入立即从关键帧起播，无需等待下一个 IDR 周期。
