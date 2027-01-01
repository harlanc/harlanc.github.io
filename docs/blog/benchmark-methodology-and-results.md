---
sidebar_position: 2
title: "Benchmarking XIU Against SRS & MediaMTX: Methodology, Profiling & Optimization"
description: An objective, end-to-end engineering walkthrough of how we designed a fair dual-host benchmark comparing XIU v0.18.1, SRS 6.0.196, and MediaMTX v1.23.0, uncovered hidden bottlenecks with flamegraphs, and validated four core optimizations.
---

# Benchmarking XIU Against SRS & MediaMTX: Methodology, Profiling & Optimization

Performance claims for live media servers are notoriously easy to skew. A server can look artificially fast if it runs on `localhost` with no NIC interrupts, skips GOP caching while a competitor retains 2 seconds of video per stream, or quietly compares a single-threaded C++ coroutine engine against an 8-thread work-stealing runtime under a 30% single-core load.

We started from v0.18.0 and measured the optimized build for v0.18.1. When we set out to benchmark **XIU v0.18.1** against two widely deployed open-source media servers — **SRS 6.0.196** (C++ / State Threads) and **MediaMTX v1.23.0** (Go) — our goal was not to cherry-pick flattering numbers. We wanted an **objective, reproducible methodology** that would expose XIU's real bottlenecks, guide targeted optimizations, and leave behind a permanent regression baseline.

This post documents the entire workflow: testbed design, the hidden alignment traps we ran into, what CPU flamegraphs and memory profiles uncovered, the four core optimizations we shipped, and an honest breakdown of where each server wins and loses.

---

## 1. Two-Tier Benchmark Architecture

Rather than relying solely on cloud load tests (which are expensive and noisy for small code changes) or microbenchmarks (which miss syscalls, kernel TCP/UDP stacks, and allocator fragmentation), we split our benchmarking into two complementary layers:

```mermaid
flowchart LR
    subgraph P2["Phase 2: Local Microbenchmarks (Criterion)"]
        direction TB
        C1["11 Workspace Crates / 22 Bench Groups"]
        C2["GopRingBuffer, FLV/TS/fMP4, RTP/RTSP/SRT/WebRTC/MoQ"]
        C3["Run on every PR: cargo bench -- --baseline main"]
    end

    subgraph P1["Phase 1: Dual-Host Cloud Load Tests"]
        direction TB
        L1["Dedicated LoadGen (8 vCPU / 16 GiB)"]
        L2["Same-VPC Private Network (No NAT/Public Cap)"]
        L3["Dedicated SUT (8 vCPU / 16 GiB) + perf Flamegraphs"]
        L1 --> L2 --> L3
    end

    P2 -->|"Guards hot-path regressions locally"| P1
    P1 -->|"Exposes syscalls, scheduling & RSS"| P2
```

1. **Phase 2 — Local Criterion Microbenchmarks (`cargo bench`)**: Covers 11 crates (`xiu-core`, `xflv`, `xmpegts`, `xfmp4`, `rtmp`, `hls`, `xrtp`, `xrtsp`, `xwebrtc`, `xsrt`, `xmoq`). This runs in minutes on a developer laptop, confirms whether zero-copy paths stay zero-copy (e.g., `GopRingBuffer` 512-reader fan-out at **~400 GiB/s**), and even flagged a future optimization target before we touched a cloud host (`xsrt` AES-128-CTR single-core throughput at `121.7 MiB/s`).
2. **Phase 1 — Dual-Host Cloud Benchmarks**: Two identical Alibaba Cloud `ecs.c8i.2xlarge` instances (8 dedicated Intel Xeon vCPUs, 16 GiB RAM, Ubuntu 22.04 LTS) in the same VPC and availability zone. All media traffic flows over the private VPC interface so LoadGen CPU and NIC softirqs never contaminate the SUT.

---

## 2. Testbed Setup & Measurement Discipline

### OS & Kernel Hygiene

Both SUT and LoadGen received identical kernel tuning before any run:

