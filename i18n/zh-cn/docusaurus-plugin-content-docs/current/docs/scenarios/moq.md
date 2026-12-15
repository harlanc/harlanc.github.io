---
sidebar_position: 6
---

# Media over QUIC (MoQ)

XIU 内置纯安全 Rust 实现的 Media over QUIC 协议栈 **`xmoq`**，直接构建在 `quinn` 与 `xiu-core`（`Hub` + `GopRingBuffer`）零拷贝微内核之上，完整支持 **IETF `moqt-22`**、**MSF（`draft-01`）** 与 **LOC（`draft-04`）**，无需任何第三方中继依赖。

## 协议标准与核心能力

- **单端口双 ALPN 复用**：单个 UDP 端口（默认 `4443`）按 TLS ALPN 同时承载浏览器 **HTTP/3 WebTransport**（`ALPN: h3`，`WT-Protocol: moqt-22`）与原生客户端 **Raw QUIC**（`ALPN: moqt-22`）。
- **目录与媒体容器**：
  - **MSF（`draft-ietf-moq-msf-01`，兼容 `draft-00`）**：在 `"catalog"` 轨道上发布流元数据（`packaging = "loc"`、`initDataList` / `initRef`）。
  - **LOC（`draft-ietf-moq-loc-04`）**：微秒级时间戳封装，支持 **H.264（`avc1`）**、**H.265（`hvc1`）**、**AV1（`av01`）** 视频与 **Opus（`opus`）**、**AAC（`mp4a.40.2`）** 音频。
- **双推流模式与 `.msf` 透明路由**：
  - 同时支持 `PUBLISH_NAMESPACE (0x06)` 反向订阅（适配 `moq.dev` / WebCodecs）与 `PUBLISH (0x1D)` 直推。
  - 映射到 `xiu-core` 的 `StreamKey(app, stream)` 时自动剥离末尾 `.msf` 后缀，实现 `5×7` 全协议无缝互通；同时向 `SUBSCRIBE_NAMESPACE (0x50)` 发现客户端广播 `<stream>.msf`。
- **零配置 13 天 ECDSA 自签 TLS**：未配置 `tls_cert` / `tls_key` 时，自动生成符合 Chrome WebTransport 要求的 **13 天有效期 ECDSA P-256** 自签证书，并在同端口 TCP 提供 `GET /certificate.sha256` 证书指纹接口（自带 `Access-Control-Allow-Origin: *`）。
- **按需音频桥接**：默认零转码直通原生 Opus / AAC 音轨，也可通过连接参数 `?audio=aac` 或 `?audio=opus` 按需请求转码输出。

## 配置

在 `config.toml` 中开启 `[moq]`（或通过命令行 `-m 4443` 启动）：

```toml
[moq]
enabled = true
bind = "0.0.0.0"
port = 4443              # UDP QUIC（ALPN: h3 + moqt-22）；web_ui=true 时同端口 TCP 提供 /certificate.sha256 与 Web UI
web_ui = true
initial_gops = 1
ring_capacity = 2048
# 可选 TLS 证书链与私钥（省略时自动生成 13 天 ECDSA P-256 自签证书）：
# tls_cert = "/path/to/fullchain.pem"
# tls_key  = "/path/to/privkey.pem"
```

或使用命令行一键启动：

```shell
xiu -m 4443 -r 1935 -w 8900 -f 8080 -s 8081 -l info
```

## 内置 WebTransport + WebCodecs Web UI

当 `web_ui = true`（默认开启）时，XIU 直接在同端口 TCP（`http://<host>:4443`）提供零构建依赖的浏览器推拉流页面：

| 路由 | 说明 |
| :--- | :--- |
| `GET /certificate.sha256` | 叶子证书 SHA-256 十六进制指纹（`CORS: *`），用于自签证书 WebTransport 引导 |
| `GET /{app}/{stream}` | 内置 **WebTransport + WebCodecs 播放器**（`VideoDecoder` + `AudioDecoder`） |
| `GET /{app}/{stream}/publish` | 内置 **WebTransport + WebCodecs 推流器**（`VideoEncoder` + `AudioEncoder`） |

### 浏览器播放

1. 在 Chrome 或 Edge 中打开 `http://localhost:4443/live/test`。
2. 点击 **Connect & Play**（使用内置自签证书时页面会自动拉取 `/certificate.sha256`）。
3. 可通过 **Unmute Audio** / **Disconnect** 控制声音与断开连接。

![MoQ 内置 WebCodecs 播放器](/img/docs/scenarios/moq/moq_play.png)

### 浏览器推流

1. 在 Chrome 或 Edge 中打开 `http://localhost:4443/live/test/publish`。
2. 选择媒体源：**Camera + Mic**（摄像头与麦克风）、**Screen Share**（屏幕共享）或 **Local File (MP4/WebM)**（本地视频文件）。
3. 选择视频编码（**H.264 `avc1`**、**H.265 `hvc1`** 或 **AV1 `av01`**）与分辨率（`640x360`、`1280x720` 或 `1920x1080` @ 30fps）。
4. 点击 **Start Publish** 开始推流。

![MoQ 内置 WebCodecs 推流器](/img/docs/scenarios/moq/moq_publish.png)

:::note 浏览器安全上下文要求
WebTransport 与 WebCodecs 必须在**安全上下文**（`https://` 或 `http://localhost`）下运行。如需通过公网域名或远程 IP 访问，请在 `[moq]` 中配置受信任 CA 签发的 `tls_cert` 与 `tls_key`。
:::

## 原生命令行探针 (`moq_probe`)

`xmoq` crate 内置了原生 Rust 探针示例 `moq_probe`，同时支持 HTTP/3 WebTransport 与 `moqt://` Raw QUIC 测试：

```shell
# 运行进程内 WebTransport <-> Hub <-> Raw QUIC 自检
cargo run -p xmoq --example moq_probe -- selftest

# 通过 HTTP/3 WebTransport 推流（自动拉取 /certificate.sha256）
cargo run -p xmoq --example moq_probe -- publish --url http://127.0.0.1:4443/live/test.msf --video h264 --audio opus

# 通过 Raw QUIC (ALPN: moqt-22) 拉流订阅
cargo run -p xmoq --example moq_probe -- subscribe --url moqt://127.0.0.1:4443/live/test

# 拉流时开启按需 Opus -> AAC 音频转码桥接
cargo run -p xmoq --example moq_probe -- subscribe --url "moqt://127.0.0.1:4443/live/test?audio=aac"
```

## 鉴权

开启 `[moq.auth]` 后，XIU 按以下优先级提取鉴权 Token：

1. 连接 URL / `SETUP` `PATH` 查询参数：`?token=<token>`
2. 单请求级 MOQT `AUTHORIZATION_TOKEN (0x03)` 参数
3. 连接级 `SETUP` `AUTHORIZATION_TOKEN (0x03)` 参数

## 跨协议互通

通过 MoQ 推送的流可立即通过 **RTMP / Enhanced RTMP、RTSP、WebRTC（WHEP）、SRT、HTTP-FLV、HLS / LL-HLS** 播放；反之，其他任意协议推送的流也可直接通过 MoQ（HTTP/3 WebTransport 或 Raw QUIC）播放。
