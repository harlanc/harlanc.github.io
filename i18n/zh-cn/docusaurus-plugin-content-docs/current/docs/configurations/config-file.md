---
sidebar_position: 2
---

# 配置文件 (v2 TOML)

XIU 使用严格校验的 **v2 TOML** 配置格式（`#[serde(deny_unknown_fields)]`）。任何未知字段或旧版 v1 字段都会在启动时立即报错（Fail-Fast），并且所有 TCP/UDP 监听端口及 HLS / MoQ TLS 证书会在服务启动前完成同步预绑定与校验。

:::tip 从 v0.14 及更早版本升级？
请查阅 [v1 → v2 迁移指南](./migration-v2.md) 查看完整的配置字段与 API 映射对照表。
:::

## 完整配置示例

```toml title="config.toml"
# xiu v2 configuration (StreamKey = "<app>/<stream>")

[runtime]
mode = "multi"           # "multi"（默认多线程 Tokio） | "current"（单线程 Tokio，单核负载下 CPU 最低）
# worker_threads = 4     # 可选：mode = "multi" 时指定工作线程数（默认等于 CPU 核数）
merged_write_ms = 100    # TCP 出站（HTTP-FLV/RTMP/RTSP-TCP）稳态合并写窗口 ms（0 关闭；RTSP-UDP 自动关闭）
gop_cache = true         # 无订阅者时保留最近 GOP（false = 0-GOP 缓存，空闲推流内存最低）

[rtmp]
enabled = true
bind = "0.0.0.0"
port = 1935
initial_gops = 1
ring_capacity = 2048

[rtsp]
enabled = true
bind = "0.0.0.0"
port = 5544

[webrtc]
enabled = true
bind = "0.0.0.0"
port = 8900              # HTTP 信令（/whip, /whep）与内置浏览器推拉流页面（TCP）
# udp_port = 8900        # 可选：单端口复用 WebRTC 媒体 UDP 端口（默认与 `port` 相同，即 8900/udp）
# public_ips = ["203.0.113.10"] # 可选：1:1 NAT 公网 IP 列表，用于宣告 ICE Host Candidate

[srt]
enabled = true
bind = "0.0.0.0"
port = 9000
latency_ms = 120
# passphrase = "optional-10-to-79-char-secret"
# pbkeylen = 16
initial_gops = 1
ring_capacity = 2048

[moq]
enabled = true
bind = "0.0.0.0"
port = 4443              # UDP QUIC（ALPN: h3 + moqt-22）；web_ui=true 时同端口 TCP 提供 /certificate.sha256 与 WebCodecs UI
web_ui = true
initial_gops = 1
ring_capacity = 2048
# tls_cert = "/path/to/fullchain.pem"
# tls_key  = "/path/to/privkey.pem"

[httpflv]
enabled = true
bind = "0.0.0.0"
port = 8080
legacy_hevc = false

[hls]
enabled = true
bind = "0.0.0.0"
port = 8081
variant = "mpegts"       # "mpegts" (默认) | "fmp4" | "low_latency"
mode = "on_demand"       # "on_demand" | "eager_record"
idle_timeout_secs = 15
record = false
fragment = 2
part_duration_ms = 200
live_ts_count = 6
# tls_cert = "/path/to/fullchain.pem"
# tls_key  = "/path/to/privkey.pem"

[api]
enabled = true
bind = "127.0.0.1"
port = 8000
# token = "replace-with-strong-bearer-token"

[webhooks]
enabled = false
timeout_ms = 3000
# on_publish = "http://127.0.0.1:3001/on_publish"
# on_unpublish = "http://127.0.0.1:3001/on_unpublish"
# on_play = "http://127.0.0.1:3001/on_play"
# on_stop = "http://127.0.0.1:3001/on_stop"
# on_hls = "http://127.0.0.1:3001/on_hls"

[auth]
key = ""
password = ""
# push_password = ""

[log]
level = "info"           # trace | debug | info | warn | error
# filter = "info,rtmp=debug" # 可选：细粒度 EnvFilter 规则（RUST_LOG 环境变量优先级更高）
format = "text"          # "text"（默认）| "json"（结构化 JSON，自动展平 span 字段与 trace_id）
console = true           # 是否输出到标准输出（可与 [log.file] 同时开启）

[log.file]
enabled = false
rotate = "day"           # "day" | "hour" | "minute" | "never"
path = "./logs"
max_files = 7            # 保留最近 N 个轮转日志文件（0 表示不清理）
prefix = "xiu"           # 文件名模式：<prefix>.YYYY-MM-DD.log
```

