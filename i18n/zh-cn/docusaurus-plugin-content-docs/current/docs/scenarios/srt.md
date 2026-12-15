---
sidebar_position: 5
---

# SRT（纯安全 Rust Live SRT）

XIU 内置纯安全 Rust 编写的 Live SRT 协议栈（`xsrt`），零 C/C++ FFI 依赖。支持基于 UDP 的 Live ARQ 抗丢包传输、**StreamID 路由**、可配置延迟以及 **AES-128 / 192 / 256** 加密。

## 配置

在 `config.toml` 中开启 `[srt]`（或命令行传 `-u 9000`）：

```toml
[srt]
enabled = true
bind = "0.0.0.0"
port = 9000
latency_ms = 120
# 可选：AES 加密（passphrase 长度需为 10..=79 个字符）
# passphrase = "my-secret-passphrase"
# pbkeylen = 16          # 16 (AES-128) | 24 (AES-192) | 32 (AES-256)
initial_gops = 1
ring_capacity = 2048
```

## StreamID 路由规范

XIU 遵循标准 SRT Access Control StreamID 格式：

- **推流（Publish）**：`#!::r=<app>/<stream>,m=publish`
- **拉流（Play）**：`#!::r=<app>/<stream>,m=request`

## 推流

### FFmpeg 推流

```shell
ffmpeg -re -stream_loop -1 -i test.mp4 \
  -c:v copy -c:a copy \
  -f mpegts "srt://127.0.0.1:9000?streamid=#!::r=live/test,m=publish"
```

### FFmpeg 开启 AES 加密与自定义延迟

```shell
ffmpeg -re -stream_loop -1 -i test.mp4 \
  -c:v copy -c:a copy \
  -f mpegts "srt://127.0.0.1:9000?streamid=#!::r=live/test,m=publish&passphrase=my-secret-passphrase&pbkeylen=16&latency=120000"
```

### OBS 推流

在 OBS **设置 → 直播 → 服务：自定义**：
- **服务器**：`srt://127.0.0.1:9000?streamid=#!::r=live/test,m=publish&latency=120000`
- **推流码**：*（留空）*

## 播放

```shell
ffplay -i "srt://127.0.0.1:9000?streamid=#!::r=live/test,m=request"
```

开启 AES 加密时：

```shell
ffplay -i "srt://127.0.0.1:9000?streamid=#!::r=live/test,m=request&passphrase=my-secret-passphrase&pbkeylen=16"
```

## 跨协议互通

通过 SRT 推送的流可立即通过 **RTMP / Enhanced RTMP、RTSP、WebRTC（WHEP）、MoQ、HTTP-FLV、HLS / LL-HLS** 播放；反之，其他协议推送的流也可以直接通过 SRT 拉流播放。
