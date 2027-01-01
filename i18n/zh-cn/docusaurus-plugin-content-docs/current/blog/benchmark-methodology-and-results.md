---
sidebar_position: 2
title: "XIU vs. SRS vs. MediaMTX 性能压测方法论与优化实录"
description: 一篇客观、详尽的工程实践复盘：如何设计公平的双机云主机对比测试（XIU v0.18.1 vs. SRS 6.0.196 vs. MediaMTX v1.23.0），避开隐藏的配置不对齐陷阱，借助火焰图完成 4 项核心优化，并客观看待三方优劣。
---

# XIU vs. SRS vs. MediaMTX 性能压测方法论与优化实录

流媒体服务器的性能评测很容易做出“失真”的数据：在 `localhost` 单机回环跑测试、把带 GOP 缓存的服务和不带缓存的服务直接比内存、或者用默认 8 线程的工作窃取运行时去跟单线程协程引擎比单核负载下的 CPU——任何一项口径不对齐，得出的结论都可能误导读者和自己。

本轮优化以 v0.18.0 为起点，最终对比数据来自优化后的 v0.18.1 构建。

在为 **XIU v0.18.1** 建立性能基线并与业界两款主流开源流媒体服务器——**SRS 6.0.196**（C++ / State Threads）和 **MediaMTX v1.23.0**（Go）——做横向对比时，我们的目标不是挑选好看的数字，而是建立一套**客观、可复现、口径严格对齐的压测体系**，用真实数据暴露 XIU 自身的短板，完成针对性优化，并沉淀为长期防回退的工程护栏。

本文完整复盘整个测试方法、流程、踩过的公平对齐“暗坑”、火焰图驱动的 4 项核心优化，以及对三款服务器的客观评价。

---

## 1. 两层基准测试架构

单一依赖云主机压测（成本高、日常迭代反馈慢）或单一依赖微基准（测不到 syscall、内核协议栈和分配器碎片）都不够完善。我们将性能体系拆为互补的两层：

```mermaid
flowchart LR
    subgraph P2["Phase 2：本机微基准（Criterion）"]
        direction TB
        C1["11 个 Workspace Crate / 22 组微基准"]
        C2["GopRingBuffer、FLV/TS/fMP4、RTP/RTSP/SRT/WebRTC/MoQ"]
        C3["日常改代码一键回归：cargo bench -- --baseline main"]
    end

    subgraph P1["Phase 1：双机云主机端到端压测"]
        direction TB
        L1["独立发压机 LoadGen（8 vCPU / 16 GiB）"]
        L2["同可用区 VPC 内网直连（无公网带宽瓶颈）"]
        L3["独立被测机 SUT（8 vCPU / 16 GiB）+ perf 火焰图"]
        L1 --> L2 --> L3
    end

    P2 -->|"日常本地零成本防热路径回退"| P1
    P1 -->|"暴露 syscall、调度与内存分配瓶颈"| P2
```

1. **Phase 2（本机 Criterion 微基准）**：覆盖 11 个核心 crate，几分钟内即可验证零拷贝热路径是否回退（例如 `GopRingBuffer` 512 路并发扇出实测 `~400 GiB/s`），甚至在上云前就提前预警了 `xsrt` AES-128-CTR 单核约 `121.7 MiB/s` 的软加密吞吐上限。
2. **Phase 1（双机云主机端到端压测）**：两台同可用区、同 VPC 的阿里云 `ecs.c8i.2xlarge`（8 vCPU Intel 独享核 / 16 GiB RAM / Ubuntu 22.04 LTS），一台专作 **SUT**，一台专作 **LoadGen**，彻底消除发压端与被测端的 CPU/软中断争抢。

---

## 2. 测试环境与采样规范

### 系统与内核参数对齐

在任何测试开始前，SUT 与 LoadGen 均应用完全一致的 Linux 内核调优：

- 文件描述符：`fs.file-max = 1048576`、`ulimit -n 262144`
- 协议栈队列与缓冲：`net.core.somaxconn = 65535`、`net.ipv4.tcp_max_syn_backlog = 65535`、`net.core.rmem_max = 16777216`、`net.core.wmem_max = 16777216`
- 临时端口与复用：`net.ipv4.ip_local_port_range = 1024 65535`、`net.ipv4.tcp_tw_reuse = 1`
- 日志级别：三款服务器统一设为 `warn`，避免高频日志格式化与落盘干扰稳态 CPU。