---

## 各配置节详细说明

### `[runtime]`

控制 Tokio 运行时线程模型与 `xiu-core` 环形缓冲的全局分发策略。配置生效优先级为 **`环境变量 > CLI > config.toml > 默认值`**。

```toml
[runtime]
mode = "multi"           # "multi"（默认）| "current"（单线程 Tokio，别名 "single"）
# worker_threads = 4     # 可选：mode = "multi" 时的工作线程数（须 >= 1）
merged_write_ms = 100    # TCP 稳态合并写窗口 ms（默认 100；0 表示关闭）
gop_cache = true         # 无订阅者时是否保留最近 GOP（默认 true）
```

| 字段 | 环境变量覆盖 | 默认值 | 说明 |
| :--- | :--- | :---: | :--- |
| `mode` | `XIU_RUNTIME`（或 `--runtime`） | `"multi"` | `"multi"` 适合需要吃满多核的加密密集型负载（WebRTC / MoQ / SRT-AES）；`"current"` 消除跨核调度与缓存行抖动，在单核负载下可降 35%~55% CPU。 |
| `worker_threads` | `XIU_WORKER_THREADS` | CPU 核数 | `mode = "multi"` 时可选指定 Tokio 工作线程数。 |
| `merged_write_ms` | `XIU_MERGED_WRITE_MS` | `100` | 对 HTTP-FLV、RTMP、RTSP-over-TCP 的稳态发包合并写出，显著降低 `writev` 系统调用；首屏 GOP 始终立即发送（零 TTFF 惩罚）；RTSP-over-UDP 自动禁用（`0`）。 |
| `gop_cache` | `XIU_GOP_CACHE` | `true` | `true` 时空闲流保留最近 3 个 GOP（兼顾秒开与按需 HLS 立即切首片）；`false`（0-GOP 模式）时无读者直接丢弃且最后一位观众离开后立刻清空历史帧，内存最低。 |

### `[rtmp]`

```toml
[rtmp]
enabled = true          # 是否启用 RTMP / Enhanced RTMP 服务
bind = "0.0.0.0"        # 监听网卡 IP（默认 "0.0.0.0"）
port = 1935             # 监听端口（默认 1935）
initial_gops = 1        # 新订阅者接入时发送的缓存 GOP 数量，用于秒开（默认 1）
ring_capacity = 2048    # GopRingBuffer 帧环形缓冲容量（默认 2048）

# 可选：静态回源（本地无流时自动从源站拉流）
[rtmp.pull]
enabled = false
address = "192.168.0.1"
port = 1935

# 可选：静态转推（本地收到推流后自动转推到一个或多个远端节点）
[[rtmp.push]]
enabled = false
address = "localhost"
port = 1936

[rtmp.auth]
pull_enabled = false
push_enabled = false
algorithm = "simple"    # "simple" | "md5"
```

### `[rtsp]`

```toml
[rtsp]
enabled = true          # 是否启用 RTSP 服务（同时支持 TCP Interleaved 与 UDP）
bind = "0.0.0.0"
port = 554              # 默认 554（非 root 用户建议使用 5544）

[rtsp.auth]
pull_enabled = false
push_enabled = false
algorithm = "simple"
```

### `[webrtc]`

