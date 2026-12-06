---
sidebar_position: 1
---

# Webhooks (HTTP 回调通知)

XIU 支持在推流、断流、播放、停止播放以及 HLS 切片生成时，向业务后端发送 HTTP `POST` JSON 回调通知。

## 配置

在 `config.toml` 中配置 `[webhooks]`：

```toml
[webhooks]
enabled = true
timeout_ms = 3000
on_publish = "http://127.0.0.1:3001/on_publish"
on_unpublish = "http://127.0.0.1:3001/on_unpublish"
on_play = "http://127.0.0.1:3001/on_play"
on_stop = "http://127.0.0.1:3001/on_stop"
on_hls = "http://127.0.0.1:3001/on_hls"
```

## 回调机制说明

| 事件 | 模式 | 行为说明 |
| :--- | :--- | :--- |
| `on_publish` | **同步准入校验** | 阻塞推流握手（最长等待 `timeout_ms`）。业务端返回 HTTP `2xx` 允许推流；返回非 `2xx` 或超时将直接拒绝推流。 |
| `on_unpublish` | 异步通知 | 推流端断开或被 API 踢出（`detail: "kicked"`）时触发。 |
| `on_play` | 异步通知 | 播放端开始拉流时触发。 |
| `on_stop` | 异步通知 | 播放端断开连接时触发。 |
| `on_hls` | 异步通知 | HLS 切片生成完毕时触发（`detail` 为切片路径）。 |

## JSON 请求体格式

### `on_publish`

```json
{
  "event": "on_publish",
  "app": "live",
  "stream": "test",
  "protocol": "rtmp",
  "remote_addr": "127.0.0.1:57792"
}
```

### `on_unpublish` / `on_play` / `on_stop` / `on_hls`

```json
{
  "event": "on_play",
  "app": "live",
  "stream": "test",
  "protocol": "httpflv",
  "detail": "127.0.0.1:57196"
}
```

```json
{
  "event": "on_hls",
  "app": "live",
  "stream": "test",
  "protocol": "hls",
  "detail": "./live/test/0.ts"
}
```

## 本地测试接收服务

为了方便本地联调，XIU 源码内附带了一个简单的回调接收程序（`http-server`），编译后即可直接运行查看收到的 JSON 回调：

```shell
./target/debug/http-server
```
