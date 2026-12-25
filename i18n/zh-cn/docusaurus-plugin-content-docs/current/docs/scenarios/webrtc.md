---
sidebar_position: 4
---

# WebRTC (WHIP / WHEP)

XIU 原生实现了标准的 **WHIP**（WebRTC-HTTP Ingestion Protocol）与 **WHEP**（WebRTC-HTTP Egress Protocol），适用于浏览器与 OBS 的亚秒级低延迟直播场景，并在信令端口上直接内置了**零依赖 Web UI**。

## 支持的编解码器与跨协议互通

- **视频**：H.264、H.265、**AV1（AOM AV1 RTP v1.0）**
- **音频**：Opus、G.711（PCMA / PCMU）
- **跨协议互通**：
  - 通过 WHIP 推送的流可直接以 Enhanced RTMP、RTSP、SRT、**MoQ**、HTTP-FLV 和 HLS / LL-HLS 播放。
  - 通过 RTMP、RTSP、SRT 或 **MoQ** 推送的 AAC 音频流，在浏览器通过 WHEP 播放时自动触发按需 **AAC → Opus** 音频转码（默认 `audio-transcode` 特性）。

## 单 UDP 端口复用与公网 NAT 部署

XIU 的 WebRTC 引擎（`xwebrtc`）基于 **Sans-IO** 架构与 `ICE-Lite` **单 UDP 端口复用**设计：

- **极简防火墙配置**：所有并发 WHIP / WHEP 媒体会话复用同一个启动预绑定的 UDP 端口（`udp_port`，默认与 HTTP 信令 `port` 相同，即仅需放行 `8900/tcp` + `8900/udp`），无需开放大范围随机 UDP 端口段。
- **1:1 NAT / 云服务器部署**：在云服务器内网或 Docker 端口映射场景下，在 `[webrtc]` 中配置 `public_ips` 即可将公网 IP 宣告为 ICE Host Candidate：

```toml
[webrtc]
enabled = true
bind = "0.0.0.0"
port = 8900
# udp_port = 8900
public_ips = ["203.0.113.10"]
```

## 信令接口

XIU 支持标准 HTTP `POST`（SDP Offer → `201 Created` SDP Answer）、`PATCH`（Trickle ICE）与 `DELETE`（会话释放），兼容以下三种路径风格：

```text
POST http://127.0.0.1:8900/whip?app=live&stream=test
POST http://127.0.0.1:8900/whip/live/test
POST http://127.0.0.1:8900/live/test/whip

POST http://127.0.0.1:8900/whep?app=live&stream=test
POST http://127.0.0.1:8900/whep/live/test
POST http://127.0.0.1:8900/live/test/whep
```

## 内置 WHIP / WHEP Web UI

无需拷贝任何静态文件或安装前端依赖，启动 `[webrtc]` 服务（默认端口 `8900`）后即可直接在浏览器访问内置推拉流页面：

| 路由 | 说明 |
| :--- | :--- |
| `GET /{app}/{stream}`（或 `GET /`） | 内置 **WHEP 播放器** |
| `GET /{app}/{stream}/publish`（或 `GET /publish`） | 内置 **WHIP 推流器**（支持摄像头+麦克风、屏幕共享或本地视频文件） |

### 使用浏览器通过 WHEP 播放

1. 在浏览器打开 `http://localhost:8900/live/test`（或 `http://localhost:8900/`）。
2. 确认 `app`（`live`）、`stream`（`test`）以及可选的鉴权 `token`。
3. 点击 **Connect & Play** 即可实现亚秒级播放。

![WebRTC 内置 WHEP 播放器](/img/docs/scenarios/webrtc/play_whep.png)

### 使用浏览器通过 WHIP 推流

1. 在浏览器打开 `http://localhost:8900/live/test/publish`（或 `http://localhost:8900/publish`）。
2. 选择推流源：**Camera + Mic**（摄像头与麦克风）、**Screen Share**（屏幕共享）或 **Local File (MP4/WebM)**（本地视频文件）。
3. 选择偏好视频编码（**H.264**、**H.265 (HEVC)** 或 **AV1**）与分辨率（`640x360`、`1280x720` 或 `1920x1080` @ 30fps）。
4. 点击 **Start Publish** 开始推流。

![WebRTC 内置 WHIP 推流器](/img/docs/scenarios/webrtc/publish_whip.png)

## 使用 OBS 通过 WHIP 推流

OBS **30.0+** 原生支持 WHIP 协议。

![OBS WHIP 推流](/img/docs/scenarios/webrtc/obs_whip_push.png)

在 OBS 中选择 **服务 = WHIP**：
- **服务器（Server）**：`http://127.0.0.1:8900/whip?app=live&stream=test`
- **Bearer 令牌（Bearer Token）**：开启 `[webrtc.auth]` 时填写鉴权 Token（也可直接通过 URL 参数 `&token=123` 传递）。
