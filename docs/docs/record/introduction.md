---
sidebar_position: 1
---

# HLS Recording & S3 Cloud Upload

XIU supports recording live streams into local HLS VOD playlists (`m3u8` + segments) and automatically uploading HLS segments and playlists to **S3-compatible object storage** (AWS S3, MinIO, Cloudflare R2, Aliyun OSS, etc.).

## Local HLS Recording

Enable `record = true` under `[hls]` in `config.toml`:

```toml
[hls]
enabled = true
bind = "0.0.0.0"
port = 8081
variant = "mpegts"       # or "fmp4" / "low_latency"
mode = "eager_record"    # automatically forced to eager_record when record = true
record = true
path = "./recordings"
fragment = 4
live_ts_count = 6
```

### Live vs. Recorded VOD Playlists

- **Live playlist**: `<stream_name>.m3u8` — keeps a sliding window of the latest `live_ts_count` segments without `#EXT-X-ENDLIST`.
- **Recorded VOD playlist**: `vod_<stream_name>.m3u8` — generated after the publisher stops, containing all recorded segments and `#EXT-X-ENDLIST` with `#EXT-X-PLAYLIST-TYPE:VOD`:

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

## Automatic S3-Compatible Upload (`[hls.s3]`)

XIU can upload generated HLS segments and playlists directly to any S3-compatible bucket. Enabling `[hls.s3]` automatically switches HLS to `eager_record` mode so streams are archived even without live HLS viewers.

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
access_key = "AKIA..."              # Optional: uses AWS default credential chain if omitted
secret_key = "..."                  # Optional
endpoint = "http://127.0.0.1:9000"  # Optional: for MinIO / Cloudflare R2 / custom S3 endpoints
prefix = "live-archive/"            # Optional key prefix inside the bucket
```

## Segment Webhook (`on_hls`)

To trigger post-processing pipelines (transcoding, thumbnailing, CDN pre-warming) whenever a new segment is finalized, configure `on_hls` under `[webhooks]`. See [Webhooks](../httpcallback/http-callback.md).
