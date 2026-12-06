---
sidebar_position: 2
---

# RTMP & Enhanced RTMP (v1/v2)

XIU supports both classic RTMP and **Enhanced RTMP (v1/v2)** with per-connection capability negotiation (`fourCcList`, `FourCcInfoMap`, `capsEx`), `ModEx` nanosecond timestamps, Multitrack default-track ingest, HDR `colorInfo` metadata passthrough, and graceful `ReconnectRequest`.

## Supported Codecs

- **Video**: H.264 (`avc1`), H.265 (`hvc1` via Enhanced RTMP & legacy `CodecID=12` / `0x1C` with automatic fallback for legacy clients), AV1 (`av01`)
- **Audio**: AAC (`mp4a`), zero-transcode Opus (`Opus`)

## Push (Publish)

### FFmpeg — Classic H.264 / AAC

```shell
ffmpeg -re -stream_loop -1 -i test.mp4 \
  -c:v copy -c:a copy \
  -f flv -flvflags no_duration_filesize \
  rtmp://127.0.0.1:1935/live/test
```

### FFmpeg — Enhanced RTMP (AV1 + Opus)

```shell
ffmpeg -re -f lavfi -i testsrc2=size=1280x720:rate=30 \
  -f lavfi -i sine=frequency=440:sample_rate=48000 \
  -c:v libsvtav1 -preset 10 -g 30 \
  -strict -2 -c:a libopus -b:a 64k \
  -f flv rtmp://127.0.0.1:1935/live/av1_test
```

### FFmpeg — Enhanced RTMP (H.265 / HEVC)

```shell
ffmpeg -re -stream_loop -1 -i hevc.mp4 \
  -c:v copy -c:a copy \
  -f flv rtmp://127.0.0.1:1935/live/hevc_test
```

### OBS Studio

OBS **29.1+** supports Enhanced RTMP (H.265 / AV1) out of the box.

![OBS RTMP Push](/img/docs/scenarios/rtmp/obs_rtmp_push_en.png)

:::caution Stream URL Split in OBS
For an authenticated URL like `rtmp://127.0.0.1:1935/live/test?token=123`:
- **Server**: `rtmp://127.0.0.1:1935/live`
- **Stream Key**: `test?token=123`
:::

## Play (Subscribe)

```shell
ffplay -i rtmp://127.0.0.1:1935/live/test
# With token authentication
ffplay -i "rtmp://127.0.0.1:1935/live/test?token=123"
```

When an H.265 stream is played by a client that does not negotiate `hvc1` in `connect.fourCcList`, XIU automatically falls back to legacy HEVC (`CodecID=12` / `0x1C`).

## Cluster Relay (Static Push & Pull)

XIU supports building origin-edge RTMP clusters with automatic Enhanced RTMP capability negotiation between nodes.

### Static Push (Edge → Origin)

Edge node `config_push.toml`:

```toml title="config_push.toml"
[rtmp]
enabled = true
port = 1935

[[rtmp.push]]
enabled = true
address = "127.0.0.1"
port = 1936
```

Origin node `config_origin.toml`:

```toml title="config_origin.toml"
[rtmp]
enabled = true
port = 1936
```

Start both nodes:

```shell
xiu -c config_origin.toml
xiu -c config_push.toml
```

Publishing to `:1935` automatically relays the stream to `:1936`, allowing playback from either node.

### Static Pull (Edge ← Origin)

Origin node `config_origin.toml`:

```toml title="config_origin.toml"
[rtmp]
enabled = true
port = 1935
```

Edge node `config_pull.toml`:

```toml title="config_pull.toml"
[rtmp]
enabled = true
port = 1936

[rtmp.pull]
enabled = true
address = "127.0.0.1"
port = 1935
```

Start both nodes:

```shell
xiu -c config_origin.toml
xiu -c config_pull.toml
```

Publish to `:1935`. When a viewer requests `rtmp://127.0.0.1:1936/live/test`, the edge node pulls the stream on demand from the origin.
