---
sidebar_position: 3
---

# v1 → v2 迁移指南

从 **v0.15.0 / v0.16.0** 起，XIU 全面升级为零拷贝微内核架构（`xiu-core`），引入了严格校验的 **v2 TOML 配置**、全新设计的 **RESTful 管理 API** 以及统一的 **Webhooks** 机制。

本文档列出从 **v0.14.x（v1）** 升级到 **v0.15+ / v0.16（v2）** 的全部破坏性变更与迁移对照。

## 1. 严格配置校验与 Fail-Fast 启动

- 仅支持 `.toml` 扩展名配置文件。
- 所有配置结构体均启用 `#[serde(deny_unknown_fields)]`：任何旧版 v1 废弃字段都会在启动时直接报错退出，避免静默忽略导致误配置。
- 启动前会同步完成端口冲突检查、TCP/UDP 端口预绑定以及 HLS TLS 证书（PEM）校验。

## 2. 配置文件字段映射表

| v1 配置（≤ v0.14） | v2 配置（≥ v0.15 / v0.16） | 变更说明 |
| :--- | :--- | :--- |
| `[httpapi]` | `[api]` | 新增 `enabled`、`bind`（**默认收紧为 `127.0.0.1`**）与 `token`（Bearer 鉴权）。 |
| `[httpnotify]` | `[webhooks]` | 新增 `timeout_ms` 和 `on_hls`；`on_publish` 升级为**同步准入控制**。 |
| `[authsecret]` | `[auth]` | 新增可选 `push_password`，支持推流与拉流使用不同密码。 |
| `[rtmp] gop_num`, `gop_max_frame_num` | `[rtmp] initial_gops`, `ring_capacity` | 零拷贝 `GopRingBuffer` 参数（默认 `initial_gops = 1`、`ring_capacity = 2048`）。 |
| `[rtsp] relay_enabled` | *（已移除）* | RTSP 拉流管理默认可用，直接通过管理 API 控制。 |
| `[hls] need_record` | `[hls] record` | 新增 `variant`（`mpegts`/`fmp4`/`low_latency`）、`mode`（`on_demand`/`eager_record`）、`idle_timeout_secs`、`fragment`、`part_duration_ms`、`live_ts_count`、`tls_cert`/`tls_key`、`[hls.s3]`。 |
| `[httpflv]` | `[httpflv] legacy_hevc` | 默认 `false` 输出标准 Enhanced FLV (`hvc1`)；兼容旧播放器可设 `true` 或单请求传 `?hevc=legacy`。 |
| *（无 `bind` 字段）* | 所有协议均支持 `bind = "0.0.0.0"` | 支持精确指定监听网卡地址。 |
| *（无）* | `[srt]` | 新增纯安全 Rust Live SRT 监听配置节。 |

### 迁移前后完整对照示例

```toml title="旧版 v1 配置 (v0.14)"
[rtmp]
enabled = true
port = 1935
gop_num = 1

[hls]
enabled = true
port = 8081
need_record = true

[httpapi]
port = 8000

[httpnotify]
enabled = true
on_publish = "http://127.0.0.1:3001/on_publish"

[authsecret]
key = "secret-key"
password = "secret-password"
```

```toml title="新版 v2 配置 (v0.16)"
[rtmp]
enabled = true
bind = "0.0.0.0"
port = 1935
initial_gops = 1
ring_capacity = 2048

[hls]
enabled = true
bind = "0.0.0.0"
port = 8081
variant = "mpegts"
mode = "eager_record"
record = true

[api]
enabled = true
bind = "127.0.0.1"
port = 8000
token = "replace-with-strong-token"

[webhooks]
enabled = true
timeout_ms = 3000
on_publish = "http://127.0.0.1:3001/on_publish"

[auth]
key = "secret-key"
password = "secret-password"
```

## 3. HTTP 管理 API 变更

v1 的 RPC 风格接口及 `{ error_code, desp, data }` 包装格式已替换为标准 RESTful 路由与 HTTP 状态码（`200`、`201`、`400`、`401`、`404`、`409`）：

| v1 接口 | v2 接口 | 说明 |
| :--- | :--- | :--- |
| `GET /api/query_whole_streams` | `GET /api/streams` | 查询活跃流列表（支持 `?top=N&app=live`） |
| `POST /api/query_stream` | `GET /api/streams/{app}/{stream}` | 查询单路流详情 |
| `POST /kick_off_client` | `DELETE /api/streams/{app}/{stream}` | 踢出活跃推流 |
| `POST /api/start_relay_stream` | `POST /api/relays/rtsp-pull` | 启动远程 RTSP 拉流任务 |
| `POST /api/stop_relay_stream` | `DELETE /api/relays/rtsp-pull/{id}` | 停止 RTSP 拉流任务 |
| *（无）* | `GET /api/relays/rtsp-pull` | 列出活跃 RTSP 拉流任务（凭据自动脱敏） |
| *（无）* | `GET /healthz` | 健康检查（`{"status":"ok"}`） |
| *（无）* | `GET /metrics` | Prometheus 监控指标 |

详见 [HTTP API 文档](../httpapi/http-api.md)。

## 4. Webhook 回调格式与行为变更

- **统一扁平 JSON 结构**：由旧版嵌套枚举（`{"Publish": {"identifier": {"Rtmp": ...}}}`）简化为：
  ```json
  {
    "event": "on_publish",
    "app": "live",
    "stream": "test",
    "protocol": "rtmp",
    "remote_addr": "127.0.0.1:57792"
  }
  ```
- **同步 `on_publish` 准入校验**：业务方返回任意非 `2xx` 状态码或超时（`timeout_ms`），XIU 将在握手阶段直接拒绝推流，无需再“先放行后踢流”。

详见 [Webhooks 文档](../httpcallback/http-callback.md)。

## 5. 默认行为与 CLI 差异

- **HLS 默认按需切片**：`[hls]` 默认 `mode = "on_demand"`（有观众请求才开始切片，空闲 `idle_timeout_secs` 后自动回收）。如需推流即生成切片或录制/上传 S3，请设置 `record = true` 或 `mode = "eager_record"`。
- **CLI 参数**：新增 `-u, --srt <port>` 与 `-a, --api <port>`，且 `-c, --config` 不能与其他端口参数混用。
