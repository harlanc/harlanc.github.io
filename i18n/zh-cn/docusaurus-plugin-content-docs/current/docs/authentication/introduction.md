---
sidebar_position: 1
---

# 鉴权说明

XIU 支持 **Simple 简单密码鉴权**、**MD5 Token 鉴权** 以及 **Webhook 同步准入鉴权**，全面覆盖 `rtmp`、`rtsp`、`webrtc`、`srt`、`moq`、`httpflv`、`hls` 全部协议。

全局密钥配置在 `[auth]` 中，各协议通过 `[<protocol>.auth]` 独立控制推流/拉流鉴权开关与算法。

## Simple 简单鉴权

在 `config.toml` 中配置 `[auth]`：

```toml
[auth]
password = "pull-or-default-password"
push_password = "optional-separate-push-password"  # 可选：若不填则推流回退使用 password

[rtmp.auth]
push_enabled = true
pull_enabled = true
algorithm = "simple"
```

在推/拉流 URL 中携带 `?token=...` 参数（HTTP 协议如 WHIP/WHEP 亦支持 `Authorization: Bearer <token>` 请求头，MoQ 还支持 MOQT `AUTHORIZATION_TOKEN (0x03)` 参数）：

```text
rtmp://127.0.0.1:1935/live/test?token=optional-separate-push-password
rtsp://127.0.0.1:5544/live/test?token=pull-or-default-password
http://127.0.0.1:8080/live/test.flv?token=pull-or-default-password
http://127.0.0.1:8081/live/test/test.m3u8?token=pull-or-default-password
http://127.0.0.1:8900/whip?app=live&stream=test&token=optional-separate-push-password
http://127.0.0.1:8900/whep?app=live&stream=test&token=pull-or-default-password
moqt://127.0.0.1:4443/live/test?token=pull-or-default-password
```

## MD5 鉴权

配置 `[auth].key` 并将对应协议的 `algorithm` 设为 `"md5"`：

```toml
[auth]
key = "md5string"

[rtmp.auth]
push_enabled = true
pull_enabled = true
algorithm = "md5"
```

Token 计算规则为：

```text
token = md5("{key}{stream_name}")
```

例如当 `key = "md5string"` 且 `stream_name = "test"` 时：

```text
md5("md5stringtest") = 7c90e1d36795f97972e45f5032c19b4a
```

携带鉴权参数的推流地址为：

```text
rtmp://127.0.0.1:1935/live/test?token=7c90e1d36795f97972e45f5032c19b4a
```

## 自定义动态鉴权（Webhook + API）

如需结合业务数据库、JWT 或动态权限系统进行鉴权：

1. 配置 `[webhooks].on_publish` —— XIU 会在接收推流前**同步**请求该接口，业务端返回非 `2xx` 状态码即可在握手阶段直接拒绝推流。
2. 如需在直播中途撤销权限，可调用 [HTTP 管理 API](../httpapi/http-api.md#踢出活跃推流) `DELETE /api/streams/{app}/{stream}` 主动踢流。

详见 [Webhooks 回调文档](../httpcallback/http-callback.md)。
