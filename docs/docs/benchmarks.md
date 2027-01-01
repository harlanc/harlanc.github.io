---
title: Performance Benchmarks
sidebar_position: 9
description: Comprehensive dual-host performance benchmarks comparing XIU v0.18.1 against SRS 6.0.196 and MediaMTX v1.23.0 across HTTP-FLV, RTMP, RTSP, SRT, WebRTC (WHIP/WHEP), and MoQ.
---

# Performance Benchmarks

This page presents end-to-end dual-host benchmark results comparing **XIU v0.18.1** against **SRS 6.0.196** and **MediaMTX v1.23.0**, alongside XIU's local Criterion microbenchmark baselines and production `[runtime]` tuning recommendations.

For the full methodology, flamegraph profiling discoveries, fair-alignment pitfalls (such as hidden HLS segmenting and GOP cache discrepancies), and optimization engineering details, read the companion blog post: [Benchmarking XIU Against SRS & MediaMTX: Methodology, Profiling & Optimization](../blog/benchmark-methodology-and-results.md).

![XIU v0.18.1 vs SRS 6.0.196 vs MediaMTX v1.23.0 Benchmark Overview](/img/benchmark-chart.svg)

---

## 1. Testbed & Measurement Rules

- **Hardware**: Two identical Alibaba Cloud `ecs.c8i.2xlarge` instances (8 vCPU Intel Xeon dedicated cores, 16 GiB RAM, Ubuntu 22.04 LTS) in the same VPC and availability zone — one dedicated **SUT** (System Under Test) and one dedicated **LoadGen** (Load Generator).
- **Tested Servers**:
  - **XIU v0.18.1 (`current`)**: Single-thread Tokio runtime (`[runtime] mode = "current"`), `merged_write_ms = 100`.
  - **XIU v0.18.1 (`multi`, 8T)**: Default multi-thread Tokio runtime (8 worker threads), `merged_write_ms = 100`.
  - **SRS `6.0.196`**: Official `ossrs/srs:6` with `--network=host`, `max_connections 10000`, `warn` log level.
  - **MediaMTX `v1.23.0`**: Native binary, `warn` log level, single multiplexed WebRTC UDP port (`:8189`).
- **Stream Profiles**:
  - **L2 (Standard Live)**: 720p H.264 2 Mbps + AAC 128 kbps (30 fps, 2 s GOP).
  - **L1 (High-Concurrency Low-Bitrate)**: 360p H.264 500 kbps + AAC 64 kbps (25 fps, 2 s GOP).
- **Metrics & Isolation**:
  - **Clean Restart per Step**: Every server process/container is restarted cleanly before each `(protocol × concurrency)` test point, preventing unreturned allocator/pool memory from previous runs from inflating RSS.
  - **Strict Alignment**: All three servers run with **0-HLS** (`hls.mode = "on_demand"` / `hls { enabled off; }` / `hlsAlwaysRemux: no`) and **0-GOP cache** (`gop_cache = false` / `gop_cache off` / cacheless relay) on the exact same dual-host pair in the same batch.
  - **CPU%**: `top` convention (`100%` = 1 full vCPU core), averaged over a 35 s steady-state window after ramp-up.
  - **RSS**: Peak resident set size (MB) during the steady-state window.
  - Lower is better for both CPU% and RSS.

---

## 2. 1-to-N Live Fan-Out (Egress)

### L2 Standard Live (720p 2 Mbps + AAC 128k — 100 / 300 / 500 Connections)

| Protocol | Conns | **XIU (`current`)** | **XIU (`multi`, 8T)** | **SRS `6.0.196`** | **MediaMTX `v1.23.0`** |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **HTTP-FLV** | 100 | **1.09%** / 29.1 MB | 2.23% / **28.0 MB** | 1.11% / 31.0 MB | *(unsupported)* |
| **HTTP-FLV** | 500 | 4.65% / 33.1 MB | 9.41% / **32.2 MB** | **4.56%** / 48.6 MB | *(unsupported)* |
| **RTMP** | 100 | 1.14% / 31.0 MB | 2.34% / **29.0 MB** | **0.91%** / 32.1 MB | 15.28% / 62.5 MB |
| **RTMP** | 500 | 4.96% / 41.1 MB | 10.49% / **39.6 MB** | **3.59%** / 53.1 MB | 69.98% / 134.4 MB |
| **RTSP (TCP)** | 100 | **1.26%** / 32.8 MB | 2.77% / **31.4 MB** | *(unsupported)* | 16.97% / 62.6 MB |
| **RTSP (TCP)** | 500 | **5.79%** / 46.7 MB | 12.29% / **45.4 MB** | *(unsupported)* | 104.74% / 120.4 MB |
| **SRT** | 100 | **7.27%** / 42.3 MB | 15.40% / **40.8 MB** | 15.94% / 106.3 MB | 40.36% / 76.0 MB |
| **SRT** | 500 | **33.71% / 113.8 MB** | 65.96% / 116.1 MB | 86.31% / 428.1 MB | 189.82% / 178.4 MB |
| **WebRTC (WHEP)** | 100 | 7.84% / **76.5 MB** | 14.77% / 77.6 MB | **6.90%** / 80.9 MB | 20.62% / 484.0 MB |
| **WebRTC (WHEP)** | 500 | 41.06% / 295.7 MB *(598 Mbps)* | 67.00% / 300.9 MB *(598 Mbps)* | **35.27% / 291.0 MB** *(573 Mbps)* | 103.10% / 2,185.3 MB *(586 Mbps)* |
| **MoQ (Raw QUIC)** | 100 | **9.07% / 46.0 MB** | 19.25% / 46.9 MB | *(unsupported)* | *(draft mismatch)* |
| **MoQ (Raw QUIC)** | 300 | **27.43%** / 76.7 MB | 56.82% / **76.3 MB** | *(unsupported)* | *(draft mismatch)* |
| **MoQ-WT (H3)** | 100 | **9.10% / 46.7 MB** | 19.40% / 46.8 MB | *(unsupported)* | *(draft mismatch)* |
| **MoQ-WT (H3)** | 300 | **27.20% / 77.6 MB** | 56.94% / 78.0 MB | *(unsupported)* | *(draft mismatch)* |

