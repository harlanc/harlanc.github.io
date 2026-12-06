---
sidebar_position: 4
---

# WebRTC (WHIP / WHEP)

XIU 原生实现了标准的 **WHIP**（WebRTC-HTTP Ingestion Protocol）与 **WHEP**（WebRTC-HTTP Egress Protocol），适用于浏览器与 OBS 的亚秒级低延迟直播场景。

## 支持的编解码器与跨协议互通

- **视频**：H.264、H.265、**AV1（AOM AV1 RTP v1.0）**
- **音频**：Opus、G.711（PCMA / PCMU）
- **跨协议互通**：
  - 通过 WHIP 推送的流可直接以 Enhanced RTMP、RTSP、SRT、HTTP-FLV 和 HLS / LL-HLS 播放。
  - 通过 RTMP、RTSP、SRT 推送的 AAC 音频流，在浏览器通过 WHEP 播放时自动触发按需 **AAC → Opus** 音频转码（默认 `audio-transcode` 特性）。

## 使用 OBS 通过 WHIP 推流

OBS **30.0+** 原生支持 WHIP 协议。

![OBS WHIP 推流](/img/docs/scenarios/webrtc/obs_whip_push_en.png)

在 OBS 中选择 **服务 = WHIP**：
- **服务器（Server）**：`http://127.0.0.1:8900/whip?app=live&stream=test`
- **Bearer 令牌（Bearer Token）**：开启 `[webrtc.auth]` 时填写鉴权 Token（也可直接通过 URL 参数 `&token=123` 传递）。

## 使用浏览器通过 WHEP 播放

WHEP 播放接口为：

```text
POST http://127.0.0.1:8900/whep?app=live&stream=test
```

可使用内置演示页面快速测试播放：

1. 将源码 `protocol/webrtc/src/clients/` 目录下的 `index.html` 与 `whep.js` 拷贝到 `xiu` 可执行文件同级目录（官方 Docker 镜像已内置）。
2. 在浏览器打开 `http://localhost:8900`。
3. 填入对应的 `app`（`live`）、`stream`（`test`）以及可选 `token`。
4. 点击 **Start WHEP** 即可实现亚秒级播放。

![WHEP 播放](/img/docs/scenarios/webrtc/play_whep.png)
