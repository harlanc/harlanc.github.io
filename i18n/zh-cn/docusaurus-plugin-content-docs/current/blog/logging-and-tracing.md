---
sidebar_position: 1
title: XIU 非阻塞结构化日志与跨协程全链路追踪设计
description: 深入解析 XIU 如何基于 tracing 构建零阻塞后台落盘、零堆分配全链路 trace_id 透传以及在线单流无断流热调试的日志系统。
---

# XIU 非阻塞结构化日志与跨协程全链路追踪设计

在高并发流媒体服务器中，日志系统看似基础，实则暗藏性能与排障双重挑战：单台节点往往同时承载成千上万路 RTMP、RTSP、WebRTC、SRT、MoQ、HTTP-FLV 与 HLS 连接——一旦在 Tokio 工作线程中执行同步写盘，磁盘抖动会直接传导为音视频帧卡顿；而异步协程经 `tokio::spawn` / `JoinSet::spawn` 派生后若丢失上下文，排查某一路异常流的完整生命周期将变得极为困难。

在 **XIU v0.18.0** 中，我们基于 Rust `tracing` 生态彻底重构了日志与追踪子系统。本文将详细介绍其架构设计、配置方式、全协议追踪契约以及生产环境在线排障实践。

---

## 1. 架构概览

XIU 的日志系统围绕四项核心原则设计：

1. **门面（Facade）与订阅器（Subscriber）彻底解耦**：所有 `protocol/*` 与 `library/*` crate **仅依赖轻量级 `tracing` 门面**（严禁引入 `tracing-subscriber` 或 `tracing-appender`），确保各协议库作为独立 SDK 使用时绝不劫持宿主程序的全局日志订阅器；全局 Subscriber 初始化、文件轮转与后台写盘守卫完全收敛在 `application/xiu/src/logger.rs`。
2. **零阻塞后台批量落盘**：文件输出基于 `tracing_appender::non_blocking` 与 `rolling::Builder`。Tokio 工作线程仅在内存中完成格式化并推入无阻塞通道，由专用后台 I/O 线程批量刷盘；进程优雅退出（`SIGINT` / `SIGTERM`）时，通过 `#[must_use]` 的 `LoggerGuard` 持守至 `service.shutdown().await` 结束，确保退出前缓冲日志完整落盘。
3. **零堆分配 `TraceId` 与统一两层 Span 契约**：所有客户端会话与流级共享后台任务均遵循统一字段规范，贯穿全部 7 大协议与异步 Webhook。
4. **运行时零断流热调级（`HotFilter`）**：通过管理接口 `GET/PUT /api/log` 动态修改过滤规则，支持对**已在推拉中的单路流**回溯开启 `debug`/`trace`，无需重启服务或踢断推流。

```mermaid
flowchart TD
    App["application/xiu<br/>logger.rs: HotFilter (热重载) + 控制台 / 非阻塞轮转文件<br/>api.rs: GET/PUT /api/log + HTTP X-Trace-Id 中间件"]

    subgraph Protocols["协议层 (仅依赖 tracing 门面 + commonlib::trace)"]
        RTMP["RTMP / Enhanced RTMP"]
        FLV["HTTP-FLV"]
        HLS["HLS / CMAF / LL-HLS"]
        RTSP["RTSP (TCP & UDP)"]
        WebRTC["WebRTC (WHIP / WHEP)"]
        SRT["SRT"]
        MoQ["MoQ (QUIC & WebTransport)"]
    end

    subgraph Core["核心与公共库层"]
        Hub["xiu-core (Hub)<br/>Webhook Span 透传 + 音频转码桥 stream_job"]
        Common["commonlib::trace<br/>栈上零分配 TraceId 与防注入提取器"]
    end

    App --> Protocols & Core
    Protocols --> Hub & Common
    Hub --> Common
```

同时，借助 `tracing-log` 桥接层，第三方依赖（如底层 Sans-IO WebRTC 协议栈）输出的 `log::*` 日志也会自动纳入统一管线，并继承当前会话的 `trace_id`。

---

## 2. 配置方式

### 过滤规则优先级

XIU 启动时按以下优先级解析初始日志过滤指令：