### 测试流档位与采集流程

测试片源提前离线编码为固定码率的 H.264 + AAC 文件（`test_l2.flv`、`test_l1.flv`），确保发压机零实时编码开销：

- **L2 标准直播档**：720p H.264 2 Mbps + AAC 128 kbps（30 fps，2 秒 GOP），压测 **100 / 300 / 500** 并发。
- **L1 低码率高并发档**：360p H.264 500 kbps + AAC 64 kbps（25 fps，2 秒 GOP），压测 **1,000 / 2,000** 并发。

单轮压测严格执行四步流程：
1. 独立拉起 SUT 进程并确认无残留连接与后台干扰进程。
2. LoadGen 爬坡建连至目标并发数并等待连接稳定。
3. 通过 `monitor_sut.py` 以 1 秒粒度连续采集 **35~40 秒稳态窗口**：`CPU%`（`top` 口径，`100%` = 1 个完整 vCPU 核）、峰值 `RSS`（MB）、打开句柄数 `FD`、网卡吞吐（Mbps）、TCP 重传与 UDP 收发丢包计数。
4. 在关键 500 并发场景（HTTP-FLV / RTMP / RTSP / SRT / WHEP / MoQ）同步挂载 `perf record -F 99 -g` 生成交互式 SVG 火焰图。

### 发压工具选择

- RTMP 拉流/推流、HTTP-FLV 拉流、SRT 拉流统一使用中立的开源工具 `srs-bench`（`sb_http_load`、`sb_rtmp_load`、`sb_rtmp_publish`、`sb_srt_load`）。
- WebRTC（WHIP/WHEP）、RTSP（TCP）、SRT 推流、MoQ 使用 XIU 仓库自带的独立 Rust 协议探针（`whip_whep_probe`、`rtsp_probe`、`srt_probe`、`moq_probe`）。实测过程中我们还为 `whip_whep_probe` 补齐了 HTTP `Transfer-Encoding: chunked` 解码，以确保 MediaMTX v1.23.0 的 `201 Created` WHEP 信令响应可被无差异解析。

---

## 3. 压测中踩到的四个“公平对齐”暗坑

把三款服务器放到同一套压测流水线后，很快暴露出四个极易导致结论失真的配置与测试纪律差异：

### 暗坑一：SRS 默认开启隐式 HLS 切片落盘

首轮多路 RTMP 推流测试中，SRS 的 CPU 和内存异常偏高。排查发现 SRS 默认配置启用了 `hls { enabled on; }`——每一路推流都在后台被持续切片为 `.ts` 文件并写盘，而 XIU（默认 `hls.mode = "on_demand"` 按需切片）与 MediaMTX 在无 HLS 观众时均不做切片。

**处理**：显式关闭 SRS 的 HLS 切片（`hls { enabled off; }`）后重测，SRS 500 路 L2 推流立刻回归真实的 `23.40% CPU / 698 MB RSS`。

### 暗坑二：三方 GOP 缓存策略完全不一致

在 500 路和 2,000 路 RTMP 推流下，内存差距一度极其悬殊：
- **MediaMTX** 500 路推流仅 `152.6 MB`，原因是其 RTMP 服务端默认**不做 GOP 缓存**（代价是拉流首屏需等待下一个关键帧，TTFF 高达 ~2.3s）。
- **SRS**（`gop_cache on`）每路缓存 **1 个 GOP**（500 路 `698.1 MB`）。
- **优化前的 XIU** `GopRingBuffer` 在写满 `ring_capacity = 2048` 槽位前不会释放旧帧，导致无订阅者的空闲流竟缓存了 20~30 秒视频，500 路推流 RSS 飙到 **4,667 MB**！

**处理**：
1. 在 XIU 的 `GopRingBuffer` 中实现关键帧驱动的过期 GOP 及时驱逐（无订阅者时仅保留最新 1 个 GOP，与 SRS `gop_cache on` 对齐），并增加 `gop_cache = false`（0-GOP 模式）。
2. 多路推流同时评测两套口径：**1-GOP 秒开模式** 与 **三方严格 0-GOP + 0-HLS 对齐模式**。

