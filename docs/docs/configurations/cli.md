---
sidebar_position: 1
---

# CLI

XIU can be configured either via a **v2 TOML configuration file** (`-c`) or directly via **command-line port flags**.

## Help Output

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

## Starting with a Configuration File

For production deployments (auth, TLS, LL-HLS, SRT encryption, webhooks, S3 upload, RTMP cluster relay, etc.), use a v2 `.toml` configuration file:

```shell
xiu -c /path/to/config.toml

# Override only the Tokio runtime mode without editing config.toml
xiu -c /path/to/config.toml --runtime current
```

:::caution Mutual Exclusion
`-c, --config` cannot be combined with individual port flags (`-r`, `-t`, `-w`, `-u`, `-m`, `-f`, `-s`, `-a`) or `-l`. All protocol settings must live in the TOML file when `-c` is used. `--runtime` **can** be combined with `-c` to override `[runtime].mode`.
:::

## Runtime Mode & Environment Overrides

XIU supports selecting the Tokio scheduler mode and tuning key hot-path parameters via CLI flags or environment variables (precedence: **`ENV > CLI > config.toml > defaults`**):

| Setting | CLI Flag | Environment Variable | Values / Default |
| :--- | :--- | :--- | :--- |
| Tokio scheduler mode | `--runtime <mode>` | `XIU_RUNTIME` | `multi` *(default)* \| `current` (alias `single`) |
| Multi-thread worker count | — | `XIU_WORKER_THREADS` | Positive integer (default: host vCPU count) |
| TCP merged-write window (ms) | — | `XIU_MERGED_WRITE_MS` | `100` *(default; `0` disables)* |
| Idle GOP cache retention | — | `XIU_GOP_CACHE` | `true` / `1` *(default)* \| `false` / `0` |

See the [`[runtime]` configuration reference](./config-file.md#runtime) and [Performance Benchmarks](../benchmarks.md#5-production-runtime-tuning-runtime) for guidance on choosing `current` vs `multi`.

## Starting with Command-Line Flags

For quick local development and testing, enable only the protocols you need:

```shell
# Start all protocols + loopback management API
xiu -r 1935 -t 5544 -w 8900 -u 9000 -m 4443 -f 8080 -s 8081 -a 8000 -l info
```

:::info Ingress Requirement & Automatic Remuxing
- When not using `--config`, you must enable **at least one ingress protocol** (`--rtmp`, `--rtsp`, `--webrtc`, `--srt`, or `--moq`).
- All enabled protocols automatically connect to the shared `xiu-core` hub — for example, running `xiu -r 1935 -u 9000 -s 8081` automatically allows ingesting via RTMP or SRT and playing via RTMP, SRT, or HLS.
- `--api <port>` always binds to `127.0.0.1:<port>` for safety when started via CLI. To customize `bind` or set a Bearer `token`, use a TOML configuration file.
:::