- File descriptors: `fs.file-max = 1048576`, `ulimit -n 262144`
- Socket queues & buffers: `net.core.somaxconn = 65535`, `net.ipv4.tcp_max_syn_backlog = 65535`, `net.core.rmem_max = 16777216`, `net.core.wmem_max = 16777216`
- Ephemeral port range: `net.ipv4.ip_local_port_range = 1024 65535`, `net.ipv4.tcp_tw_reuse = 1`
- Logging: All three servers set to `warn` level so disk I/O and log formatting do not distort steady-state CPU.

### Stream Profiles & Scenarios

We generated pre-encoded synthetic H.264 + AAC test streams (`test_l2.flv`, `test_l1.flv`) once so LoadGen never spent CPU on real-time video encoding:

- **L2 (Standard Live)**: 720p H.264 2 Mbps + AAC 128 kbps, 30 fps, 2 s GOP — tested at **100 / 300 / 500** concurrent connections.
- **L1 (High-Concurrency Low-Bitrate)**: 360p H.264 500 kbps + AAC 64 kbps, 25 fps, 2 s GOP — tested at **1,000 / 2,000** concurrent connections.

Each run followed a strict lifecycle:
1. Cold-start (or isolate) the SUT process and verify zero lingering connections.
2. Ramp up all publishers/subscribers and wait until connection counts stabilize.
3. Sample SUT telemetry every 1 s over a **35–40 s steady-state window** via `monitor_sut.py`: `CPU%` (`top` convention where `100%` = 1 full vCPU core), peak `RSS` (MB), open file descriptors (`FD`), NIC throughput (`Mbps`), TCP retransmissions, and UDP receive/send errors.
4. On key XIU runs (500 connections across HTTP-FLV, RTMP, RTSP, SRT, WHEP, MoQ), attach `perf record -F 99 -g` during steady state to generate interactive SVG flamegraphs.

### Load Generators

We used industry-standard `srs-bench` (`sb_http_load`, `sb_rtmp_load`, `sb_rtmp_publish`, `sb_srt_load`) wherever possible for neutral cross-server generation, and XIU's standalone Rust protocol probes (`whip_whep_probe`, `rtsp_probe`, `srt_probe`, `moq_probe`) for WebRTC WHIP/WHEP, RTSP TCP, SRT publish, and MoQ. During cross-server testing, we also patched `whip_whep_probe` to support HTTP `Transfer-Encoding: chunked` so MediaMTX v1.23.0's `201 Created` WHEP signaling responses parsed identically to XIU and SRS.

---

## 3. Four Fair-Alignment Traps We Caught Along the Way

Running all three servers side by side immediately exposed four configuration and measurement asymmetries that would have invalidated naive comparisons:

### Trap 1: Implicit HLS Disk Segmenting in SRS

In our initial multi-stream RTMP publish run, SRS showed unexpectedly high CPU and memory. Inspecting the SRS container revealed that its default config had `hls { enabled on; }` active — meaning every single incoming RTMP stream was being continuously remuxed into MPEG-TS segments and written to disk, while neither XIU (which defaults to `hls.mode = "on_demand"`) nor MediaMTX was doing any HLS work.

**Fix**: We explicitly disabled HLS in SRS (`hls { enabled off; }`) and re-ran the entire multi-stream publish matrix. SRS's 500-stream L2 RTMP ingest immediately dropped to a clean `23.40% CPU / 698 MB RSS`.

### Trap 2: GOP Cache Asymmetry (0-GOP vs. 1-GOP vs. Unbounded Ring)

In 500-stream and 2,000-stream RTMP ingest tests, we noticed a massive RSS spread:
- **MediaMTX** used only `152.6 MB` at 500 streams — because its RTMP server does **not** retain a GOP cache by default (viewers wait up to a full 2 s GOP for the next keyframe).
- **SRS** (`gop_cache on`) retained **1 GOP** per stream (`698.1 MB` at 500 streams).
- **XIU (pre-optimization)** retained frames across the full `ring_capacity = 2048` slots (~20–30 seconds of video per idle stream!), consuming **4,667 MB** at 500 streams!

**Fix**:
1. We implemented prompt aged-GOP eviction in XIU's `GopRingBuffer` (retaining only 1 current GOP when `reader_count() == 0`, matching SRS `gop_cache on`) AND added an explicit `gop_cache = false` (0-GOP) mode.
2. We benchmarked multi-stream ingest under **both** alignments: **1-GOP enabled** (real-world instant playback) and **0-GOP strictly aligned** (pure ingest overhead across all three servers).

