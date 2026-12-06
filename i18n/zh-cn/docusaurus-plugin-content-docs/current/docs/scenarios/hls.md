---
sidebar_position: 7
---

# HLS / CMAF fMP4 / LL-HLS

XIU 支持三种 HLS 封装模式、两种生命周期触发策略、原生 **HTTPS + HTTP/2**（ALPN `h2` + `http/1.1`）、点播录制以及 **S3 兼容对象存储**自动上传。

## 封装模式（`variant`）

| `variant` | 容器格式 | 支持视频编码 | 典型延迟 | 说明 |
| :--- | :--- | :--- | :---: | :--- |
| `"mpegts"` *（默认）* | MPEG-TS (`.ts`) | H.264、H.265 | 6–15s | 兼容所有传统 HLS 播放器。 |
| `"fmp4"` | CMAF fMP4（`init.mp4` + `.m4s`） | H.264、H.265（`hvc1`）、AV1（`av01`） | 4–10s | 现代 CMAF 封装，原生支持 AV1。 |
| `"low_latency"` | CMAF fMP4 + Partial Segments | H.264、H.265（`hvc1`）、AV1（`av01`） | **1–3s** | 完整 **LL-HLS** 实现，支持阻塞列表重载（`_HLS_msn` / `_HLS_part`）、`#EXT-X-PRELOAD-HINT` 与 Delta 更新（`_HLS_skip`）。 |

## 触发策略（`mode`）

- **`"on_demand"` *（默认）***：按需切片。仅在第一位 HLS 观众请求 `.m3u8` 时启动切片任务，所有观众离开超过 `idle_timeout_secs`（默认 15 秒）后自动回收，极大节省 CPU 与磁盘 I/O。
- **`"eager_record"`**：推流即立即开始切片。当配置了 `record = true` 或 `[hls.s3] enabled = true` 时会自动切换为该模式。

## 低延迟 HLS（LL-HLS）配置示例

```toml
[hls]
enabled = true
bind = "0.0.0.0"
port = 8443
variant = "low_latency"
mode = "on_demand"
idle_timeout_secs = 15
fragment = 2              # 父分片目标时长（秒，LL-HLS 建议 1..=2）
part_duration_ms = 200    # 部分分片最小时长（毫秒，100..=1000，须 < fragment * 1000）
live_ts_count = 6         # 滑动窗口保留的父分片数

# 原生 HTTPS + HTTP/2（Safari / iOS 原生播放 LL-HLS 必需）
tls_cert = "/path/to/fullchain.pem"
tls_key  = "/path/to/privkey.pem"
```

:::tip Safari / iOS 与 HTTP/2 说明
Apple LL-HLS 规范要求 Safari 与 iOS 播放端必须通过 **HTTPS + HTTP/2** 访问。在 `[hls]` 中同时配置 `tls_cert` 与 `tls_key` 即可启用 XIU 内置的 `rustls` HTTPS + HTTP/2 服务（启动时自动做 PEM Fail-Fast 校验）；也可以在 XIU 前置 Nginx 或 Caddy 终止 TLS/HTTP2。
:::

## 播放地址

```text
http(s)://<host>:<port>/<app>/<stream>/<stream>.m3u8
```

示例：

```shell
ffplay -i http://127.0.0.1:8081/live/test/test.m3u8
```

关于 HLS 录制与 S3 对象存储上传，请参阅 [HLS 录制与 S3 云端上传](../record/introduction.md)。
