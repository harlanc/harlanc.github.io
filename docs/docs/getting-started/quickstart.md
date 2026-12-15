---
sidebar_position: 2
---

# Quick Start

## Install and Run

There are four ways to install and run XIU:

- Download pre-built binaries
- Run with Docker
- Install with `cargo`
- Build from source

### Download Pre-Built Binaries

Pre-built binaries for Linux, macOS, and Windows are published on the [GitHub Releases](https://github.com/harlanc/xiu/releases/latest) page. Download the archive for your platform, extract it, and run `xiu` directly.

### Run with Docker

Official multi-platform Docker images are published on [Docker Hub](https://hub.docker.com/r/openmediars/xiu/tags).

Pull and run with the built-in config:

```shell
docker run -d -it --net=host --name xiu openmediars/xiu:latest /app/start.sh /app/config.toml
```

To persist logs or mount your own v2 `config.toml`:

```shell
docker run -d -it --net=host --name xiu \
  -v /path/to/your/config.toml:/app/config.toml \
  -v /path/to/your/logs:/app/logs \
  openmediars/xiu:latest /app/start.sh /app/config.toml
```

### Install with Cargo

Install the latest release from crates.io:

```shell
cargo install xiu
```

:::tip Audio Transcoding Feature
By default, `xiu` is built with the `audio-transcode` feature enabled, which provides automatic on-demand Opus ↔ AAC transcoding across WebRTC, MoQ, and RTMP/RTSP/SRT/HTTP-FLV/HLS.

If you want a minimal build without audio transcoding dependencies (no `libopus` / `fdk-aac`), install with:

```shell
cargo install xiu --no-default-features --features std
```
:::

Check the CLI help:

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

### Build from Source

Clone the repository and compile in release mode:

```shell
git clone https://github.com/harlanc/xiu.git
cd xiu
cargo build --release
```

Or use the provided `Makefile`:

```shell
make
```

The compiled binary is located at `./target/release/xiu`.

## First Live Stream in 30 Seconds

1. **Start XIU** with all common protocols enabled:

```shell
xiu -r 1935 -t 5544 -w 8900 -u 9000 -m 4443 -f 8080 -s 8081 -a 8000 -l info
```

2. **Publish a test stream** (e.g. via RTMP with FFmpeg):

```shell
ffmpeg -re -stream_loop -1 -i test.mp4 -c:v copy -c:a copy -f flv rtmp://127.0.0.1:1935/live/test
```

3. **Play the same stream** via any protocol:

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

Or open the built-in browser players directly (no frontend setup needed):

- **WebRTC (WHEP)**: `http://localhost:8900/live/test` (publisher: `http://localhost:8900/live/test/publish`)
- **MoQ (WebTransport + WebCodecs)**: `http://localhost:4443/live/test` (publisher: `http://localhost:4443/live/test/publish`)