### Trap 3: Single-Thread Coroutines vs. Multi-Thread Work Stealing

SRS is architecturally single-threaded (`st-threads` cooperative coroutines on 1 OS thread), whereas Tokio defaults to a multi-threaded work-stealing scheduler (`8` worker threads on an 8-vCPU host).

When total CPU usage is below 1 core (`< 100%`), an 8-thread Tokio runtime pays a real tax: waking sleeping worker threads via `futex`, migrating connection tasks across cores, and bouncing `Arc` refcounts and `Notify` wait queues across L1/L2 caches. Simply switching XIU to Tokio's `current_thread` runtime cut CPU by **36%–55%** across every protocol under single-core loads — while multi-thread Tokio remained essential whenever a single process needed to exceed 1 core (like 500-way WebRTC SRTP encryption).

That finding directly motivated making `[runtime] mode = "multi" | "current"` a first-class configuration option in XIU.

### Trap 4: Process Reuse & Unreturned Allocator/Pool Memory (Why Clean Restarts Matter)

During an early pass where we reused the same server process across consecutive scenarios, SRS showed `434 MB` RSS on 2,000-way HTTP-FLV fan-out and `525 MB` on 100-stream SRT ingest, while XIU's `MoQ-WT (H3)` showed `675 MB`. To investigate why SRS's memory looked unusually high, we ran a dedicated 5-experiment RSS diagnosis using `/proc/<pid>/smaps_rollup`, `pmap -x`, and SRS's HTTP API:

- **Finding 1 — SRS retains memory after disconnect**: After 2,000 HTTP-FLV subscribers disconnected and idled for 10 s (`streams_total = 0`, `clients_total = 0`), SRS's RSS remained flat at `121.0 MB` (never returned to the OS). Reusing an SRS process after a prior high-water test artificially carried over ~400 MB of unreturned heap/coroutine-stack pools. With a **clean process/container restart before every single test point**, SRS's true 2,000-way HTTP-FLV RSS dropped to **`113.4 MB`** (and XIU's `MoQ-WT 300` dropped to **`77.6 MB`**, matching raw QUIC `MoQ`'s `76.7 MB`).
- **Finding 2 — SRS's ~1 MB/stream RTMP ingest footprint is genuine**: On 500-stream L2 RTMP ingest (0-GOP, 0-HLS, clean restart), SRS used **`520.4 MB`**. Disabling every optional module (`http_remux off`, `rtc off`, `srt off`, `hls off`, `gop_cache off`, `mr off`) changed RSS by only `0.8 MB` (**`519.6 MB`**), and 15 s after all 500 publishers disconnected RSS remained `522.4 MB`. `pmap -x` confirmed `507 MB` of private anonymous dirty pages from per-stream `SrsLiveSource` / `SrsOriginHub` / `SrsFastStream` buffers and State-Threads coroutine stack pools.

**Fix**: We re-ran all three servers (**XIU**, **SRS 6.0.196**, and **MediaMTX v1.23.0**) back-to-back on the exact same dual-host pair with **0-HLS, 0-GOP, and a clean server restart before every single `(protocol × concurrency)` test point**.

---

## 4. What Flamegraphs & RSS Profiles Uncovered: Four Core Optimizations

Our initial baseline runs + `perf` flamegraphs pinpointed four concrete bottlenecks in XIU. Fixing all four took ~500 lines of focused Rust changes with zero architectural rewrites:

### Optimization 1: Steady-State Merged Write (`next_batch_coalesced`)

**Symptom**: On 500-way HTTP-FLV / RTMP / RTSP fan-out, flamegraphs showed a classic thundering-herd pattern: every incoming video/audio frame (~75 fps combined) called `Notify::notify_waiters()`, waking all 500 reader tasks, each issuing a small `writev` syscall.

**Fix**: Added `RingReader::next_batch_coalesced(max_batch, window, min_bytes)` in `library/core/src/ring.rs` (default `100 ms` window, `32 KiB` threshold, configurable via `[runtime] merged_write_ms`):
- The **first batch (initial GOP)** always flushes immediately — **zero TTFF penalty**.
- `TracksUpdated` and `Closed` signals return immediately.
- In steady state, if a read returns fewer than `32 KiB`, the reader sleeps briefly so ~7–8 frames accumulate in the ring buffer and flush in a single vectored `writev`.