### 暗坑三：单线程协程库 vs. 多线程工作窃取调度器

SRS 底层是单线程协程库（`st-threads`），所有连接在 1 个 OS 线程内协作调度；而 Tokio 默认按机器核数启动 8 个工作窃取线程。

当总负载远低于 1 个核（`< 100% CPU`）时，8 线程 Tokio 需要付出跨核 `futex` 唤醒、任务迁移以及 `Arc` 引用计数与 `Notify` 队列的 L1/L2 缓存行抖动代价。仅将 XIU 切到 Tokio `current_thread` 单线程模式，在所有单核负载场景下 CPU 就直接下降 **36%~55%**；而在 500 路 WHEP 这类单核吃不下的加密密集型场景，8 线程又能立刻展现多核扩展优势。

这一发现直接促使我们将 `[runtime] mode = "multi" | "current"` 做成了正式配置项。

### 暗坑四：进程复用与断连后不归还内存（为何必须每测试点重启）

早期一轮连续复用同一个进程跑多个场景时，SRS 在 2,000 路 HTTP-FLV 扇出时 RSS 高达 `434 MB`、100 路 SRT 推流高达 `525 MB`，XIU 的 `MoQ-WT (H3)` 也显示 `675 MB`。为了彻底查清 SRS 内存偏高的原因，我们专门跑了 5 组对照实验，在稳态和断连后分别抓取 `/proc/<pid>/smaps_rollup`、`pmap -x` 匿名页分桶以及 SRS HTTP API 活跃流统计：

- **发现一（扇出虚高源于进程复用残留）**：2,000 路 HTTP-FLV 拉流全部断开并静置 10 秒后（API 已显示 `streams_total=0, clients_total=0`），SRS 的 RSS 仍停留在 `121.0 MB` 几乎不向 OS 归还。前序高水位测试的堆/协程栈残留会直接污染后续场景的 RSS。改为**每个测试点前重启进程/容器**后，SRS 2,000 路 HTTP-FLV 真实 RSS 回落至 **`113.4 MB`**，XIU 的 `MoQ-WT 300` 也回落至 **`77.6 MB`**（与裸 QUIC `MoQ` 的 `76.7 MB` 基本持平）。
- **发现二（多路推流 ~1 MB/路是 SRS 固有开销）**：干净重启后跑 500 路 L2 RTMP 推流（0-GOP、0-HLS），SRS RSS 为 **`520.4 MB`**；即使关闭所有附加模块（`http_remux off` / `rtc off` / `srt off` / `hls off` / `gop_cache off` / `mr off`）跑极简纯 RTMP，RSS 依然高达 **`519.6 MB`**（仅差 `0.8 MB`），断连 15 秒后仍驻留 `522.4 MB`。`pmap -x` 证实 `507 MB` 全为私有匿名脏页（`SrsLiveSource` + `SrsOriginHub` + `SrsFastStream` 读缓冲 + State-Threads 协程栈池）。

**处理**：我们在同一对云主机上，按 **0-HLS + 0-GOP + 每测试点重启进程** 的严格口径，同批次重跑了 **XIU、SRS 6.0.196 与 MediaMTX v1.23.0** 全部测试点。

---

## 4. 火焰图与内存剖析驱动的 4 项核心优化

结合初版全量数据与 6 份 `perf` 火焰图，我们定位并落地了 4 项改动集中、收益显著的核心优化：

### 优化 1：TCP 出站稳态合并写（`next_batch_coalesced`）

**火焰图现象**：500 路 HTTP-FLV / RTMP / RTSP 扇出时，源流每秒约 75 个音视频帧都会触发一次 `Notify::notify_waiters()` 惊群唤醒，500 个 reader 逐帧被唤醒并执行高频小包 `writev` 系统调用。