> **Note on TCP merged-write & clean restarts**: SRS uses its default `mw_latency = 350 ms` coalescing window versus XIU's `100 ms` (3.5× lower added latency), which accounts for SRS's slight CPU edge on pure RTMP/HTTP-FLV fan-out. With clean per-step restarts, `MoQ-WT (H3)` memory drops to `77.6 MB` at 300 connections — matching raw QUIC `MoQ` (`76.7 MB`).

### L1 High-Concurrency Low-Bitrate (360p 500k + AAC 64k — 1,000 & 2,000 Connections)

| Protocol | Conns | **XIU (`current`)** | **XIU (`multi`, 8T)** | **SRS `6.0.196`** | **MediaMTX `v1.23.0`** |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **HTTP-FLV** | 1,000 | 6.81% / 26.7 MB | 14.23% / **25.2 MB** | **5.96%** / 69.8 MB | *(unsupported)* |
| **HTTP-FLV** | 2,000 | 13.36% / 36.4 MB | 28.04% / **34.8 MB** | **12.08%** / 113.4 MB | *(unsupported)* |
| **RTMP** | 1,000 | 6.84% / 41.6 MB | 16.20% / **39.2 MB** | **4.56%** / 79.3 MB | 74.46% / 186.8 MB |
| **RTMP** | 2,000 | 13.81% / 66.8 MB | 33.47% / **64.8 MB** | **9.40%** / 130.4 MB | 150.98% / 325.5 MB |

---

## 3. Multi-Stream Concurrent Ingest

### RTMP Multi-Stream Ingest — Strictly Aligned (0-HLS & 0-GOP Cache)

All three servers are configured with HLS disabled and GOP caching disabled (`gop_cache = false` in XIU, `gop_cache off` in SRS, default cacheless relay in MediaMTX), with a clean process restart before each step:

| Profile & Streams | Aggregate Ingest | **XIU (`current`)** | **XIU (`multi`, 8T)** | **SRS `6.0.196`** | **MediaMTX `v1.23.0`** |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **L2 × 100 streams** | 220 Mbps | **2.88%** / 23.6 MB | 3.05% / **21.0 MB** | 3.62% / 122.5 MB | 13.78% / 99.6 MB |
| **L2 × 500 streams** | 1.10 Gbps | **14.35% / 63.3 MB** | 15.49% / 63.5 MB | 20.81% / 510.0 MB | 68.19% / 200.3 MB |
| **L1 × 1,000 streams** | 600 Mbps | **13.70% / 113.2 MB** | 17.19% / 118.6 MB | 30.01% / 985.9 MB | 61.55% / 273.4 MB |
| **L1 × 2,000 streams** | 1.20 Gbps | **26.66% / 213.0 MB** | 33.64% / 222.2 MB | 59.63% / 1,941.3 MB | 128.39% / 495.4 MB |

At 2,000 concurrent RTMP publishers under identical 0-HLS / 0-GOP settings, XIU (`current`) uses **55.3% less CPU and 89.0% less RAM (9.1×) than SRS**, and **79.2% less CPU (4.8×) and 57.0% less RAM than MediaMTX**.

### Multi-Protocol Concurrent Ingest (L2 720p 2 Mbps, 0-GOP Aligned)

