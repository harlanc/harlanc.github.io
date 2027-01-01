---
sidebar_position: 1
---

# 命令行 (CLI)

XIU 支持通过 **v2 TOML 配置文件**（`-c`）或 **命令行端口参数** 两种方式启动服务。

## 命令行参数

```text
A lightweight, zero-copy live media server in pure Rust.

Usage: xiu [OPTIONS]

Options:
  -c, --config <path>   Specify the xiu v2 TOML configuration file path.
  -r, --rtmp <port>     Specify the RTMP listening port (e.g. 1935).
  -t, --rtsp <port>     Specify the RTSP listening port (e.g. 554).
  -w, --webrtc <port>   Specify the WebRTC (WHIP/WHEP) listening port (e.g. 8900).
  -u, --srt <port>      Specify the SRT UDP listening port (e.g. 9000).
  -m, --moq <port>      Specify the Media over QUIC (moqt-22 + WebTransport) port (e.g. 4443).
  -f, --httpflv <port>  Specify the HTTP-FLV listening port (e.g. 8080).
  -s, --hls <port>      Specify the HLS listening port (e.g. 8081).
  -a, --api <port>      Specify the loopback management HTTP API port (e.g. 8000).
  -l, --log <level>     Specify the log level. [possible values: trace, debug, info, warn, error]
      --runtime <mode>  Specify the Tokio runtime mode. [possible values: multi, current, single]
  -h, --help            Print help
  -V, --version         Print version
```

## 通过配置文件启动

生产环境（需要配置鉴权、TLS、LL-HLS、SRT 加密、Webhooks、S3 上传、RTMP 集群转推/回源等）推荐使用 v2 `.toml` 配置文件：

```shell
xiu -c /path/to/config.toml

# 临时以单线程 Tokio 模式启动（无需修改 config.toml）
xiu -c /path/to/config.toml --runtime current
```

:::caution 参数互斥说明
`-c, --config` 不能与单个端口参数（`-r`、`-t`、`-w`、`-u`、`-m`、`-f`、`-s`、`-a`）或 `-l` 同时使用。使用 `-c` 时所有协议配置均从 TOML 文件读取；但 **`--runtime` 可以与 `-c` 组合使用**，用于覆盖 `[runtime].mode`。
:::

## 运行时模式与环境变量覆盖

XIU 支持通过命令行或环境变量覆盖 Tokio 调度器与核心性能开关（优先级：**`环境变量 > CLI > config.toml > 默认值`**）：

| 配置项 | CLI 参数 | 环境变量 | 可选值 / 默认值 |
| :--- | :--- | :--- | :--- |
| Tokio 调度模式 | `--runtime <mode>` | `XIU_RUNTIME` | `multi` *（默认）* \| `current`（别名 `single`） |
| 多线程工作线程数 | — | `XIU_WORKER_THREADS` | 正整数（默认等于宿主机 vCPU 核数） |
| TCP 合并写窗口（ms） | — | `XIU_MERGED_WRITE_MS` | `100` *（默认；`0` 表示关闭）* |
| 空闲 GOP 缓存开关 | — | `XIU_GOP_CACHE` | `true` / `1` *（默认）* \| `false` / `0` |

`current` 与 `multi` 的选型建议请参考 [`[runtime]` 配置说明](./config-file.md#runtime) 与 [性能基准测试](../benchmarks.md#5-生产环境运行时调优runtime)。

## 通过命令行端口启动

本地快速开发与测试时，直接指定需要的协议端口即可：

```shell
# 开启全部协议与本地回环管理 API
xiu -r 1935 -t 5544 -w 8900 -u 9000 -m 4443 -f 8080 -s 8081 -a 8000 -l info
```

:::info 推流协议与自动转换说明
- 不使用 `--config` 时，必须至少开启一个**推流（输入）协议**（`--rtmp`、`--rtsp`、`--webrtc`、`--srt` 或 `--moq`）。
- 所有开启的协议都会自动接入统一的 `xiu-core` 零拷贝中心。例如运行 `xiu -r 1935 -u 9000 -s 8081`，即可通过 RTMP 或 SRT 推流，同时通过 RTMP、SRT、HLS 播放。
- 通过命令行启动 `--api <port>` 时，管理 API 默认仅监听 `127.0.0.1:<port>`。如需修改监听地址或配置 Bearer `token`，请使用配置文件。
:::