**实现**：在 `library/core/src/ring.rs` 新增 `RingReader::next_batch_coalesced(max_batch, window, min_bytes)`（默认窗口 `100 ms`、阈值 `32 KiB`，可通过 `[runtime] merged_write_ms` 配置）：
- **首包 / 首个 GOP 立即发送，零首屏延迟（TTFF）惩罚**；
- `TracksUpdated` 与 `Closed` 事件立即返回；
- 稳态期间若单批不足 `32 KiB`，短暂休眠攒够 ~7~8 帧后一次 `writev` 批量写出。

**实测收益（L2 720p 2 Mbps，500 并发）**：
- **HTTP-FLV**：8 线程 `27.93% → 12.17%`（**-56.4%**）；单线程 `17.95% → 6.02%`（**-66.5%**）
- **RTMP**：8 线程 `32.03% → 13.37%`（**-58.3%**）；单线程 `17.01% → 6.75%`（**-60.3%**）
- **RTSP (TCP)**：8 线程 `37.99% → 15.22%`（**-59.9%**）；单线程 `18.01% → 7.35%`（**-59.2%**）

### 优化 2：GOP Ring 过期帧及时驱逐 + 可选 0-GOP 模式

**问题**：空闲推流在 Ring 未回绕前长期持有历史帧 `SharedFrame`，放大多路推流内存。

**实现**：在 `GopRingBuffer::push` 收到关键帧时维护 `evicted_seq` 主动清空过期槽位：无读者且 `gop_cache = true` 时保留最近 3 个 GOP（既控住空闲内存，又让按需 HLS 能立刻切出首片）；有读者时跟踪最近 8 个 GOP；`gop_cache = false` 时直接丢弃并在最后一位读者离开后立即清空历史帧（0-GOP 模式）。

**实测收益（RTMP 多路推流，单线程）**：
- **L2 × 500 路**：`4,667 MB → 793.8 MB`（1-GOP，**-83.0%**）/ **`63.3 MB`**（0-GOP，**-98.6%**）
- **L1 × 2,000 路**：`7,105 MB → 1,025.0 MB`（1-GOP，**-85.6%**）/ **`212.3 MB`**（0-GOP，**-97.0%**）

### 优化 3：SRT 读写方向懒初始化与发送环裁剪

**问题**：500 路 SRT 拉流消耗 `596 MB` RSS，原因是每条连接无论推拉都同时预分配了 `LiveReceiver` 和 4,096 槽位的 `LiveSender` 重传环。

**实现**：在 `protocol/srt/src/conn.rs` 中将收发器改为 `Option<LiveReceiver>` / `Option<LiveSender>` 按需懒初始化（含收到首个 `DropReq` 路径），并将低延迟配置（`send_latency_ms <= 250`）下的发送环初始容量设为 `1,024` 槽位，遇到大 GOP 突发时按需倍增至完整协商窗口 `max_flow_window`（避免提前淘汰未过期包）。

**实测收益（L2 720p 2 Mbps，500 并发，1.16 Gbps）**：
- **SRT 500 路 RSS**：`596.4 MB → 129.5 MB`（**-78.3%**），内存仅为 SRS（`440 MB`）的 **29%**、低于 MediaMTX（`188 MB`）；单线程 CPU `41.07%`，远低于 SRS（`98.66%`）与 MediaMTX（`235.38%`）。

### 优化 4：WHEP 精简 Interceptor 链与 MoQ QUIC 流控窗口收敛

**问题**：只发不收的 WHEP 会话注册了完整的默认 WebRTC interceptor 链（包含大尺寸 NACK 历史缓存与接收侧跟踪器），导致 100 路 WHEP 占用 `481 MB`、500 路占用 `802 MB`；MoQ QUIC 默认流控窗口也偏大。

**实现**：
- `protocol/webrtc/src/lib.rs` 中 WHEP 改用精简链（`NackResponderBuilder::new().with_size(256)` + `SenderReportBuilder`），WHEP 保持紧凑的 `128` 槽位 UDP mux 通道，同时为 WHIP 推流单独配置 `512` 槽位通道，使 200 路 WHIP 推流零丢包跑满 **243.6 Mbps**。
- `protocol/moq/src/tls.rs` 收敛 QUIC 流控窗口（`send_window = 512 KiB`、`receive_window = 1 MiB`、`stream_receive_window = 256 KiB`、`max_idle_timeout = 15s`）。