**Measured Impact (500 conns, L2 720p 2 Mbps)**:
- **HTTP-FLV**: `27.93% → 12.17%` (8-thread, **-56.4%**); `17.95% → 6.02%` (single-thread, **-66.5%**)
- **RTMP**: `32.03% → 13.37%` (8-thread, **-58.3%**); `17.01% → 6.75%` (single-thread, **-60.3%**)
- **RTSP (TCP)**: `37.99% → 15.22%` (8-thread, **-59.9%**); `18.01% → 7.35%` (single-thread, **-59.2%**)

### Optimization 2: Aged GOP Ring Eviction & Optional 0-GOP Cache

**Symptom**: `GopRingBuffer` waited for the 2,048-slot ring to wrap around before dropping old `SharedFrame` payloads, causing multi-stream ingest with 0 readers to hold 20–30 s of compressed video per stream.

**Fix**: On every incoming keyframe, track `evicted_seq` and immediately clear expired slots:
- `reader_count() == 0` and `gop_cache = true`: retain the latest 3 GOPs (bounding idle RSS while letting on-demand HLS cut its first segment immediately without waiting for another IDR).
- `reader_count() > 0`: retain up to 8 tracked GOPs for slow-reader recovery.
- `reader_count() == 0` and `gop_cache = false`: drop idle frames immediately and purge cached history as soon as the last reader disconnects (0-GOP mode).

**Measured Impact (RTMP Multi-Stream Ingest, single-thread)**:
- **L2 × 500 streams**: `4,667 MB → 793.8 MB` (1-GOP, **-83.0%**) / **`63.3 MB`** (0-GOP, **-98.6%**)
- **L1 × 2,000 streams**: `7,105 MB → 1,025.0 MB` (1-GOP, **-85.6%**) / **`212.3 MB`** (0-GOP, **-97.0%**)

### Optimization 3: SRT Lazy Direction Allocation & Bounded Sender Ring

**Symptom**: 500 concurrent SRT subscribers consumed `596 MB` RSS (~1.2 MB per connection). Every SRT connection eagerly allocated both a `LiveReceiver` and a 4,096-slot `LiveSender` ring regardless of whether the peer was publishing or playing.

**Fix**: Changed `run_connection_driver` in `protocol/srt/src/conn.rs` to lazily allocate `Option<LiveReceiver>` / `Option<LiveSender>` on first direction use (including on inbound `DropReq`), and started `LiveSender`'s ring at `1,024` slots when `send_latency_ms <= 250` while lazily doubling up to the full negotiated `max_flow_window` on large GOP bursts so unexpired packets are never prematurely evicted.

**Measured Impact (500 conns, L2 720p 2 Mbps, 1.16 Gbps)**:
- **SRT 500 RSS**: `596.4 MB → 129.5 MB` (**-78.3%**) — **3.4× lower than SRS** (`440 MB`) and lower than MediaMTX (`188 MB`), while cutting CPU to `41.07%` (single-thread) vs `98.66%` (SRS) and `235.38%` (MediaMTX).

### Optimization 4: Compact WHEP Interceptor Chain & QUIC Flow-Control Tuning

**Symptom**: 100-way WHEP used `481 MB` RSS and 500-way WHEP used `802 MB` RSS because send-only WHEP sessions registered the full default interceptor chain (including large NACK history buffers and receive-side trackers), and per-session UDP mux channels were oversized (`512` slots). Similarly, MoQ QUIC transport used default multi-megabyte receive/send windows.

**Fix**:
- In `protocol/webrtc/src/lib.rs`, switched send-only WHEP sessions to a minimal interceptor chain (`NackResponderBuilder::new().with_size(256)` + `SenderReportBuilder`), kept WHEP's UDP mux channel compact (`128` slots), and gave WHIP ingest sessions a dedicated `512`-slot channel so 200-stream WHIP ingest sustains full **243.6 Mbps** with zero packet drops.
- In `protocol/moq/src/tls.rs`, tuned `default_quic_transport_config()` (`send_window = 512 KiB`, `receive_window = 1 MiB`, `stream_receive_window = 256 KiB`, `max_idle_timeout = 15 s`).

