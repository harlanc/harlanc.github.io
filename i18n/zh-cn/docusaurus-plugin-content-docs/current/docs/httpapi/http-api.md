---
sidebar_position: 1
---

# HTTP 管理 API 与 Prometheus 监控

XIU 提供非阻塞的 RESTful 管理 HTTP API，并内置 **Prometheus `/metrics`** 指标导出接口。

在 `config.toml` 中配置 `[api]`（详见 [配置文件](../configurations/config-file.md#api)），或在命令行使用 `-a 8000` 开启。

```toml
[api]
enabled = true
bind = "127.0.0.1"
port = 8000
token = "replace-with-strong-bearer-token"
```

## 鉴权方式

当配置了 `[api].token` 时，**所有接口**均需要携带 Bearer Token（常量时间比对校验）：

```shell
curl -H "Authorization: Bearer replace-with-strong-bearer-token" \
  http://127.0.0.1:8000/api/streams
```

未携带或 Token 错误时返回 `401 Unauthorized` 与 `WWW-Authenticate: Bearer`。

---

## 接口列表

### 健康检查

```shell
curl http://127.0.0.1:8000/healthz
```

响应（`200 OK`）：

```json
{ "status": "ok" }
```

---

### 查询所有活跃流

返回全局统计信息及所有活跃流快照。支持可选查询参数 `?top=N`（按观众数和入流字节数降序取 Top N）和 `?app=<app>` 过滤。

```shell
curl "http://127.0.0.1:8000/api/streams?top=10&app=live"
```

响应（`200 OK`）：

```json
{
  "stats": {
    "active_streams": 1,
    "active_subscribers": 3,
    "publishes_total": 4,
    "kicks_total": 0
  },
  "streams": [
    {
      "app": "live",
      "stream": "test",
      "generation": 1,
      "source_protocol": "rtmp",
      "uptime_ms": 42180,
      "readers": 3,
      "in_bytes": 12451840,
      "in_frames": 2530,
      "out_bytes": 37355520,
      "out_frames": 7590,
      "video": {
        "codec": "h264",
        "width": 1280,
        "height": 720
      },
      "audio": {
        "codec": "aac",
        "sample_rate": 48000,
        "channels": 2
      },
      "aac_bridge_active": false,
      "opus_bridge_active": true
    }
  ]
}
```

---

### 查询单路流详情

```shell
curl http://127.0.0.1:8000/api/streams/live/test
```

流存在时返回 `200 OK`（单个 `StreamSnapshot` 对象），不存在时返回 `404 Not Found`。

---

### 踢出活跃推流

主动断开推流端并关闭该流的环形缓冲区，同时触发 `on_unpublish` Webhook（`"detail": "kicked"`）。

```shell
curl -X DELETE http://127.0.0.1:8000/api/streams/live/test
```

响应（`200 OK`）：

```json
{
  "kicked": true,
  "app": "live",
  "stream": "test"
}
```

---

### RTSP 拉流转发

#### 查询所有活跃 RTSP 拉流任务

```shell
curl http://127.0.0.1:8000/api/relays/rtsp-pull
```

响应（`200 OK`，`server_address` 中内嵌的 `user:password@` 凭据和 `?query` 参数会自动脱敏）：

```json
{
  "relays": [
    {
      "id": "cam-01",
      "app": "live",
      "stream": "camera1",
      "server_address": "192.168.1.50:554"
    }
  ]
}
```

#### 启动 RTSP 拉流任务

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

响应（`201 Created`）：

```json
{
  "id": "cam-01",
  "app": "live",
  "stream": "camera1",
  "status": "started"
}
```

如果相同 `id` 的任务已存在，返回 `409 Conflict`。

#### 停止 RTSP 拉流任务

```shell
curl -X DELETE http://127.0.0.1:8000/api/relays/rtsp-pull/cam-01
```

响应（`200 OK`）：

```json
{
  "stopped": true,
  "id": "cam-01"
}
```

---

### 运行时日志级别热更新

无需重启服务，即可在运行时查询或动态调整全局及模块级 `tracing` `EnvFilter` 规则。此外，管理 API 会自动透传或生成 `X-Trace-Id` 响应头（支持读取请求头 `X-Trace-Id` / `X-Request-Id`）以便与结构化日志联动排查。

#### 查询当前日志过滤规则

```shell
curl http://127.0.0.1:8000/api/log
```

响应（`200 OK`）：

```json
{
  "filter": "info"
}
```

#### 动态更新日志过滤规则

```shell
curl -X PUT http://127.0.0.1:8000/api/log \
  -H "Content-Type: application/json" \
  -d '{ "filter": "info,rtmp=debug,xwebrtc=debug" }'
```

响应（`200 OK`）：

```json
{
  "filter": "info,rtmp=debug,xwebrtc=debug"
}
```

若过滤规则语法无效，返回 `400 Bad Request`。

---

## Prometheus 监控指标（`GET /metrics`）

XIU 原生导出 Prometheus 文本格式指标（`text/plain; version=0.0.4`）：

```shell
curl http://127.0.0.1:8000/metrics
```

| 指标名称 | 类型 | 标签 | 说明 |
| :--- | :--- | :--- | :--- |
| `xiu_active_streams` | gauge | — | 当前活跃推流数 |
| `xiu_active_subscribers` | gauge | — | 全局活跃订阅（播放）端总数 |
| `xiu_publishes_total` | counter | — | 启动以来累计推流次数 |
| `xiu_kicks_total` | counter | — | 通过 API 主动踢流累计次数 |
| `xiu_rtsp_pull_relays_active` | gauge | — | 当前活跃的 RTSP 拉流工作线程数 |
| `xiu_stream_in_bytes_total` | counter | `app`, `stream`, `protocol` | 单路流累计入流字节数 |
| `xiu_stream_in_frames_total` | counter | `app`, `stream`, `protocol` | 单路流累计入流帧数 |
| `xiu_stream_out_bytes_total` | counter | `app`, `stream`, `protocol` | 单路流累计出流字节数 |
| `xiu_stream_out_frames_total` | counter | `app`, `stream`, `protocol` | 单路流累计出流帧数 |
| `xiu_stream_subscribers` | gauge | `app`, `stream`, `protocol` | 单路流当前活跃观众数 |
| `xiu_stream_uptime_seconds` | gauge | `app`, `stream`, `protocol` | 单路流已持续推流时长（秒） |