1. `RUST_LOG` 环境变量（最高优先级）
2. `config.toml` 中的 `[log].filter`
3. `config.toml` 中的 `[log].level` 或命令行 `--log <level>`（默认 `"info"`）

### 命令行快速启动

```shell
xiu --rtmp 1935 --httpflv 8080 --api 8000 --log debug
```

也可以直接通过 `RUST_LOG` 指定细粒度模块级别：

```shell
RUST_LOG="info,rtmp=debug,xwebrtc=debug" xiu -c config.toml
```

### TOML 完整配置

```toml title="config.toml"
[log]
level = "info"                     # trace | debug | info | warn | error
# filter = "info,rtmp=debug"       # 可选：细粒度 EnvFilter 指令（环境变量 RUST_LOG 优先级更高）
format = "text"                    # "text"（默认）| "json"（结构化 JSON，自动展平当前 Span）
console = true                     # 是否输出到 stdout（开启文件日志时可同时保留）

[log.file]
enabled = false                    # 开启非阻塞轮转文件输出
rotate = "day"                     # "day" | "hour" | "minute" | "never"
path = "./logs"                    # 日志目录（不存在时自动创建）
max_files = 7                      # 自动保留最近 N 个轮转文件（设为 0 表示不自动清理）
prefix = "xiu"                     # 文件名格式：<prefix>.YYYY-MM-DD.log
```

核心细节：
- **双通道并行输出**：默认 `console = true`，开启 `[log.file]` 后终端仍可继续实时观察日志；若在后台服务中不需要终端输出，可显式设为 `console = false`。
- **ANSI 颜色控制**：控制台根据 `stdout` 是否为交互式终端（`IsTerminal`）自动启停彩色输出；文件输出强制关闭 ANSI（`with_ansi(false)`），彻底避免日志文件夹杂控制字符。
- **本地带时区时间戳**：采用 `ChronoLocal` 输出毫秒级 RFC3339 时间戳（`YYYY-MM-DDTHH:MM:SS.mmm±HH:MM`），在 Tokio 多线程环境下稳定可靠，不会出现 `<unknown time>` 回退问题。

