---
sidebar_position: 2
---

# 快速开始

## 安装与运行

XIU 提供以下四种安装和运行方式：

- 直接下载预编译二进制文件
- 使用 Docker 镜像运行
- 使用 `cargo` 安装
- 从源码编译安装

### 下载预编译二进制文件

每个版本发布时都会在 [GitHub Releases](https://github.com/harlanc/xiu/releases/latest) 页面自动构建 Linux、macOS 和 Windows 的可执行文件，下载解压即可直接运行。

### 使用 Docker 镜像

官方多平台镜像发布在 [Docker Hub](https://hub.docker.com/r/openmediars/xiu/tags)。

使用内置默认配置运行：

```shell
docker run -d -it --net=host --name xiu openmediars/xiu:latest /app/start.sh /app/config.toml
```

挂载自定义的 v2 `config.toml` 与宿主机日志目录：

```shell
docker run -d -it --net=host --name xiu \
  -v /path/to/your/config.toml:/app/config.toml \
  -v /path/to/your/logs:/app/logs \
  openmediars/xiu:latest /app/start.sh /app/config.toml
```

### 使用 Cargo 安装

```shell
cargo install xiu
```

:::tip 音频转码特性说明
默认编译启用了 `audio-transcode` 特性，用于在 WebRTC、MoQ 与 RTMP / RTSP / SRT / HTTP-FLV / HLS 之间自动进行按需 Opus ↔ AAC 音频转码。

如果不需要音频转码（免除 `libopus` / `fdk-aac` 依赖），可使用精简参数安装：

```shell
cargo install xiu --no-default-features --features std
```
:::

查看命令行帮助信息：

```shell
xiu -h
```

```text
A lightweight, zero-copy live media server in pure Rust.

Usage: xiu [OPTIONS]

Options:
  -c, --config <path>   Specify the xiu v2 TOML configuration file path.
  -r, --rtmp <port>     Specify the RTMP listening port (e.g. 1935).
  -t, --rtsp <port>     Specify the RTSP listening port (e.g. 554).
  -w, --webrtc <port>   Specify the WebRTC (WHIP/WHEP) listening port (e.g. 8900).
  -u, --srt <port>      Specify the SRT UDP listening port (e.g. 9000).
  -m, --moq <port>      Specify the Media over QUIC (moqt-22 + WebTransport) port (e.g. 4443).
  -f, --httpflv <port>  Specify the HTTP-FLV listening port (e.g. 8080).
  -s, --hls <port>      Specify the HLS listening port (e.g. 8081).
  -a, --api <port>      Specify the loopback management HTTP API port (e.g. 8000).
  -l, --log <level>     Specify the log level. [possible values: trace, debug, info, warn, error]
  -h, --help            Print help
  -V, --version         Print version
```

### 从源码编译

```shell
git clone https://github.com/harlanc/xiu.git
cd xiu
cargo build --release
```

也可以直接使用仓库内的 `Makefile`：

```shell
make
```

编译产物位于 `./target/release/xiu`。

## 30 秒跑通第一路直播流

1. **启动 XIU**（同时开启所有常用协议与管理 API）：

```shell
xiu -r 1935 -t 5544 -w 8900 -u 9000 -m 4443 -f 8080 -s 8081 -a 8000 -l info
```

2. **推流测试**（以 FFmpeg RTMP 推流为例）：

```shell
ffmpeg -re -stream_loop -1 -i test.mp4 -c:v copy -c:a copy -f flv rtmp://127.0.0.1:1935/live/test
```

3. **使用任意协议播放同一路流**：

```shell
# RTMP
ffplay -i rtmp://127.0.0.1:1935/live/test
# RTSP
ffplay -rtsp_transport tcp -i rtsp://127.0.0.1:5544/live/test
# SRT
ffplay -i "srt://127.0.0.1:9000?streamid=#!::r=live/test,m=request"
# HTTP-FLV
ffplay -i http://127.0.0.1:8080/live/test.flv
# HLS
ffplay -i http://127.0.0.1:8081/live/test/test.m3u8
```

或直接在浏览器中打开内置推拉流页面（无需任何前端部署）：

- **WebRTC (WHEP)**：`http://localhost:8900/live/test`（推流页：`http://localhost:8900/live/test/publish`）
- **MoQ (WebTransport + WebCodecs)**：`http://localhost:4443/live/test`（推流页：`http://localhost:4443/live/test/publish`）
