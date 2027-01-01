import React, { useState } from 'react'
import classNames from 'classnames'
import Layout from '@theme/Layout'
import Link from '@docusaurus/Link'
import Head from '@docusaurus/Head'
import Translate, { translate } from '@docusaurus/Translate'
import useLatestRelease from '../hooks/useLatestRelease'
import styles from './index.module.css'

const INGEST_SOURCES = [
  {
    id: 'rtmp',
    label: 'Enhanced RTMP',
    port: ':1935',
    codecs: 'H.264, H.265 (hvc1), AV1 (av01), AAC, Opus',
    pushCmd:
      'ffmpeg -re -stream_loop -1 -i input.mp4 -c copy -f flv rtmp://127.0.0.1:1935/live/test',
    playCmd: 'ffplay -i http://127.0.0.1:8080/live/test.flv',
    egress: [
      { name: 'RTMP / E-RTMP', detail: 'Zero-copy passthrough', bridge: false },
      { name: 'RTSP', detail: 'Zero-copy RTP packetize', bridge: false },
      { name: 'WebRTC (WHEP)', detail: 'On-demand AAC to Opus', bridge: true },
      { name: 'SRT', detail: 'MPEG-TS over Live ARQ', bridge: false },
      { name: 'HTTP-FLV', detail: 'Enhanced FLV (hvc1 / av01)', bridge: false },
      { name: 'HLS / LL-HLS', detail: 'MPEG-TS, CMAF fMP4, LL-HLS', bridge: false },
      { name: 'MoQ (moqt-22)', detail: 'WebTransport & Raw QUIC', bridge: false },
    ],
  },
  {
    id: 'rtsp',
    label: 'RTSP',
    port: ':5544',
    codecs: 'H.264, H.265, AAC, Opus over TCP or UDP',
    pushCmd:
      'ffmpeg -re -stream_loop -1 -i input.mp4 -c copy -rtsp_transport tcp -f rtsp rtsp://127.0.0.1:5544/live/test',
    playCmd: 'ffplay -rtsp_transport tcp -i rtsp://127.0.0.1:5544/live/test',
    egress: [
      { name: 'RTMP / E-RTMP', detail: 'Zero-copy FLV remux', bridge: false },
      { name: 'RTSP', detail: 'Zero-copy passthrough', bridge: false },
      { name: 'WebRTC (WHEP)', detail: 'Opus passthrough / AAC bridge', bridge: true },
      { name: 'SRT', detail: 'MPEG-TS over Live ARQ', bridge: false },
      { name: 'HTTP-FLV', detail: 'Zero-copy FLV stream', bridge: false },
      { name: 'HLS / LL-HLS', detail: 'On-demand segmenter', bridge: false },
      { name: 'MoQ (moqt-22)', detail: 'WebTransport & Raw QUIC', bridge: false },
    ],
  },
  {
    id: 'whip',
    label: 'WebRTC (WHIP)',
    port: ':8900',
    codecs: 'H.264, H.265, AV1 (AOM RTP v1.0), Opus, G.711',
    pushCmd: 'http://localhost:8900/live/test/publish',
    playCmd: 'http://localhost:8900/live/test',
    egress: [
      { name: 'RTMP / E-RTMP', detail: 'Opus passthrough / AAC bridge', bridge: true },
      { name: 'RTSP', detail: 'Zero-copy RTP relay', bridge: false },
      { name: 'WebRTC (WHEP)', detail: 'Sub-second passthrough', bridge: false },
      { name: 'SRT', detail: 'On-demand Opus to AAC', bridge: true },
      { name: 'HTTP-FLV', detail: 'Zero-transcode ?audio=opus', bridge: false },
      { name: 'HLS / LL-HLS', detail: 'CMAF fMP4 + AV1 / H.264', bridge: true },
      { name: 'MoQ (moqt-22)', detail: 'Zero-transcode Opus + LOC', bridge: false },
    ],
  },
  {
    id: 'srt',
    label: 'SRT',
    port: ':9000',
    codecs: 'MPEG-TS, H.264, H.265, AAC with AES-128/192/256',
    pushCmd:
      'ffmpeg -re -stream_loop -1 -i input.mp4 -c copy -f mpegts "srt://127.0.0.1:9000?streamid=#!::r=live/test,m=publish"',
    playCmd:
      'ffplay -i "srt://127.0.0.1:9000?streamid=#!::r=live/test,m=request"',
    egress: [
      { name: 'RTMP / E-RTMP', detail: 'Zero-copy demux to FLV', bridge: false },
      { name: 'RTSP', detail: 'Zero-copy RTP packetize', bridge: false },
      { name: 'WebRTC (WHEP)', detail: 'On-demand AAC to Opus', bridge: true },
      { name: 'SRT', detail: 'Zero-copy Live ARQ fan-out', bridge: false },
      { name: 'HTTP-FLV', detail: 'Low-latency FLV delivery', bridge: false },
      { name: 'HLS / LL-HLS', detail: 'MPEG-TS, CMAF fMP4, LL-HLS', bridge: false },
      { name: 'MoQ (moqt-22)', detail: 'WebTransport & Raw QUIC', bridge: false },
    ],
  },
  {
    id: 'moq',
    label: 'MoQ (moqt-22)',
    port: ':4443',
    codecs: 'H.264, H.265, AV1, Opus, AAC over WebTransport & Raw QUIC',
    pushCmd: 'http://localhost:4443/live/test/publish',
    playCmd: 'http://localhost:4443/live/test',
    egress: [
      { name: 'RTMP / E-RTMP', detail: 'Zero-copy FLV / E-RTMP', bridge: false },
      { name: 'RTSP', detail: 'Zero-copy RTP packetize', bridge: false },
      { name: 'WebRTC (WHEP)', detail: 'Opus passthrough / AAC bridge', bridge: true },
      { name: 'SRT', detail: 'MPEG-TS over Live ARQ', bridge: false },
      { name: 'HTTP-FLV', detail: 'Enhanced FLV (hvc1 / av01)', bridge: false },
      { name: 'HLS / LL-HLS', detail: 'MPEG-TS, CMAF fMP4, LL-HLS', bridge: false },
      { name: 'MoQ (moqt-22)', detail: 'GOP Subgroup fan-out', bridge: false },
    ],
  },
]