| Protocol & Streams | **XIU (`current`)** | **XIU (`multi`, 8T)** | **SRS `6.0.196`** | **MediaMTX `v1.23.0`** |
| :--- | :---: | :---: | :---: | :---: |
| **WebRTC (WHIP) × 50** *(60 Mbps)* | **4.36%** / 30.9 MB | 6.59% / **29.8 MB** | 4.85% / 133.2 MB | 15.93% / 103.4 MB |
| **WebRTC (WHIP) × 200** *(243 Mbps)* | **16.62%** / 76.8 MB | 30.02% / **76.5 MB** | 18.33% / 455.8 MB | 58.68% / 257.0 MB |
| **SRT × 100** *(230 Mbps)* | **11.64% / 77.7 MB** | 19.87% / 78.2 MB | 16.42% / 109.5 MB | 56.94% / 95.6 MB |
| **RTSP (TCP) × 50** *(110 Mbps)* | **2.37%** / 20.2 MB | 2.59% / **18.1 MB** | *(unsupported)* | 10.74% / 57.8 MB |
| **RTSP (TCP) × 100** *(220 Mbps)* | **4.65%** / 26.8 MB | 5.16% / **24.5 MB** | *(unsupported)* | 22.10% / 67.7 MB |
| **MoQ (Raw QUIC) × 50** | **1.86%** / 24.3 MB | 4.19% / **22.3 MB** | *(unsupported)* | *(draft mismatch)* |

---

## 4. Microkernel & Protocol Hot-Path Microbenchmarks (Criterion)

To prevent performance regressions during day-to-day development without requiring cloud infrastructure, XIU ships a built-in Criterion microbenchmark suite across 11 workspace crates (`cargo bench`). Selected single-core release baselines (Apple Silicon `arm64`, `lto = true`, `codegen-units = 1`):

| Crate | Benchmark | Median Latency | Throughput |
| :--- | :--- | :---: | :---: |
| `xiu-core` | `gop_ring_push/push_32_frame_batch` | `918.8 ns` | `259.5 GiB/s` |
| `xiu-core` | `gop_ring_zero_copy_fanout/512` (512 concurrent readers) | `305.4 µs` | `399.7 GiB/s` |
| `xiu-core` | `hub_registry_500_streams/parse_stream_key_and_subscribe` | `218.4 ns` | `4.58 Mops/s` |
| `xflv` | `flv_video_remux/encode_h264_idr_64kb_zero_copy` | `188.2 ns` | `324.4 GiB/s` |
| `xmpegts` | `mpegts_gop_1s/mux_30v_45a_to_188b_ts` | `35.9 µs` | `6.14 GiB/s` |
| `xfmp4` | `fmp4_cmaf_llhls/write_llhls_part_200ms` | `1.90 µs` | `45.5 GiB/s` |
| `rtmp` | `rtmp_chunk_64kb_video/packetize_64kb_into_4096b_chunks` | `11.7 µs` | `5.21 GiB/s` |
| `hls` | `llhls_playlist_and_blocking_lookup/blocking_reload_validate_and_resolve_part` | `21.2 ns` | `47.1 Mops/s` |
| `xrtp` | `xrtp_h264_zero_copy/pack_h264_idr_64kb_pieces_and_tcp_interleave` | `3.76 µs` | `16.2 GiB/s` |
| `xwebrtc` | `webrtc_rtp_h264/pack_h264_idr_64kb_fu_a` | `5.11 µs` | `12.0 GiB/s` |
| `xsrt` | `srt_aes_ctr_1316b_packet/encrypt_in_place/aes128` | `10.3 µs` | `121.7 MiB/s` |
| `xmoq` | `moq_loc_draft04_container/unpack_h264_idr_64kb_zero_copy` | `198.0 ns` | `308.3 GiB/s` |

---

## 5. Production Runtime Tuning (`[runtime]`)

Starting with XIU v0.18.1, all key performance levers discovered in these tests are configurable directly in `config.toml` (with CLI `--runtime` and environment variable overrides):

```toml title="config.toml"
[runtime]
mode = "multi"           # "multi" (default) | "current" (single-thread Tokio)
# worker_threads = 4     # Optional worker thread count when mode = "multi"
merged_write_ms = 100    # TCP egress (HTTP-FLV/RTMP/RTSP-TCP) coalescing window in ms (0 disables; auto-disabled for RTSP-UDP)
gop_cache = true         # Retain recent 3 GOPs when no readers are attached (false = 0-GOP cache)
```

### When to Choose `current` vs. `multi`

- **Use `mode = "current"`** (or deploy 1 `current`-mode process per vCPU behind a load balancer) when running **high-concurrency TCP fan-out (HTTP-FLV / RTMP / RTSP)**, **multi-stream ingest**, or **low-CPU-quota containers (1–2 vCPU)**. Single-thread Tokio avoids cross-core work-stealing and `Notify` cache-line bouncing, cutting CPU by **35%–55%** under single-core loads.
- **Use `mode = "multi"` (default)** when a single process must scale beyond 1 vCPU core — especially for **heavy WebRTC (WHIP/WHEP) DTLS/SRTP encryption**, **high-throughput MoQ (QUIC TLS)**, **SRT with AES encryption**, or **large-scale Opus ↔ AAC audio transcoding**.
- **Set `gop_cache = false`** for pure ingest/relay edges where streams have no local subscribers, reducing idle RSS by ~80%.
- **Set `merged_write_ms = 0`** only if you require absolute minimum per-frame TCP latency on HTTP-FLV/RTMP/RTSP at the cost of higher syscall/CPU overhead. Note that `merged_write_ms` **never** delays the initial GOP burst (zero TTFF penalty).
