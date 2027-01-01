---
title: 性能基准测试
sidebar_position: 9
description: XIU v0.18.1 与 SRS 6.0.196、MediaMTX v1.23.0 在双机阿里云环境下的全协议拉流扇出与多路推流性能基准测试报告，以及 Criterion 微基准与生产调优建议。
---

# 性能基准测试

本页汇总了 **XIU v0.18.1** 与 **SRS 6.0.196**、**MediaMTX v1.23.0** 在同规格双机云主机环境下的实测对比数据，同时提供 XIU 内置的 Criterion 微基准基线与生产环境 `[runtime]` 调优建议。

如果你对完整的测试方法、火焰图热点定位、公平对齐过程中的“坑”（例如 SRS 默认隐式 HLS 切片与三方 GOP 缓存策略差异）以及各项优化的工程实现感兴趣，请参阅配套博客：[XIU vs. SRS vs. MediaMTX 性能压测方法论与优化实录](../blog/benchmark-methodology-and-results.md)。

![XIU v0.18.1 vs SRS 6.0.196 vs MediaMTX v1.23.0 性能对比总览](/img/benchmark-chart.svg)

---

## 1. 测试环境与口径说明

- **硬件与网络**：两台同可用区、同 VPC 的阿里云 `ecs.c8i.2xlarge`（8 vCPU Intel 计算型独享核 / 16 GiB 内存 / Ubuntu 22.04 LTS），一台专作 **SUT**（被测服务），一台专作 **LoadGen**（压测发压机）。
- **被测服务配置**：
  - **XIU v0.18.1（单线程 `current`）**：`[runtime] mode = "current"`，`merged_write_ms = 100`。
  - **XIU v0.18.1（默认多线程 `multi`，8 线程）**：默认 8 Worker 线程，`merged_write_ms = 100`。
  - **SRS `6.0.196`**：官方镜像 `ossrs/srs:6`（`--network=host`，`max_connections 10000`，`warn` 日志级别）。
  - **MediaMTX `v1.23.0`**：裸进程运行（`warn` 日志级别，单端口 WebRTC UDP `:8189`）。
- **测试流档位**：
  - **L2 标准直播档**：720p H.264 2 Mbps + AAC 128 kbps（30 fps，2 秒 GOP）。
  - **L1 低码率高并发档**：360p H.264 500 kbps + AAC 64 kbps（25 fps，2 秒 GOP）。
- **统计口径与隔离纪律**：
  - **每测试点重启进程**：每个 `协议 × 并发档` 测试前均重启被测进程/容器，杜绝前序高水位测试未归还 OS 的堆/协程栈残留污染后续 RSS 读数。
  - **同批次严格对齐**：三方在同一对云主机、同一批次下均采用 **0-HLS**（`hls.mode = "on_demand"` / `hls { enabled off; }` / `hlsAlwaysRemux: no`）与 **0-GOP 缓存**（`gop_cache = false` / `gop_cache off` / 默认无 GOP 缓存）。
  - **CPU%**：`top` 口径（`100%` = 占满 1 个完整 vCPU 核），取爬坡稳定后的 35 秒稳态窗口均值。
  - **RSS**：稳态窗口内的峰值常驻内存（MB）。
  - CPU% 与 RSS 均为**越低越好**。

---

## 2. 场景一：1 推 N 拉高并发扇出（Egress）

### L2 标准直播档（720p 2 Mbps + AAC 128k — 100 / 300 / 500 并发）

