---
sidebar_position: 7
---

# HTTP-FLV 与 Enhanced FLV

XIU 支持将任意输入协议（RTMP、RTSP、WebRTC WHIP、SRT、MoQ）以低延迟 HTTP-FLV 分发，默认采用标准 **Enhanced FLV** 封装（支持 `hvc1`、`av01`、`Opus`），同时兼容传统 HEVC 播放器。

## 配置

```toml
[httpflv]
enabled = true
bind = "0.0.0.0"
port = 8080
legacy_hevc = false   # false（默认）：输出标准 Enhanced FLV ('hvc1')；true：传统 CodecID=12 (0x1C)
```

## 播放地址

```text
http://<host>:8080/<app>/<stream>.flv
```

使用 `ffplay` 播放：

```shell
ffplay -i http://127.0.0.1:8080/live/test.flv
```

## 查询参数

| 参数 | 可选值 | 说明 |
| :--- | :--- | :--- |
| `hevc` | `enhanced` \| `legacy` | 单请求覆盖 H.265 封装格式（标准 Enhanced FLV `hvc1` 或传统 `CodecID=12` / `0x1C`），优先级高于配置文件中的 `legacy_hevc`。 |
| `audio` | `opus` | 当源流包含 Opus 音频时，请求以 Enhanced FLV 零转码直通 Opus 音频（默认输出 AAC 以兼容主流播放器）。 |
| `token` | `<string>` | 开启 `[httpflv.auth]` 时的鉴权 Token。 |

### 示例

```shell
# 为旧版 flv.js / Jessibuca 播放器强制指定传统 HEVC (0x1C)
ffplay -i "http://127.0.0.1:8080/live/hevc_test.flv?hevc=legacy"

# 标准 Enhanced FLV：AV1 + 零转码 Opus 直通
ffplay -i "http://127.0.0.1:8080/live/av1_test.flv?audio=opus"
```