```toml
[webrtc]
enabled = true                  # 是否启用 Sans-IO WebRTC WHIP / WHEP 信令与单 UDP 端口媒体服务
bind = "0.0.0.0"                # 监听网卡 IP（默认 "0.0.0.0"）
port = 8900                     # HTTP 信令（/whip, /whep）与内置 Web UI 的 TCP 端口（默认 8900）
# udp_port = 8900               # 可选：单端口复用媒体 UDP 端口（默认与 `port` 相同，启动时预绑定校验）
# public_ips = ["203.0.113.10"] # 可选：1:1 NAT 公网 IP 列表，用于宣告 ICE Host Candidate

[webrtc.auth]
pull_enabled = false
push_enabled = false
algorithm = "simple"
```

### `[srt]`

```toml
[srt]
enabled = true          # 是否启用纯安全 Rust Live SRT UDP 服务
bind = "0.0.0.0"
port = 9000             # 默认 9000
latency_ms = 120        # TSBPD 直播延迟（毫秒，默认 120）
passphrase = "my-secret-passphrase" # 可选：AES 加密密钥（10..=79 个字符）
pbkeylen = 16           # 可选：AES 密钥长度（16=AES-128, 24=AES-192, 32=AES-256）
max_packet_size = 1500  # 最大 UDP 载荷字节数（默认 1500）
max_flow_window = 8192  # 最大流控窗口（默认 8192）
initial_gops = 1        # 新订阅者接入发送的初始 GOP 数（默认 1）
ring_capacity = 2048    # GopRingBuffer 容量（默认 2048）

[srt.auth]
pull_enabled = false
push_enabled = false
algorithm = "simple"
```

### `[moq]`

```toml
[moq]
enabled = true          # 是否启用 Media over QUIC（HTTP/3 WebTransport 与 Raw QUIC）
bind = "0.0.0.0"        # 监听网卡 IP（默认 "0.0.0.0"，双栈自动升级为 "[::]"）
port = 4443             # UDP QUIC 端口及可选同端口 TCP HTTP 辅助端口（默认 4443）
web_ui = true           # 同端口 TCP 提供 GET /certificate.sha256 与内置 WebCodecs UI（默认 true）
initial_gops = 1        # 新订阅者接入时发送的缓存 GOP 数（默认 1）
ring_capacity = 2048    # MoQ 推流分配的 GopRingBuffer 容量（默认 2048）

# 可选 PEM 证书链与私钥：
# 必须同时配置或同时省略（省略时自动生成 Chrome 兼容的 13 天 ECDSA P-256 自签证书）：
# tls_cert = "/path/to/fullchain.pem"
# tls_key  = "/path/to/privkey.pem"

[moq.auth]
pull_enabled = false
push_enabled = false
algorithm = "simple"
```

### `[httpflv]`

```toml
[httpflv]
enabled = true
bind = "0.0.0.0"
port = 8080             # 默认 8080
legacy_hevc = false     # false（默认）：输出标准 Enhanced FLV ('hvc1')；true：兼容旧版 CodecID=12 (0x1C)

[httpflv.auth]
pull_enabled = false
algorithm = "simple"
```

### `[hls]`