更多配置项说明请参阅 [配置文件文档](../docs/configurations/config-file.md#log)。

---

## 3. 输出格式：Text 与 JSON

### Text 格式（`format = "text"`）

紧凑直观，适合本地开发与终端排障：

```text
2026-12-25T20:30:12.418+08:00  INFO session{trace_id=a3f91c0200000042 proto="rtmp" peer=127.0.0.1:54321 stream="live/demo" gen=1}: rtmp::session::server_session: stream published
2026-12-25T20:30:12.421+08:00  INFO session{trace_id=a3f91c0200000042 proto="rtmp" peer=127.0.0.1:54321 stream="live/demo" gen=1}: xiu_core::hub: webhook delivered event="on_publish"
```

### JSON 格式（`format = "json"`）

面向生产日志采集系统（Loki、ELK、Vector、Datadog）。XIU 开启了 `flatten_event(true)` 与 `with_current_span(true)`（同时关闭冗余的 `span_list`），将活跃 Span 字段直接输出在 `span` 对象下，开箱即可建索引检索：

```json
{
  "timestamp": "2026-12-25T20:30:12.418+08:00",
  "level": "INFO",
  "message": "stream published",
  "target": "rtmp::session::server_session",
  "span": {
    "name": "session",
    "trace_id": "a3f91c0200000042",
    "proto": "rtmp",
    "peer": "127.0.0.1:54321",
    "stream": "live/demo",
    "gen": 1
  }
}
```

---

## 4. 全链路追踪与跨协程 `trace_id`

### 栈上零堆分配 `TraceId`

面对海量短连接请求（如 LL-HLS `.m4s` 分片拉取或健康检查），频繁为请求 ID 分配堆内存会带来额外开销。`commonlib::trace` 将内部与外部追踪 ID 均设计为栈上定长 `Copy` 类型，**全程零堆分配**：

- **`TraceId`**：定长 16 字节小写十六进制数组（`[u8; 16]`），通过进程启动随机种子 + 无锁 `AtomicU64` + SplitMix64 混淆生成。
- **`SpanTraceId`**：定长 64 字节栈缓冲区，同时兼容内部 16 位 hex ID 与上游网关透传的外部 ID。

### 上游 `X-Trace-Id` 透传与防日志注入校验

所有 HTTP 入口（管理 API、HTTP-FLV、HLS、WebRTC WHIP/WHEP）均会自动提取请求头中的 `X-Trace-Id`（若缺失则回退读取 `X-Request-Id`），并在 HTTP 响应头中回写 `X-Trace-Id`，方便业务网关与客户端串联日志。

为防止恶意外界输入造成 CRLF 日志伪造或超长内存攻击，`SpanTraceId::from_header_or_next` 实施严格白名单校验：
- 去除首尾 HTTP OWS（空格 / Tab）后，长度必须在 `1..=64` 字节之间；
- 所有字符必须属于 `[0-9a-zA-Z._-]`；
- 任何非法输入（换行符、ANSI 转义符、空格、引号、非 ASCII 字符或超长字符串）都会被静默丢弃，并自动回退生成内部 16 位十六进制 `TraceId`。

### 两层标准 Span 契约：`session` 与 `stream_job`

全仓严禁在媒体帧/数据包收发循环内创建 Span，并将所有异步业务入口统一收敛为两层标准 Span：

1. **`session`（单客户端会话 / 请求级）**：
   - 在连接建立（`accept`）或 HTTP 请求进入时立即创建，包含 `trace_id`、`proto`、`peer` 等字段；
   - `stream` 与 `gen`（流代际号）初始为 `field::Empty`，待协议握手与鉴权解析出流名后，通过 `Span::current().record(...)` 动态回填；
   - 会话派生的所有子协程（`tokio::spawn` / `JoinSet::spawn`）一律使用 `.instrument(Span::current())` 透传，严禁在 `async` 函数中跨 `.await` 使用 `span.enter()`。
2. **`stream_job`（流级共享后台任务）**：
   - 跨多名观众共享的后台任务——如按需启动的 HLS 切片器（`hls_mux`）、Opus/AAC 音频转码桥（`audio_bridge`）、静态/动态 RTMP/RTSP 中继——**绝不**直接继承首名观众的 `trace_id`；
   - 而是创建独立的 `stream_job` Span（`trace_id`、`job`、`stream`、`gen`），避免整路流的共享任务日志被单个观众会话污染。

| 模块 / 协议 | Span 类型 | 标准字段 | 跨协程透传亮点 |
| :--- | :--- | :--- | :--- |
| **RTMP** | `session` / `stream_job` | `trace_id`, `proto="rtmp"`, `peer`, `stream`, `gen` | `publish`/`play` 后动态回填 `stream` 与 `gen`；`PullClient`/`PushClient` 使用独立 `stream_job`。 |
| **HTTP-FLV** | `session` | `trace_id`, `proto="httpflv"`, `peer`, `stream`, `gen` | 自动提取 `X-Trace-Id`，订阅 Hub 成功后回填 `stream` 与 `gen`。 |
| **HLS / LL-HLS** | `session` / `stream_job` | HTTP：`trace_id`, `proto="hls"`, `method`, `uri`<br/>切片：`trace_id`, `job="hls_mux"`, `stream`, `gen` | Axum 中间件提取并回写 `X-Trace-Id`；后台切片与 S3 上传子任务挂载独立 `stream_job`。 |
| **RTSP** | `session` / `stream_job` | `trace_id`, `proto="rtsp"`, `peer`, `stream`, `gen` | UDP 模式下自动透传至 `spawn_udp_reader` / `spawn_udp_drain` 子协程；拉流中继使用 `stream_job`。 |
| **WebRTC (WHIP/WHEP)** | `session` | `trace_id`, `proto="whip"\|"whep"`, `peer`, `stream`, `gen` | 将 `TraceId` 存入 `SessionHandle`，使建连 `POST`、后台 Sans-IO 媒体协程、Trickle ICE `PATCH` 与拆链 `DELETE` 共享同一 `trace_id`。 |
| **SRT** | `session` | `trace_id`, `proto="srt"`, `peer`, `sockid`, `stream`, `gen` | 握手准入即建 Span，并透传至 SRT 内部定时与收发子协程。 |
| **MoQ** | `session` | `trace_id`, `proto="moq"`, `peer`, `mode`, `stream`, `gen` | 完整透传至 QUIC/WebTransport 会话下所有 `JoinSet` 子任务（`ingest`、`egress`、`end_watchers`）。 |
| **Hub (`xiu-core`)** | `stream_job` / 透传 | `job="audio_bridge"`, `stream`, `gen` | 异步 Webhook 队列携带触发方 `tracing::Span`，确保回调发送与失败告警保留触发会话的 `trace_id`。 |
| **管理 API** | `session` | `trace_id`, `proto="api"`, `method`, `path` | 提取并回写 `X-Trace-Id`；踢流、中继操作及 `/api/log` 变更均带审计 `trace_id`。 |

---

## 5. 运行时热调级与单流无断流排查

在线上高流量节点直接将全局日志切到 `debug` 或 `trace`，极易引发日志风暴。XIU 在管理 HTTP API 中内置了自定义可重载过滤层 `HotFilter`（接口鉴权配置见 [HTTP API 文档](../docs/httpapi/http-api.md#runtime-log-filter)）。

### 查看当前过滤规则

```shell
curl http://127.0.0.1:8000/api/log
```

```json
{ "filter": "info" }
```

### 在线修改过滤规则

```shell
curl -X PUT http://127.0.0.1:8000/api/log \
  -H "Content-Type: application/json" \
  -d '{ "filter": "info,rtmp=debug,xwebrtc=debug" }'
```

若传入的过滤指令语法非法，接口会返回 `400 Bad Request`，且不会影响当前正在生效的过滤配置。

### 对已在线的单路流精准开启调试（零断流）

标准 `EnvFilter` 的 Span 字段过滤仅在 Span 创建瞬间求值，对已经建立的长连接推拉流无法事后生效。

XIU 的 `HotFilter` 通过在 `Registry` Span 扩展中缓存已记录的 Span 字段，并在热更新后对活跃 Span 执行回溯匹配，实现了真正的**零重启、零断流单流热调试**：

```shell
# 仅针对正在推拉中的 "live/test" 开启 debug 日志，不影响其他任何流
curl -X PUT http://127.0.0.1:8000/api/log \
  -H "Content-Type: application/json" \
  -d '{ "filter": "info,[{stream=\"live/test\"}]=debug" }'

# 仅针对特定会话 trace_id 开启 trace 级别日志
curl -X PUT http://127.0.0.1:8000/api/log \
  -H "Content-Type: application/json" \
  -d '{ "filter": "info,[{trace_id=\"a3f91c0200000042\"}]=trace" }'

# 排查完成后一键恢复默认级别
curl -X PUT http://127.0.0.1:8000/api/log \
  -H "Content-Type: application/json" \
  -d '{ "filter": "info" }'
```

---

## 6. 生产部署最佳实践

### 推荐生产配置模板

在对接集中式日志采集（Loki / ELK / Vector）的生产环境中，建议开启 JSON 格式并配置轮转与历史文件保留上限：

```toml
[log]
level = "info"
format = "json"
console = false      # 若容器运行时直接采集 stdout，可保持为 true

[log.file]
enabled = true
rotate = "day"       # 超高流量节点可改为 "hour"
path = "/var/log/xiu"
max_files = 7
prefix = "xiu"
```

### 结合 `jq` 快速串联排障

由于每条 JSON 日志都带有 `span.trace_id` 与 `span.stream`，只需一行命令即可完整还原一路流从推流、鉴权、Webhook 回调到播放断开的全过程：

```shell
# 实时追踪指定流的所有事件
tail -f /var/log/xiu/xiu.$(date +%F).log | jq 'select(.span.stream == "live/demo")'

# 按单个会话 trace_id 串联协议层与异步 Webhook 日志
jq 'select(.span.trace_id == "a3f91c0200000042")' /var/log/xiu/xiu.$(date +%F).log
```

配合 `PUT /api/log` 单流热调级与 Prometheus `/metrics` 指标监控，运维人员可以在秒级内完成从指标告警到精准协议日志定位的闭环，全程不中断任何在线直播业务。