const DEPLOY_SNIPPETS = {
  cli: {
    label: 'CLI',
    filename: 'terminal',
    code: `cargo install xiu

# Start all protocols + loopback management API
xiu -r 1935 -t 5544 -w 8900 -u 9000 -m 4443 -f 8080 -s 8081 -a 8000 -l info`,
  },
  toml: {
    label: 'v2 TOML',
    filename: 'config.toml',
    code: `[rtmp]
enabled = true
port = 1935
initial_gops = 1

[srt]
enabled = true
port = 9000
latency_ms = 120

[hls]
enabled = true
port = 8443
variant = "low_latency"
mode = "on_demand"
part_duration_ms = 200
tls_cert = "/etc/certs/fullchain.pem"
tls_key  = "/etc/certs/privkey.pem"

[api]
enabled = true
bind = "127.0.0.1"
port = 8000`,
  },
  docker: {
    label: 'Docker',
    filename: 'shell',
    code: `docker run -d --net=host --name xiu \\
  -v $(pwd)/config.toml:/app/config.toml \\
  -v $(pwd)/logs:/app/logs \\
  openmediars/xiu:latest /app/start.sh /app/config.toml`,
  },
}

function SignalWorkbench() {
  const release = useLatestRelease()
  const [activeId, setActiveId] = useState('rtmp')
  const [copiedKey, setCopiedKey] = useState(null)

  const current =
    INGEST_SOURCES.find((s) => s.id === activeId) || INGEST_SOURCES[0]

  const copyText = (text, key) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text).then(() => {
        setCopiedKey(key)
        setTimeout(() => setCopiedKey(null), 1800)
      })
    }
  }

  return (
    <div className={styles.workbench}>
      <div className={styles.workbenchBar}>
        <div
          className={styles.segmented}
          role="tablist"
          aria-label="Select ingest protocol"
        >
          {INGEST_SOURCES.map((src) => (
            <button
              key={src.id}
              type="button"
              role="tab"
              aria-selected={activeId === src.id}
              className={classNames(
                styles.segmentItem,
                activeId === src.id && styles.segmentItemActive
              )}
              onClick={() => setActiveId(src.id)}
            >
              {src.label}
            </button>
          ))}
        </div>
        <a
          href={release.url}
          target="_blank"
          rel="noopener noreferrer"
          className={styles.releaseLink}
        >
          XIU {release.version}
          <i className="bi bi-arrow-up-right" />
        </a>
      </div>

      <div className={styles.routerGrid}>
        <div className={styles.ingestNode}>
          <div className={styles.nodeHeader}>
            <span className={styles.nodeTitle}>{current.label}</span>
            <span className={styles.nodePort}>{current.port}</span>
          </div>
          <p className={styles.nodeMeta}>{current.codecs}</p>
          <div className={styles.streamKeyLine}>
            <Translate id="homepage.workbench.streamKey">Stream key</Translate>
            <code>live/test</code>
          </div>
        </div>

        <div className={styles.signalWire} aria-hidden="true">
          <svg viewBox="0 0 120 40" preserveAspectRatio="none">
            <line x1="0" y1="20" x2="120" y2="20" className={styles.wireBase} />
            <line
              x1="0"
              y1="20"
              x2="120"
              y2="20"
              className={styles.wirePulse}
            />
          </svg>
        </div>

        <div className={styles.hubNode}>
          <div className={styles.hubName}>xiu-core</div>
          <p className={styles.hubMeta}>
            <Translate id="homepage.workbench.hubDesc">
              Zero-copy GopRingBuffer with instant keyframe playback and on-demand Opus / AAC bridge
            </Translate>
          </p>
        </div>

        <div className={styles.signalWire} aria-hidden="true">
          <svg viewBox="0 0 120 40" preserveAspectRatio="none">
            <line x1="0" y1="20" x2="120" y2="20" className={styles.wireBase} />
            <line
              x1="0"
              y1="20"
              x2="120"
              y2="20"
              className={styles.wirePulse}
            />
          </svg>
        </div>

        <div className={styles.egressList}>
          {current.egress.map((out) => (
            <div key={out.name} className={styles.egressRow}>
              <span className={styles.egressName}>{out.name}</span>
              <span
                className={classNames(
                  styles.egressDetail,
                  out.bridge && styles.egressBridge
                )}
              >
                {out.detail}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className={styles.commandStrip}>
        <div className={styles.commandRow}>
          <span className={styles.commandRole}>
            <Translate id="homepage.workbench.push">Push</Translate>
          </span>
          <code className={styles.commandCode}>{current.pushCmd}</code>
          <button
            type="button"
            className={styles.copyAction}
            onClick={() => copyText(current.pushCmd, 'push')}
          >
            {copiedKey === 'push' ? (
              <Translate id="homepage.copy.copied">Copied</Translate>
            ) : (
              <Translate id="homepage.copy.copy">Copy</Translate>
            )}
          </button>
        </div>
        <div className={styles.commandRow}>
          <span className={styles.commandRole}>
            <Translate id="homepage.workbench.play">Play</Translate>
          </span>
          <code className={styles.commandCode}>{current.playCmd}</code>
          <button
            type="button"
            className={styles.copyAction}
            onClick={() => copyText(current.playCmd, 'play')}
          >
            {copiedKey === 'play' ? (
              <Translate id="homepage.copy.copied">Copied</Translate>
            ) : (
              <Translate id="homepage.copy.copy">Copy</Translate>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}

function CapabilitiesSection() {
  const items = [
    {
      title: translate({
        id: 'homepage.cap.microkernel.title',
        message: 'Instant playback through a zero-copy microkernel',
      }),
      desc: translate({
        id: 'homepage.cap.microkernel.desc',
        message:
          'Built on Tokio and a lock-free GopRingBuffer so every subscriber starts on a keyframe without redundant frame allocations.',
      }),
      to: '/docs/remuxers/introduction',
    },
    {
      title: translate({
        id: 'homepage.cap.ertmp.title',
        message: 'Enhanced RTMP v1/v2 with AV1, HEVC, and Opus',
      }),
      desc: translate({
        id: 'homepage.cap.ertmp.desc',
        message:
          'Per-connection FourCC negotiation with automatic legacy 0x1C fallback, ModEx nanosecond timestamps, HDR colorInfo, and ReconnectRequest.',
      }),
      to: '/docs/scenarios/rtmp',
    },
    {
      title: translate({
        id: 'homepage.cap.srt.title',
        message: 'Pure safe Rust Live SRT with AES encryption',
      }),
      desc: translate({
        id: 'homepage.cap.srt.desc',
        message:
          'Zero C or C++ FFI dependencies. Includes Live ARQ recovery, StreamID routing, configurable latency, and AES-128/192/256 passphrases.',
      }),
      to: '/docs/scenarios/srt',
    },
    {
      title: translate({
        id: 'homepage.cap.llhls.title',
        message: 'Low-Latency HLS and CMAF fMP4 with native HTTP/2',
      }),
      desc: translate({
        id: 'homepage.cap.llhls.desc',
        message:
          'Switch between classic MPEG-TS, CMAF fMP4, and LL-HLS with blocking playlist reload, preload hints, delta updates, and built-in rustls TLS.',
      }),
      to: '/docs/scenarios/hls',
    },
    {
      title: translate({
        id: 'homepage.cap.webrtc.title',
        message: 'Sub-second WebRTC over standard WHIP and WHEP',
      }),
      desc: translate({
        id: 'homepage.cap.webrtc.desc',
        message:
          'Ingest and play H.264, H.265, AV1 (AOM RTP v1.0), and Opus in OBS or the built-in browser WHIP/WHEP UI, with automatic on-demand Opus and AAC audio bridging.',
      }),
      to: '/docs/scenarios/webrtc',
    },
    {
      title: translate({
        id: 'homepage.cap.moq.title',
        message: 'Media over QUIC (moqt-22) with WebTransport & WebCodecs UI',
      }),
      desc: translate({
        id: 'homepage.cap.moq.desc',
        message:
          'Single UDP port multiplexing HTTP/3 WebTransport and Raw QUIC, with MSF + LOC, auto-generated 13-day ECDSA TLS, and a built-in zero-dependency WebCodecs player and publisher.',
      }),
      to: '/docs/scenarios/moq',
    },
    {
      title: translate({
        id: 'homepage.cap.ops.title',
        message: 'Built for production monitoring and access control',
      }),
      desc: translate({
        id: 'homepage.cap.ops.desc',
        message:
          'Includes a Bearer-protected REST API, Prometheus /metrics, synchronous on_publish webhooks, token auth, HLS VOD recording, and S3 upload.',
      }),
      to: '/docs/httpapi/http-api',
    },
  ]

  return (
    <section className={styles.section}>
      <div className="container">
        <div className={styles.editorialSplit}>
          <div className={styles.editorialLead}>
            <h2 className={styles.sectionHeading}>
              <Translate id="homepage.cap.heading">
                Why is XIU built for low latency and zero drama?
              </Translate>
            </h2>
            <p className={styles.sectionBody}>
              <Translate id="homepage.cap.summary">
                Written in pure Rust with strict fail-fast configuration validation, synchronous port pre-binding, and predictable memory bounds under heavy fan-out.
              </Translate>
            </p>
            <Link to="/docs/configurations/migration-v2" className={styles.inlineLink}>
              <Translate id="homepage.cap.migration">
                Read the v1 to v2 migration guide
              </Translate>
              <i className="bi bi-arrow-right" />
            </Link>
          </div>

          <div className={styles.editorialList}>
            {items.map((item) => (
              <Link key={item.to} to={item.to} className={styles.capRow}>
                <div className={styles.capRowMain}>
                  <h3 className={styles.capTitle}>{item.title}</h3>
                  <p className={styles.capDesc}>{item.desc}</p>
                </div>
                <i className={classNames('bi bi-arrow-right', styles.capArrow)} />
              </Link>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}

function DeploySection() {
  const [mode, setMode] = useState('cli')
  const [copied, setCopied] = useState(false)
  const snippet = DEPLOY_SNIPPETS[mode]

  const handleCopy = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(snippet.code).then(() => {
        setCopied(true)
        setTimeout(() => setCopied(false), 1800)
      })
    }
  }

  return (
    <section className={classNames(styles.section, styles.sectionSubtle)}>
      <div className="container">
        <div className={styles.deployGrid}>
          <div className={styles.deployCopy}>
            <h2 className={styles.sectionHeading}>
              <Translate id="homepage.deploy.heading">
                Deploy how you run production
              </Translate>
            </h2>
            <p className={styles.sectionBody}>
              <Translate id="homepage.deploy.desc">
                Start locally with a single binary and port flags, lock down production with strict v2 TOML, or run the multi-platform Docker image.
              </Translate>
            </p>
            <div
              className={styles.segmented}
              role="tablist"
              aria-label="Select deployment method"
            >
              {Object.keys(DEPLOY_SNIPPETS).map((key) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={mode === key}
                  className={classNames(
                    styles.segmentItem,
                    mode === key && styles.segmentItemActive
                  )}
                  onClick={() => setMode(key)}
                >
                  {DEPLOY_SNIPPETS[key].label}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.codePanel}>
            <div className={styles.codePanelBar}>
              <span className={styles.codeFilename}>{snippet.filename}</span>
              <button
                type="button"
                className={styles.copyActionDark}
                onClick={handleCopy}
              >
                {copied ? (
                  <Translate id="homepage.copy.copied">Copied</Translate>
                ) : (
                  <Translate id="homepage.copy.copy">Copy</Translate>
                )}
              </button>
            </div>
            <pre className={styles.codePre}>
              <code>{snippet.code}</code>
            </pre>
          </div>
        </div>
      </div>
    </section>
  )
}

const FAQS = [
  {
    id: 'what',
    q: 'What is XIU?',
    a: 'XIU is an open source live media server written in pure Rust. It uses a zero-copy microkernel to receive a stream once and deliver it to viewers over many protocols.',
  },
  {
    id: 'protocols',
    q: 'Which protocols does XIU support?',
    a: 'XIU supports Enhanced RTMP, RTSP, WebRTC with WHIP and WHEP, SRT, Media over QUIC (moqt-22), HTTP-FLV, and CMAF or LL-HLS, so you can publish in one format and play back in another.',
  },
  {
    id: 'codecs',
    q: 'Which video and audio codecs are supported?',
    a: 'XIU supports H.264, H.265 (HEVC), and AV1 video alongside AAC, Opus, and G.711 audio, with automatic on-demand Opus and AAC transcoding when ingest and egress codecs differ.',
  },
  {
    id: 'moq',
    q: 'Does XIU support Media over QUIC (MoQ)?',
    a: 'Yes. XIU includes a pure Rust MoQ stack (moqt-22 + MSF + LOC) that multiplexes HTTP/3 WebTransport and Raw QUIC on a single UDP port, with automatic 13-day ECDSA self-signed TLS for local testing.',
  },
  {
    id: 'webui',
    q: 'Can I test WebRTC and MoQ directly in the browser?',
    a: 'Yes. Both WebRTC (WHIP/WHEP) and MoQ ship with built-in zero-dependency browser player and publisher pages supporting camera, screen share, and local MP4/WebM files.',
  },
  {
    id: 'start',
    q: 'How do I run XIU?',
    a: 'You can start XIU as a single binary with port flags, configure it with a strict v2 TOML file for production, or run the multi-platform Docker image.',
  },
  {
    id: 'security',
    q: 'How do I secure streams and the management API?',
    a: 'XIU provides per-protocol Simple and MD5 token authentication, synchronous on_publish webhook admission control, and a loopback-by-default REST API protected by Bearer tokens.',
  },
  {
    id: 'license',
    q: 'Is XIU free to use?',
    a: 'Yes. XIU is free and open source, and its code is available on GitHub under the MIT license.',
  },
]

function FaqSection() {
  const faqs = FAQS.map((f) => ({
    id: f.id,
    q: translate({ id: `homepage.faq.${f.id}.q`, message: f.q }),
    a: translate({ id: `homepage.faq.${f.id}.a`, message: f.a }),
  }))

  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  }

  return (
    <section className={styles.section}>
      <Head>
        <script type="application/ld+json">{JSON.stringify(faqSchema)}</script>
      </Head>
      <div className="container">
        <div className={styles.editorialSplit}>
          <div className={styles.editorialLead}>
            <h2 className={styles.sectionHeading}>
              <Translate id="homepage.faq.heading">
                Frequently asked questions about XIU
              </Translate>
            </h2>
            <p className={styles.sectionBody}>
              <Translate id="homepage.faq.summary">
                Common questions about supported protocols, codecs, built-in browser tools, deployment, and security.
              </Translate>
            </p>
            <Link to="/docs/faq" className={styles.inlineLink}>
              <Translate id="homepage.faq.more">
                Deployment &amp; troubleshooting FAQ
              </Translate>
              <i className="bi bi-arrow-right" />
            </Link>
          </div>

          <ul className={styles.faqList}>
            {faqs.map((f) => (
              <li key={f.id} className={styles.faqItem}>
                <h3 className={styles.capTitle}>{f.q}</h3>
                <p className={styles.capDesc}>{f.a}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}

function SponsorStrip() {
  return (
    <section id="sponsors" className={styles.section}>
      <div className="container">
        <div className={styles.editorialSplit}>
          <div>
            <h2 className={styles.sectionHeading}>
              <Translate id="homepage.sponsors.heading">Sponsors</Translate>
            </h2>
            <p className={styles.sectionBody}>
              <Translate id="homepage.sponsors.intro">
                We thank our sponsors for supporting the ongoing development of XIU.
              </Translate>
            </p>
          </div>

          <div className={styles.sponsorList}>
            <a
              href="https://www.recall.ai/product/meeting-recording-api?utm_source=github&utm_medium=sponsorship&utm_campaign=harlanc-xiu"
              target="_blank"
              rel="noopener noreferrer"
              className={styles.sponsorEntry}
            >
              <div className={styles.sponsorEntryTop}>
                <div className={styles.sponsorLogoSurface}>
                  <img
                    src="https://raw.githubusercontent.com/harlanc/xiu/master/docs/recall-logo.svg"
                    alt="Recall.ai"
                    className={styles.sponsorLogo}
                  />
                </div>
                <span className={styles.sponsorVisit}>
                  <Translate id="homepage.sponsors.visit">
                    Visit Recall.ai
                  </Translate>
                  <i className={classNames('bi bi-arrow-up-right', styles.capArrow)} />
                </span>
              </div>
              <h3 className={styles.capTitle}>
                <Translate id="homepage.sponsors.recallTitle">
                  Recall.ai, API for meeting recordings
                </Translate>
              </h3>
              <p className={styles.capDesc}>
                <Translate id="homepage.sponsors.desc">
                  If you are looking for a meeting recording API, consider checking out Recall.ai for recording Zoom, Google Meet, Microsoft Teams, in-person meetings, and more.
                </Translate>
              </p>
            </a>
          </div>
        </div>
      </div>
    </section>
  )
}

export default function Home() {
  return (
    <Layout
      title={translate({
        id: 'homepage.meta.title',
        message: 'Pure Rust Live Media Server',
      })}
      description={translate({
        id: 'homepage.meta.description',
        message:
          'XIU is a memory-safe live media server in pure Rust with a zero-copy microkernel for RTMP, RTSP, WebRTC, SRT, MoQ, HTTP-FLV, and LL-HLS.',
      })}
    >
      <header className={styles.hero}>
        <div className={classNames('container', styles.heroInner)}>
          <h1 className={styles.heroTitle}>
            <Translate id="homepage.hero.title">
              One live stream. Every protocol.
            </Translate>
          </h1>
          <p className={styles.heroSubtitle}>
            <Translate id="homepage.hero.subtitle">
              Pure Rust live media server with a zero-copy microkernel for Enhanced RTMP, RTSP, WebRTC, SRT, MoQ, HTTP-FLV, and LL-HLS.
            </Translate>
          </p>
          <div className={styles.heroAction}>
            <Link
              className={styles.primaryButton}
              to="/docs/getting-started/quickstart"
            >
              <Translate id="homepage.hero.quickstart">Quick Start</Translate>
              <i className="bi bi-arrow-right" />
            </Link>
            <Link
              className={styles.secondaryButton}
              to="/docs/benchmarks"
            >
              <i className="bi bi-speedometer2" />
              <Translate id="homepage.hero.benchmarks">Benchmarks</Translate>
            </Link>
          </div>

          <SignalWorkbench />
        </div>
      </header>

      <main>
        <CapabilitiesSection />
        <DeploySection />
        <FaqSection />
        <SponsorStrip />
      </main>
    </Layout>
  )
}
