---
sidebar_position: 1
---

# HLS 录制与 S3 云端上传

XIU 支持将直播流录制为本地 HLS 点播文件（`m3u8` + 切片），并支持将生成的切片与播放列表自动上传至 **S3 兼容对象存储**（AWS S3、MinIO、Cloudflare R2、阿里云 OSS 等）。

## 本地 HLS 录制

在 `config.toml` 的 `[hls]` 中开启 `record = true`：

```toml
[hls]
enabled = true
bind = "0.0.0.0"
port = 8081
variant = "mpegts"       # 亦支持 "fmp4" / "low_latency"
mode = "eager_record"    # 开启 record = true 时会自动强制进入 eager_record 模式
record = true
path = "./recordings"
fragment = 4
live_ts_count = 6
```

### 直播 m3u8 与录制点播 m3u8

- **直播 m3u8**：`<stream_name>.m3u8`，仅保留最近 `live_ts_count` 个滑动窗口切片，不包含 `#EXT-X-ENDLIST`。
- **点播 m3u8**：`vod_<stream_name>.m3u8`，推流结束后自动生成，包含全部历史切片、`#EXT-X-PLAYLIST-TYPE:VOD` 以及 `#EXT-X-ENDLIST`：

```m3u8
#EXTM3U
#EXT-X-VERSION:3
#EXT-X-TARGETDURATION:6
#EXT-X-MEDIA-SEQUENCE:0
#EXT-X-PLAYLIST-TYPE:VOD
#EXT-X-ALLOW-CACHE:YES
#EXTINF:5.080
0.ts
#EXTINF:5.920
1.ts
#EXT-X-ENDLIST
```

## S3 兼容对象存储自动上传（`[hls.s3]`）

开启 `[hls.s3]` 后，XIU 会自动将 HLS 切片与 m3u8 文件上传至指定存储桶，并自动切换为 `eager_record` 模式（即使没有实时 HLS 观众也会自动归档）：

```toml
[hls]
enabled = true
port = 8081
variant = "mpegts"
record = true

[hls.s3]
enabled = true
bucket = "my-live-recordings"
region = "us-east-1"
access_key = "AKIA..."              # 可选：不填则使用 AWS 默认凭据链
secret_key = "..."                  # 可选
endpoint = "http://127.0.0.1:9000"  # 可选：适配 MinIO / Cloudflare R2 等自定义 Endpoint
prefix = "live-archive/"            # 可选：存储桶内路径前缀
```

## 切片完成回调（`on_hls`）

如需在每个 HLS 切片生成后触发下游处理（转码、截图、CDN 预热等），可在 `[webhooks]` 中配置 `on_hls`，详见 [Webhooks 文档](../httpcallback/http-callback.md)。