**实测收益（每测试点干净重启）**：
- **WHEP 100 路 RSS**：`481.3 MB → 76.5 MB`（**-84.1%**）
- **WHEP 500 路 RSS**：`802.5 MB → 295.7 MB`（**-63.2%**）；**WHIP 200 路推流**：跑满 **243.6 Mbps**，RSS 仅 `76.8 MB`。
- **MoQ Raw QUIC 300 路 RSS**：`76.7 MB`；**MoQ-WT (H3) 300 路 RSS**：`77.6 MB`（干净重启消除进程残留后与裸 QUIC 基本一致）。

### 交互式 CPU 火焰图（500 并发 · L2 720p 2 Mbps）

以下是在 8 核 SUT 稳态 500 并发扇出期间通过 `perf record -F 99 -g` 采集的交互式 SVG 火焰图。你可以直接点击任意调用栈放大查看热点，在图内按 `Ctrl+F` 搜索函数符号，或点击链接在新标签页全屏打开。

#### HTTP-FLV（500 并发）— [全屏打开 SVG](/img/flamegraphs/httpflv_c500.svg)
<iframe src="/img/flamegraphs/viewer.html#file=httpflv_c500.svg" width="100%" height="500" style={{border: '1px solid var(--ifm-color-emphasis-300)', borderRadius: '8px', background: '#eee'}} title="HTTP-FLV 500 并发火焰图" />

#### SRT（500 并发）— [全屏打开 SVG](/img/flamegraphs/srt_c500.svg)
<iframe src="/img/flamegraphs/viewer.html#file=srt_c500.svg" width="100%" height="500" style={{border: '1px solid var(--ifm-color-emphasis-300)', borderRadius: '8px', background: '#eee'}} title="SRT 500 并发火焰图" />

#### WebRTC WHEP（500 并发）— [全屏打开 SVG](/img/flamegraphs/whep_c500.svg)
<iframe src="/img/flamegraphs/viewer.html#file=whep_c500.svg" width="100%" height="500" style={{border: '1px solid var(--ifm-color-emphasis-300)', borderRadius: '8px', background: '#eee'}} title="WebRTC WHEP 500 并发火焰图" />

<details>
<summary>展开查看更多 500 并发火焰图（RTMP / RTSP / HLS）</summary>

- **RTMP（500 并发）** — [全屏打开 SVG](/img/flamegraphs/rtmp_c500.svg)
  <iframe src="/img/flamegraphs/viewer.html#file=rtmp_c500.svg" width="100%" height="480" style={{border: '1px solid var(--ifm-color-emphasis-300)', borderRadius: '8px', background: '#eee'}} title="RTMP 500 并发火焰图" />
- **RTSP TCP（500 并发）** — [全屏打开 SVG](/img/flamegraphs/rtsp_c500.svg)
  <iframe src="/img/flamegraphs/viewer.html#file=rtsp_c500.svg" width="100%" height="480" style={{border: '1px solid var(--ifm-color-emphasis-300)', borderRadius: '8px', background: '#eee'}} title="RTSP 500 并发火焰图" />
- **HLS（500 并发）** — [全屏打开 SVG](/img/flamegraphs/hls_c500.svg)
  <iframe src="/img/flamegraphs/viewer.html#file=hls_c500.svg" width="100%" height="360" style={{border: '1px solid var(--ifm-color-emphasis-300)', borderRadius: '8px', background: '#eee'}} title="HLS 500 并发火焰图" />

</details>

---

## 5. 三款服务器的客观对比总结

完整全档位数据表请查看 [性能基准测试文档](../docs/benchmarks.md)。客观来看，三款服务器各有鲜明的架构取舍与优势区间：