```toml
[hls]
enabled = true
bind = "0.0.0.0"
port = 8081             # 默认 8081
variant = "mpegts"      # "mpegts"（默认）| "fmp4"（CMAF）| "low_latency"（LL-HLS）
mode = "on_demand"      # "on_demand"（默认，有播放才切片）| "eager_record"（推流即开始切片）
idle_timeout_secs = 15  # on_demand 模式下无观众后自动回收的超时时间（秒，默认 15）
record = false          # 是否保留切片并生成点播文件 vod_<stream>.m3u8（开启后自动切换为 eager_record）
path = "./"             # 可选：HLS 切片输出目录
fragment = 2            # 目标切片时长（秒，>= 1；low_latency 建议 1..=2）
part_duration_ms = 200  # LL-HLS 部分分片最小时长（毫秒，范围 100..=1000，且须 < fragment * 1000）
aof_ratio = 5           # 可选：纯音频流分片时长倍率
live_ts_count = 6       # 直播 m3u8 滑动窗口保留的切片数（默认 6）
prefix = ""             # 可选：m3u8 中分片路径的 URL 前缀

# 可选：原生 HTTPS + HTTP/2（启用 ALPN h2 + http/1.1，适配 Safari / iOS LL-HLS 播放）
# tls_cert 与 tls_key 必须同时配置或同时省略：
tls_cert = "/path/to/fullchain.pem"
tls_key = "/path/to/privkey.pem"

[hls.auth]
pull_enabled = false
algorithm = "simple"

# 可选：S3 兼容对象存储自动上传（AWS S3、MinIO、Cloudflare R2 等）
# 启用后自动切换 HLS 为 eager_record 模式
[hls.s3]
enabled = false
bucket = "my-live-bucket"
region = "us-east-1"
access_key = "AKIA..."              # 可选：不填则回退使用 AWS 默认凭据链
secret_key = "..."                  # 可选
endpoint = "http://127.0.0.1:9000"  # 可选：自定义 S3 兼容 Endpoint
prefix = "hls/"                     # 可选：存储桶内路径前缀
```

### `[api]`

```toml
[api]
enabled = true
bind = "127.0.0.1"      # 默认仅监听本地回环地址，防止未授权访问
port = 8000             # 默认 8000
token = "strong-secret" # 可选：Bearer Token（Authorization: Bearer <token>）
```

:::warning 安全提示
如果将 `[api]` 绑定到非回环地址（如 `0.0.0.0`）且未设置 `token`，XIU 会在启动时打印警告日志。生产环境请务必配置强 `token` 或将其置于内网/受信任的反向代理之后。
:::

### `[webhooks]`

```toml
[webhooks]
enabled = true
timeout_ms = 3000                                   # HTTP 请求超时（毫秒，默认 3000）
on_publish = "http://127.0.0.1:3001/on_publish"     # 同步推流准入校验（非 2xx 直接拒绝推流）
on_unpublish = "http://127.0.0.1:3001/on_unpublish" # 异步断流通知
on_play = "http://127.0.0.1:3001/on_play"           # 异步开始播放通知
on_stop = "http://127.0.0.1:3001/on_stop"           # 异步停止播放通知
on_hls = "http://127.0.0.1:3001/on_hls"             # 异步 HLS 切片生成通知
```

### `[auth]`

全局鉴权密钥配置，各协议通过 `[<proto>.auth]` 独立开启推/拉流鉴权。详见 [鉴权说明](../authentication/introduction.md)。

```toml
[auth]
key = ""                # md5 算法密钥：md5("{key}{stream_name}")
password = ""           # simple 算法共享密码（用于拉流，也是推流默认密码）
push_password = ""      # 可选：simple 算法独立的推流密码（实现推/拉流鉴权分离）
```

### `[log]`

XIU 采用非阻塞结构化 `tracing` 日志架构，支持跨异步任务 `trace_id` 关联以及通过 `GET/PUT /api/log` 运行时热更新日志级别（详见 [HTTP 管理 API](../httpapi/http-api.md#运行时日志级别热更新)）。

```toml
[log]
level = "info"               # "trace" | "debug" | "info" | "warn" | "error"（默认 "info"）
# filter = "info,rtmp=debug" # 可选：细粒度 EnvFilter 规则（RUST_LOG 环境变量优先级更高）
format = "text"              # "text"（默认）| "json"（结构化 JSON，自动展平 span 字段与 trace_id）
console = true               # 是否输出到标准输出（默认 true，可与 [log.file] 同时开启）

[log.file]
enabled = false              # 是否通过非阻塞后台写入线程输出到轮转日志文件
rotate = "day"               # "day"（默认）| "hour" | "minute" | "never"
path = "./logs"              # 日志文件目录（默认 "./logs"）
max_files = 7                # 保留最近 N 个轮转日志文件（默认 7；0 表示不清理）
prefix = "xiu"               # 日志文件前缀，如 <prefix>.YYYY-MM-DD.log（默认 "xiu"）
```