| 协议 | 并发 | **XIU（单线程）** | **XIU（8 线程）** | **SRS `6.0.196`** | **MediaMTX `v1.23.0`** |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **HTTP-FLV** | 100 | **1.09%** / 29.1 MB | 2.23% / **28.0 MB** | 1.11% / 31.0 MB | *(不支持)* |
| **HTTP-FLV** | 500 | 4.65% / 33.1 MB | 9.41% / **32.2 MB** | **4.56%** / 48.6 MB | *(不支持)* |
| **RTMP** | 100 | 1.14% / 31.0 MB | 2.34% / **29.0 MB** | **0.91%** / 32.1 MB | 15.28% / 62.5 MB |
| **RTMP** | 500 | 4.96% / 41.1 MB | 10.49% / **39.6 MB** | **3.59%** / 53.1 MB | 69.98% / 134.4 MB |
| **RTSP (TCP)** | 100 | **1.26%** / 32.8 MB | 2.77% / **31.4 MB** | *(不支持)* | 16.97% / 62.6 MB |
| **RTSP (TCP)** | 500 | **5.79%** / 46.7 MB | 12.29% / **45.4 MB** | *(不支持)* | 104.74% / 120.4 MB |
| **SRT** | 100 | **7.27%** / 42.3 MB | 15.40% / **40.8 MB** | 15.94% / 106.3 MB | 40.36% / 76.0 MB |
| **SRT** | 500 | **33.71% / 113.8 MB** | 65.96% / 116.1 MB | 86.31% / 428.1 MB | 189.82% / 178.4 MB |
| **WebRTC (WHEP)** | 100 | 7.84% / **76.5 MB** | 14.77% / 77.6 MB | **6.90%** / 80.9 MB | 20.62% / 484.0 MB |
| **WebRTC (WHEP)** | 500 | 41.06% / 295.7 MB *(598 Mbps)* | 67.00% / 300.9 MB *(598 Mbps)* | **35.27% / 291.0 MB** *(573 Mbps)* | 103.10% / 2,185.3 MB *(586 Mbps)* |
| **MoQ (Raw QUIC)** | 100 | **9.07% / 46.0 MB** | 19.25% / 46.9 MB | *(不支持)* | *(草案差异)* |
| **MoQ (Raw QUIC)** | 300 | **27.43%** / 76.7 MB | 56.82% / **76.3 MB** | *(不支持)* | *(草案差异)* |
| **MoQ-WT (H3)** | 100 | **9.10% / 46.7 MB** | 19.40% / 46.8 MB | *(不支持)* | *(草案差异)* |
| **MoQ-WT (H3)** | 300 | **27.20% / 77.6 MB** | 56.94% / 78.0 MB | *(不支持)* | *(草案差异)* |

> **合并写窗口与进程隔离说明**：SRS 默认使用 `mw_latency = 350 ms` 合并写窗口，而 XIU 为 `100 ms`（引入的额外延迟低 3.5 倍），这是 SRS 在纯 RTMP/HTTP-FLV 扇出 CPU 略低的主因。每测试点干净重启后，`MoQ-WT (H3)` 300 并发内存仅 **`77.6 MB`**，与裸 QUIC `MoQ`（`76.7 MB`）基本持平。

### L1 低码率高并发档（360p 500k + AAC 64k — 1,000 & 2,000 并发）

| 协议 | 并发 | **XIU（单线程）** | **XIU（8 线程）** | **SRS `6.0.196`** | **MediaMTX `v1.23.0`** |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **HTTP-FLV** | 1,000 | 6.81% / 26.7 MB | 14.23% / **25.2 MB** | **5.96%** / 69.8 MB | *(不支持)* |
| **HTTP-FLV** | 2,000 | 13.36% / 36.4 MB | 28.04% / **34.8 MB** | **12.08%** / 113.4 MB | *(不支持)* |
| **RTMP** | 1,000 | 6.84% / 41.6 MB | 16.20% / **39.2 MB** | **4.56%** / 79.3 MB | 74.46% / 186.8 MB |
| **RTMP** | 2,000 | 13.81% / 66.8 MB | 33.47% / **64.8 MB** | **9.40%** / 130.4 MB | 150.98% / 325.5 MB |

---

## 3. 场景二：多路并发推流（Ingest）

### RTMP 多路推流 — 严格对齐（三方均 0-HLS 且 0-GOP 缓存）

三方均关闭 HLS 切片与 GOP 缓存（XIU `gop_cache = false`、SRS `gop_cache off`、MediaMTX 默认无 RTMP GOP 缓存），且每档位前重启进程：

| 档位与推流路数 | 目标入站总码率 | **XIU（单线程）** | **XIU（8 线程）** | **SRS `6.0.196`** | **MediaMTX `v1.23.0`** |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **L2 × 100 路** | 220 Mbps | **2.88%** / 23.6 MB | 3.05% / **21.0 MB** | 3.62% / 122.5 MB | 13.78% / 99.6 MB |
| **L2 × 500 路** | 1.10 Gbps | **14.35% / 63.3 MB** | 15.49% / 63.5 MB | 20.81% / 510.0 MB | 68.19% / 200.3 MB |
| **L1 × 1,000 路** | 600 Mbps | **13.70% / 113.2 MB** | 17.19% / 118.6 MB | 30.01% / 985.9 MB | 61.55% / 273.4 MB |
| **L1 × 2,000 路** | 1.20 Gbps | **26.66% / 213.0 MB** | 33.64% / 222.2 MB | 59.63% / 1,941.3 MB | 128.39% / 495.4 MB |