### XIU 的优势与适用场景
- **全场景极低内存占用**：得益于零拷贝 `GopRingBuffer` 与紧凑的 Rust 状态机，2,000 路 HTTP-FLV 扇出内存比 SRS 省 **3.1 倍**（`36.4 MB` vs `113.4 MB`），2,000 路 0-GOP RTMP 推流内存比 SRS 省 **9.1 倍**（`213.0 MB` vs `1,941.3 MB`），500 路 WHEP 内存比 MediaMTX 省 **7.4 倍**（`295.7 MB` vs `2,185.3 MB`）。
- **RTSP / SRT 与全协议推流 CPU 全面领先**：单线程模式下在 RTSP（500 路 `5.79%` vs MediaMTX `104.74%`）、SRT（500 路 `33.71%` vs SRS `86.31%` / MediaMTX `189.82%`）以及全部 5 个协议的多路推流中均拿下最低 CPU——2,000 路 RTMP 推流仅 `26.66%`（SRS `59.63%`、MediaMTX `128.39%`），200 路 WHIP 仅 `16.62%`（SRS `18.33%`、MediaMTX `58.68%`），100 路 SRT 仅 `11.64%`（SRS `16.42%`、MediaMTX `56.94%`）。
- **单进程多核弹性**：切换到 `mode = "multi"` 可在单进程内跨 8 核扩展加密密集型负载（WebRTC DTLS/SRTP、MoQ QUIC TLS、SRT AES）。

### SRS `6.0.196` 的优势与局限
- **纯 RTMP / HTTP-FLV 高并发扇出 CPU 极强**：成熟打磨的 C++ `st-threads` 单线程循环加上默认 `350 ms` 合并写窗口（XIU 默认 `100 ms`），在 500 路（RTMP `3.59%` vs `4.96%`；HTTP-FLV `4.56%` vs `4.65%`）、2,000 路（RTMP `9.40%` vs `13.81%`；HTTP-FLV `12.08%` vs `13.36%`）扇出以及 500 路 WHEP（`35.27%` vs `41.06%`）上 CPU 略胜一筹。
- **局限**：多路推流单流内存开销高（500 路 RTMP `510 MB`、2,000 路 `1,941 MB`、200 路 WHIP `456 MB`，且断连后几乎不向 OS 归还内存），SRT 扇出 CPU 与内存偏高（500 路 `86.3% / 428 MB`），不支持 RTSP 与 MoQ。

### MediaMTX `v1.23.0` 的优势与局限
- **开箱即用与生态覆盖广**：单 Go 二进制、YAML 配置直观，RTMP 多路推流内存低于 SRS（500 路 `200 MB`，2,000 路 `495 MB`）。
- **局限**：Go 的 goroutine 栈/GC 开销加上缺少稳态 TCP 合并写，在高并发拉流与推流下 CPU 显著偏高（RTMP 2,000 路拉流 `151.0%`、2,000 路推流 `128.4%`、RTSP 500 路 `104.7%`、SRT 500 路 `189.8%`），500 路 WHEP 内存达到 `2,185 MB`。

---

## 6. 本轮未覆盖项与后续计划

为保持报告客观透明，以下几项本轮尚未完成云端实测，将在后续版本补齐：

1. **MediaMTX MoQ 互通对比**：MediaMTX v1.23.0 的 MoQ 控制帧线协议与 XIU 实现的 `moqt-22`（`0x2F00 SETUP`）存在草案差异，暂未纳入横向对比。
2. **端到端首屏耗时（TTFF）与 Glass-to-Glass 延迟分位**：本轮聚焦稳态 CPU / RSS / FD 与总吞吐，后续将补齐 7 协议的 p50 / p95 / p99 延迟分布。
3. **SRT AES-128 / AES-256 加密上机压测**：Phase 2 微基准已提示 `xsrt` 单核 AES-128-CTR 吞吐约 `121.7 MiB/s`（~973 Mbps），后续将验证百路加密 SRT 表现并评估 AES-NI / ARMv8 Crypto 硬件加速。
4. **跨协议音频转码（`Opus ↔ AAC`）与长稳 Churn 压测**：高频建连/断连长稳回收及 50 路并发转码将在下一轮云端回归中补测。

---

## 7. 沉淀为长期工程护栏

本次压测的所有成果都已固化回代码仓库：
- `config.toml` 与 CLI `--runtime` 正式支持 `[runtime]` 配置（`mode`、`worker_threads`、`merged_write_ms`、`gop_cache`）；
- 11 个 crate 内置 Criterion 微基准套件（`cargo bench`），日常提交代码无需再买云主机，在本地即可秒级验证核心热路径是否存在性能回退。
