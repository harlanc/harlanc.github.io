---
sidebar_position: 3
---

# RTSP

XIU 支持通过 **TCP（Interleaved 模式）** 和 **UDP** 发布与订阅 **H.264 / H.265 / AV1（RFC 9628）/ AAC / Opus / G.711（PCMA / PCMU）** 直播流，并基于 `xiu-core` 零拷贝微内核无缝转换为 RTMP、WebRTC（WHEP）、SRT、MoQ、HTTP-FLV 与 HLS / LL-HLS。

## 推流

### 基于 TCP 推流（Interleaved 模式）

```shell
ffmpeg -re -stream_loop -1 -i test.mp4 \
  -c:v copy -c:a copy \
  -rtsp_transport tcp \
  -f rtsp "rtsp://127.0.0.1:5544/live/test"
```

### 基于 UDP 推流

```shell
ffmpeg -re -stream_loop -1 -i test.mp4 \
  -c:v copy -c:a copy \
  -f rtsp "rtsp://127.0.0.1:5544/live/test"
```

开启鉴权时，在 URL 后追加 `?token=123`。

## 播放

### 基于 TCP 播放

```shell
ffplay -rtsp_transport tcp -i "rtsp://127.0.0.1:5544/live/test"
```

### 基于 UDP 播放

```shell
ffplay -i "rtsp://127.0.0.1:5544/live/test"
```

## 拉取远程 RTSP 流（摄像头 / NVR）

你可以通过管理 API 动态将远程 IP 摄像头或上游 RTSP 服务器的流拉取到 XIU，再分发为 RTMP、WebRTC、SRT、MoQ、HTTP-FLV 或 HLS（v2 配置中无需额外的 `relay_enabled` 开关）。

1. 确保 `config.toml` 中开启了 `[api]` 及需要输出的目标协议（如 `[hls]`、`[webrtc]`、`[httpflv]`）。
2. 调用 [HTTP 管理 API](../httpapi/http-api.md#rtsp-拉流转发) 启动拉流任务：

```shell
curl -X POST http://127.0.0.1:8000/api/relays/rtsp-pull \
  -H "Content-Type: application/json" \
  -d '{
    "id": "cam-01",
    "app": "live",
    "stream": "camera1",
    "server_address": "192.168.1.50:554"
  }'
```

3. 停止拉流任务：

```shell
curl -X DELETE http://127.0.0.1:8000/api/relays/rtsp-pull/cam-01
```
