---
sidebar_position: 2
---

# RTMP 与 Enhanced RTMP (v1/v2)

XIU 同时支持传统 RTMP 与 **Enhanced RTMP（v1/v2）**，具备连接级能力协商（`fourCcList`、`FourCcInfoMap`、`capsEx`）、`ModEx` 纳秒级时间戳偏移、`Multitrack` 默认主轨解析、HDR `colorInfo` 元数据透传以及停机 `ReconnectRequest` 优雅重连通知。

## 支持的编解码器

- **视频**：H.264（`avc1`）、H.265（Enhanced RTMP `hvc1` 及传统 `CodecID=12` / `0x1C`，对传统客户端自动回退）、AV1（`av01`）
- **音频**：AAC（`mp4a`）、零转码 Opus（`Opus`）

## 推流

### FFmpeg — 传统 H.264 / AAC

```shell
ffmpeg -re -stream_loop -1 -i test.mp4 \
  -c:v copy -c:a copy \
  -f flv -flvflags no_duration_filesize \
  rtmp://127.0.0.1:1935/live/test
```

### FFmpeg — Enhanced RTMP（AV1 + Opus）

```shell
ffmpeg -re -f lavfi -i testsrc2=size=1280x720:rate=30 \
  -f lavfi -i sine=frequency=440:sample_rate=48000 \
  -c:v libsvtav1 -preset 10 -g 30 \
  -strict -2 -c:a libopus -b:a 64k \
  -f flv rtmp://127.0.0.1:1935/live/av1_test
```

### FFmpeg — Enhanced RTMP（H.265 / HEVC）

```shell
ffmpeg -re -stream_loop -1 -i hevc.mp4 \
  -c:v copy -c:a copy \
  -f flv rtmp://127.0.0.1:1935/live/hevc_test
```

### OBS 推流

OBS **29.1+** 原生支持 Enhanced RTMP（H.265 / AV1）。

![OBS RTMP 推流](/img/docs/scenarios/rtmp/obs_rtmp_push_en.png)

:::caution OBS 推流地址拆分注意事项
对于带鉴权的推流地址，例如 `rtmp://127.0.0.1:1935/live/test?token=123`：
- **服务器（Server）**：`rtmp://127.0.0.1:1935/live`
- **推流码（Stream Key）**：`test?token=123`
:::

## 播放

```shell
ffplay -i rtmp://127.0.0.1:1935/live/test
# 带 Token 鉴权
ffplay -i "rtmp://127.0.0.1:1935/live/test?token=123"
```

当播放端在 `connect.fourCcList` 中未协商 `hvc1` 能力时，XIU 会对 H.265 流自动回退为传统 HEVC（`CodecID=12` / `0x1C`）封装格式。

## 集群转发（静态转推与静态回源）

XIU 支持部署源站-边缘 RTMP 集群，节点间自动协商 Enhanced RTMP 能力。

### 静态转推（边缘 → 源站）

边缘节点 `config_push.toml`：

```toml title="config_push.toml"
[rtmp]
enabled = true
port = 1935

[[rtmp.push]]
enabled = true
address = "127.0.0.1"
port = 1936
```

源站节点 `config_origin.toml`：

```toml title="config_origin.toml"
[rtmp]
enabled = true
port = 1936
```

启动两个节点：

```shell
xiu -c config_origin.toml
xiu -c config_push.toml
```

向 `:1935` 推流后，流会自动转推到 `:1936`，两端均可播放。

### 静态回源（边缘 ← 源站）

源站节点 `config_origin.toml`：

```toml title="config_origin.toml"
[rtmp]
enabled = true
port = 1935
```

边缘节点 `config_pull.toml`：

```toml title="config_pull.toml"
[rtmp]
enabled = true
port = 1936

[rtmp.pull]
enabled = true
address = "127.0.0.1"
port = 1935
```

启动两个节点：

```shell
xiu -c config_origin.toml
xiu -c config_pull.toml
```

向源站 `:1935` 推流，当观众从边缘 `:1936` 请求播放时，边缘节点会自动按需回源拉流。