在 0-HLS、0-GOP 严格对齐条件下，2,000 路并发 RTMP 推流时 XIU（单线程）相比 SRS **CPU 降低 55.3%、内存降低 89.0%（9.1 倍）**；相比 MediaMTX **CPU 降低 79.2%（4.8 倍）、内存降低 57.0%**。

### 全协议多路推流对比（L2 720p 2 Mbps，0-GOP 对齐）

| 协议与推流路数 | **XIU（单线程）** | **XIU（8 线程）** | **SRS `6.0.196`** | **MediaMTX `v1.23.0`** |
| :--- | :---: | :---: | :---: | :---: |
| **WebRTC (WHIP) × 50** *(60 Mbps)* | **4.36%** / 30.9 MB | 6.59% / **29.8 MB** | 4.85% / 133.2 MB | 15.93% / 103.4 MB |
| **WebRTC (WHIP) × 200** *(243 Mbps)* | **16.62%** / 76.8 MB | 30.02% / **76.5 MB** | 18.33% / 455.8 MB | 58.68% / 257.0 MB |
| **SRT × 100** *(230 Mbps)* | **11.64% / 77.7 MB** | 19.87% / 78.2 MB | 16.42% / 109.5 MB | 56.94% / 95.6 MB |
| **RTSP (TCP) × 50** *(110 Mbps)* | **2.37%** / 20.2 MB | 2.59% / **18.1 MB** | *(不支持)* | 10.74% / 57.8 MB |
| **RTSP (TCP) × 100** *(220 Mbps)* | **4.65%** / 26.8 MB | 5.16% / **24.5 MB** | *(不支持)* | 22.10% / 67.7 MB |
| **MoQ (Raw QUIC) × 50** | **1.86%** / 24.3 MB | 4.19% / **22.3 MB** | *(不支持)* | *(草案差异)* |

---

## 4. 微内核与协议栈热路径微基准（Criterion）

为了在日常代码演进中不依赖云主机即可防性能回退，XIU 在 11 个核心 crate 中内置了 Criterion 微基准套件（执行 `cargo bench` 即可运行）。以下为 Apple Silicon `arm64` Release（`lto = true`, `codegen-units = 1`）本机单核基线摘录：

| Crate | 基准项 | 中位耗时 | 吞吐量 |
| :--- | :--- | :---: | :---: |
| `xiu-core` | `gop_ring_push/push_32_frame_batch` | `918.8 ns` | `259.5 GiB/s` |
| `xiu-core` | `gop_ring_zero_copy_fanout/512`（512 路并发订阅者） | `305.4 µs` | `399.7 GiB/s` |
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

## 5. 生产环境运行时调优（`[runtime]`）

压测中验证生效的关键性能开关均已收口到 `config.toml` 的 `[runtime]` 段（同时支持 CLI `--runtime` 与环境变量覆盖）：

```toml title="config.toml"
[runtime]
mode = "multi"           # "multi"（默认多线程） | "current"（单线程 Tokio）
# worker_threads = 4     # mode = "multi" 时可选指定工作线程数（默认 CPU 核数）
merged_write_ms = 100    # TCP 出站（HTTP-FLV/RTMP/RTSP-TCP）稳态合并写窗口 ms（0 关闭；RTSP-UDP 自动关闭）
gop_cache = true         # 无订阅者时保留最近 3 个 GOP（false 为 0-GOP 缓存，内存最低）
```

### `current` 与 `multi` 如何选型

- **推荐 `mode = "current"`**（或在多核机器上按“每核 1 进程 + 负载均衡”部署）：适用于 **HTTP-FLV / RTMP / RTSP 高并发拉流扇出**、**海量多路推流汇聚**，或 **1~2 vCPU 低配额容器**。单线程 Tokio 消除了跨核任务窃取与 `Notify` 缓存行抖动，单核负载下 CPU 可再降 **35%~55%**。
- **推荐 `mode = "multi"`（默认）**：适用于单进程需要吃满多核的 **CPU/加密密集型业务**，例如 **高并发 WebRTC（WHIP/WHEP）DTLS/SRTP 加密**、**高吞吐 MoQ（QUIC TLS）**、**SRT AES 加密** 或 **大规模 Opus ↔ AAC 音频转码**。
- **`gop_cache = false`**：适合纯推流汇聚/边缘转发节点（无本地拉流秒开需求），可将空闲推流内存降低约 80%。
- **`merged_write_ms = 0`**：仅在极端追求单帧 TCP 最低传输延迟、且不介意更高 syscall/CPU 开销时关闭。默认 `100ms` 仅作用于稳态发送，**首帧 / 首个 GOP 立即发送，零首屏延迟（TTFF）惩罚**。