**Measured Impact (clean per-step restart)**:
- **WHEP 100 RSS**: `481.3 MB → 76.5 MB` (**-84.1%**)
- **WHEP 500 RSS**: `802.5 MB → 295.7 MB` (**-63.2%**); **WHIP 200 ingest**: full **243.6 Mbps** at `76.8 MB` RSS.
- **MoQ Raw QUIC 300 RSS**: `76.7 MB`; **MoQ-WT (H3) 300 RSS**: `77.6 MB` (virtually identical to raw QUIC once measured with clean restarts).

### Interactive CPU Flamegraphs (500 Conns · L2 720p 2 Mbps)

Below are the interactive `perf` SVG flamegraphs captured during steady-state 500-connection fan-out runs on the 8-vCPU SUT. You can click any stack frame to zoom in, press `Ctrl+F` inside the frame to search symbols, or open the raw SVG in a new tab.

#### HTTP-FLV (500 Conns) — [Open full-screen SVG](/img/flamegraphs/httpflv_c500.svg)
<iframe src="/img/flamegraphs/viewer.html#file=httpflv_c500.svg" width="100%" height="500" style={{border: '1px solid var(--ifm-color-emphasis-300)', borderRadius: '8px', background: '#eee'}} title="HTTP-FLV 500 Conns Flamegraph" />

#### SRT (500 Conns) — [Open full-screen SVG](/img/flamegraphs/srt_c500.svg)
<iframe src="/img/flamegraphs/viewer.html#file=srt_c500.svg" width="100%" height="500" style={{border: '1px solid var(--ifm-color-emphasis-300)', borderRadius: '8px', background: '#eee'}} title="SRT 500 Conns Flamegraph" />

#### WebRTC WHEP (500 Conns) — [Open full-screen SVG](/img/flamegraphs/whep_c500.svg)
<iframe src="/img/flamegraphs/viewer.html#file=whep_c500.svg" width="100%" height="500" style={{border: '1px solid var(--ifm-color-emphasis-300)', borderRadius: '8px', background: '#eee'}} title="WebRTC WHEP 500 Conns Flamegraph" />

<details>
<summary>More interactive 500-connection flamegraphs (RTMP / RTSP / HLS)</summary>

- **RTMP (500 Conns)** — [Open full-screen SVG](/img/flamegraphs/rtmp_c500.svg)
  <iframe src="/img/flamegraphs/viewer.html#file=rtmp_c500.svg" width="100%" height="480" style={{border: '1px solid var(--ifm-color-emphasis-300)', borderRadius: '8px', background: '#eee'}} title="RTMP 500 Conns Flamegraph" />
- **RTSP TCP (500 Conns)** — [Open full-screen SVG](/img/flamegraphs/rtsp_c500.svg)
  <iframe src="/img/flamegraphs/viewer.html#file=rtsp_c500.svg" width="100%" height="480" style={{border: '1px solid var(--ifm-color-emphasis-300)', borderRadius: '8px', background: '#eee'}} title="RTSP 500 Conns Flamegraph" />
- **HLS (500 Conns)** — [Open full-screen SVG](/img/flamegraphs/hls_c500.svg)
  <iframe src="/img/flamegraphs/viewer.html#file=hls_c500.svg" width="100%" height="360" style={{border: '1px solid var(--ifm-color-emphasis-300)', borderRadius: '8px', background: '#eee'}} title="HLS 500 Conns Flamegraph" />

</details>

---

## 5. Objective Cross-Server Assessment

For the complete numerical tables across all 6 tested configurations, see the [Performance Benchmarks documentation](../docs/benchmarks.md). Looking objectively at the data, each server has clear architectural strengths and trade-offs:

### Where XIU Excels
- **Memory efficiency across the board**: Zero-copy `GopRingBuffer` fan-out (`Arc<MediaFrame>`) and compact per-session state keep RSS **3.1× lower than SRS** on 2,000-way HTTP-FLV (`36.4 MB` vs `113.4 MB`), **9.1× lower than SRS** on 2,000-stream 0-GOP RTMP ingest (`213.0 MB` vs `1,941.3 MB`), and **7.4× lower than MediaMTX** on 500-way WHEP (`295.7 MB` vs `2,185.3 MB`).
- **Lowest CPU on RTSP, SRT, and every multi-stream ingest tier**: In single-thread mode, XIU led on RTSP (`5.79%` at 500 vs MediaMTX `104.74%`), SRT (`33.71%` at 500 vs SRS `86.31%` and MediaMTX `189.82%`), and every single multi-stream ingest benchmark — 2,000-stream RTMP (`26.66%` vs SRS `59.63%` and MediaMTX `128.39%`), 200-stream WHIP (`16.62%` vs SRS `18.33%` and MediaMTX `58.68%`), 100-stream SRT (`11.64%` vs SRS `16.42%` and MediaMTX `56.94%`), RTSP 50–100, and MoQ 50.
- **Multi-core scalability when crypto dominates**: Switching to `mode = "multi"` lets a single XIU process scale across all 8 cores for crypto-heavy workloads (WebRTC DTLS/SRTP, MoQ QUIC TLS, SRT AES).

### Where SRS `6.0.196` Excels
- **Pure RTMP & HTTP-FLV high-concurrency fan-out CPU**: SRS's mature C++ `st-threads` loop and its default `350 ms` merged-write window (vs XIU's `100 ms`) edge out XIU slightly on CPU for 500-way (`3.59%` vs `4.96%` RTMP; `4.56%` vs `4.65%` HTTP-FLV) and 2,000-way (`9.40%` vs `13.81%` RTMP; `12.08%` vs `13.36%` HTTP-FLV) fan-out, as well as 500-way WHEP (`35.27%` vs `41.06%`).
- **Trade-offs observed**: Higher per-stream ingest memory (`510 MB` at 500 RTMP streams, `1,941 MB` at 2,000 RTMP streams, `456 MB` at 200 WHIP streams — ~1 MB/stream even in minimal pure-RTMP mode, and retained after disconnect), higher SRT CPU/RSS (`86.3% / 428 MB` at 500 conns), and no RTSP/MoQ support.

### Where MediaMTX `v1.23.0` Excels
- **Operational simplicity & broad protocol support**: Single Go binary, clean YAML config, and lower RTMP ingest RSS than SRS (`200 MB` at 500 streams, `495 MB` at 2,000 streams).
- **Trade-offs observed**: Go's per-goroutine memory/GC overhead and lack of steady-state TCP merged writes led to substantially higher CPU at scale (`70%–151%` on RTMP fan-out, `104.7%` on RTSP 500, `189.8%` on SRT 500, `128.4%` on 2,000 RTMP ingest) and `2,185 MB` RSS on 500-way WHEP.

---

## 6. Known Limitations & What We Didn't Measure Yet

To keep this report strictly honest, several dimensions were outside the scope of this round and remain on our roadmap:

1. **MediaMTX MoQ Interop**: MediaMTX v1.23.0's MoQ implementation uses a different control-frame wire format than `moqt-22` (`0x2F00 SETUP`), so cross-server MoQ comparisons were not possible yet.
2. **End-to-End Glass-to-Glass Latency & TTFF Percentiles**: This round focused on steady-state CPU, RSS, FD, and aggregate throughput. Automated p50/p95/p99 TTFF and glass-to-glass latency sweeps across all 7 protocols are planned next.
3. **SRT AES-128 / AES-256 Encryption at Scale**: Our Phase 2 Criterion microbenchmark measured `xsrt` AES-128-CTR at `121.7 MiB/s` (~973 Mbps) per core. Validating encrypted SRT on cloud hosts and investigating hardware AES-NI / ARMv8 Crypto acceleration is a top next step.
4. **On-Demand Audio Transcoding (`Opus ↔ AAC`) & Long-Running Soak/Churn**: Multi-hour connection churn (verifying zero RSS/FD drift) and 50-stream concurrent Opus↔AAC transcoding benchmarks remain to be run on cloud hosts.

---

## 7. Keeping Performance Regressions Out

Every optimization from this study is now backed by:
- **Built-in `[runtime]` configuration** (`mode`, `worker_threads`, `merged_write_ms`, `gop_cache`) in `config.toml` and CLI `--runtime`.
- **Workspace-wide Criterion microbenchmarks** (`cargo bench`) across all 11 crates, so contributors can verify hot-path latency and zero-copy throughput locally in seconds before opening a PR.
