const path = require('path')
const fs = require('fs')

// Change this value to update what the un-versioned docs url should be
const unreleasedTauriVersion = ''
var lastestReleasedVersion

// Checks if Docusaurus has been versioned before and sets versions accordingly
try {
  lastestReleasedVersion = JSON.parse(
    fs.readFileSync('versions.json', 'utf-8')
  )[0]
} catch {
  console.error()
}

const repoUrl = 'https://github.com/harlanc/xiu'

const navbarItems = [
  {
    label: 'Docs',
    type: 'docSidebar',
    sidebarId: 'docs',
  },
  
  {
    label: 'Blog',
    type: 'docSidebar',
    sidebarId: 'blog',
  },

  {
    href: repoUrl,
    'aria-label': 'GitHub',
    position: 'right',
    className: 'navbarIcon gitHubIcon',
    target: '_self',
  },
  {
    type: 'localeDropdown',
    position: 'right',
    // dropdownItemsAfter: [
    //   {
    //     to: 'https://tauri.crowdin.com/documentation',
    //     label: 'Help us translate',
    //   },
    // ],
  },

]

const footerLinks = [
  {
    title: 'Learning',
    items: [
      {
        label: 'Docs',
        to: 'docs',
      },
      {
        label: 'Blog',
        to: 'blog',
      },
    ],
  },
  {
    title: 'Contact',
    items: [
      {
        label: 'Mail',
        href: 'mailto:contact@openmedia.rs',
        target: '_self',
      },

    ],
  },
  {
    title: 'Network',
    items: [
      {
        label: 'GitHub',
        href: 'https://github.com/harlanc/xiu',
        target: '_blank',
      },
      {
        label: 'Docker Hub',
        href: 'https://hub.docker.com/r/openmediars/xiu/tags',
        target: '_blank',
      },
    ],
  },
  {
    title: 'Community',
    items: [
      {
        label: 'Discord',
        href: 'https://discord.gg/gS5wBRtpcB',
        target: '_blank',
      },
    ],
  },
  {
    title: 'About',
    items: [
      {
        label: 'About XIU',
        to: '/about',
      },
      {
        label: 'Privacy Policy',
        to: '/privacy',
      },
    ],
  },
]

async function siteConfig() {
  const mdxMermaid = await import('mdx-mermaid')
  return {
    title: 'XIU',
    tagline:
      'A Pure Rust Live Media Server Powered by a Zero-Copy Microkernel',
    organizationName: 'harlanc',
    projectName: 'harlanc.github.io',
    baseUrl: '/',
    favicon: '/meta/favicon.svg',
    headTags: [
      {
        tagName: 'script',
        attributes: { type: 'application/ld+json' },
        innerHTML: JSON.stringify({
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'Organization',
              name: 'XIU',
              url: 'https://www.openmedia.rs/',
              logo: 'https://www.openmedia.rs/meta/xiu.png',
              email: 'contact@openmedia.rs',
              sameAs: [
                'https://github.com/harlanc/xiu',
                'https://hub.docker.com/r/openmediars/xiu/tags',
              ],
            },
            {
              '@type': 'WebSite',
              name: 'XIU',
              url: 'https://www.openmedia.rs/',
            },
            {
              '@type': 'SoftwareApplication',
              name: 'XIU',
              applicationCategory: 'MultimediaApplication',
              operatingSystem: 'Linux, macOS, Windows',
              description:
                'A pure Rust live media server powered by a zero-copy microkernel, supporting Enhanced RTMP, RTSP, WebRTC (WHIP/WHEP), SRT, Media over QUIC (MoQ), HTTP-FLV and LL-HLS.',
              url: 'https://www.openmedia.rs/',
              offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
            },
          ],
        }),
      },
    ],
    url: 'https://www.openmedia.rs/',
    i18n: {
      defaultLocale: 'en',
      locales: ['en', 'zh-cn',],
    },
    themeConfig: {
      prism: {
        theme: require('prism-react-renderer/themes/github'),
        darkTheme: require('prism-react-renderer/themes/oceanicNext'),
        additionalLanguages: ['rust', 'powershell', 'bash', 'toml', 'json5'],
      },
      colorMode: {
        defaultMode: 'dark',
        disableSwitch: false,
        respectPrefersColorScheme: true,
      },
      announcementBar: {
        id: 'xiu_v0_18_1',
        content:
          "<a id='announcement-link' href='https://github.com/harlanc/xiu/releases/tag/v0.18.1'>XIU v0.18.1</a> is available with configurable [runtime] tuning, TCP merged writes, aged GOP eviction, and SRT/WebRTC/MoQ memory optimizations — <a href='/docs/benchmarks'>see benchmarks</a>.",
        backgroundColor: '#10141d',
        textColor: '#e6eaf2',
      },
      navbar: {
        title: 'XIU',
        hideOnScroll: false,
        logo: {
          alt: 'XIU Logo',
          src: 'meta/xiu_logo_light.svg',
          srcDark: 'meta/xiu_logo_dark.svg',
          width: 28,
          height: 28,
        },
        items: navbarItems,
      },

      footer: {
        style: 'dark',
        links: footerLinks,
        copyright: `Copyright © 2020 - ${new Date().getFullYear()} XIU. CC-BY / MIT`,
      },
      algolia: {
        apiKey: 'ad5dde2a008c91222da4d37bb980979c',
        indexName: 'harlancio',
        appId: '0TA4S52VKE',
        placeholder: 'Search...'
      },
    },

    presets: [
      [
        '@docusaurus/preset-classic',
        {
          docs: {
            routeBasePath: '/',
            path: './docs/',
            exclude: ['api/rust/**', 'api/js/js-api.json', '**/_*.{md,mdx}'],
            sidebarPath: require.resolve('./sidebars.js'),
            showLastUpdateTime: true,
            editUrl: ({ docPath, versionDocsDirPath }) => {
              return `https://github.com/harlanc/harlanc.github.io/edit/main/${versionDocsDirPath}/${docPath}`
            },
            sidebarCollapsible: true,
            versions: {
              // Maps the working "current" version to a custom url instead of `next`
              //current: {
              //  label: unreleasedTauriVersion,
              //  path: unreleasedTauriVersion,
              //},
              // If there is a "latest" version, map url to version number
              ...(lastestReleasedVersion && {
                [lastestReleasedVersion]: {
                  label: lastestReleasedVersion,
                  path: lastestReleasedVersion,
                },
              }),
            },
            remarkPlugins: [
              [
                mdxMermaid.default,
                {
                  mermaid: {
                    theme: 'default',
                    themeCSS: fs.readFileSync('./src/css/mermaid.css', 'utf-8'),
                  },
                },
              ],
            ],
            async sidebarItemsGenerator({
              defaultSidebarItemsGenerator,
              ...args
            }) {
              const sidebarItems = await defaultSidebarItemsGenerator(args)
              return sidebarItems.filter(
                (item) =>
                  // This makes sure that the landing pages are not duplicated in the sidebars
                  item.id !== 'docs/readme' && item.id !== 'blog/readme'
              )
            },
          },

          theme: {
            customCss: require.resolve('./src/css/custom.css'),
          },
          gtag: {
            trackingID: 'G-2H6DLY9T0Y',
            anonymizeIP: true,
           },
        },
      ],
    ],
    plugins: [
      path.resolve('./plugins/external-assets'),
      [
        '@docusaurus/plugin-pwa',
        {
          debug: process.env.NODE_ENV === 'development',
          offlineModeActivationStrategies: [
            'appInstalled',
            'standalone',
            'saveData',
          ],
          pwaHead: [
            {
              tagName: 'link',
              rel: 'icon',
              href: '/meta/xiu.png',
            },
            {
              tagName: 'meta',
              name: 'apple-mobile-web-app-capable',
              content: 'yes',
            },
            {
              tagName: 'link',
              rel: 'apple-touch-icon',
              href: '/meta/xiu.png',
            },
            {
              tagName: 'meta',
              name: 'msapplication-TileImage',
              content: '/meta/xiu.png',
            },
            {
              tagName: 'link',
              rel: 'manifest',
              href: '/meta/manifest.json',
            },
            {
              tagName: 'meta',
              name: 'theme-color',
              content: '#0F0F0F',
            },
            {
              tagName: 'meta',
              name: 'apple-mobile-web-app-status-bar-style',
              content: '#0F0F0F',
            },
            {
              tagName: 'meta',
              name: 'msapplication-TileColor',
              content: '#0F0F0F',
            },
          ],
        },
      ],

      [
        './plugins/adsense-plugin', // 要引入的插件的目录
        { 
          clientID: 'ca-pub-7477500401416984', // 设置参数
        }
      ],
],

    webpack: {
      jsLoader: (isServer) => ({
        loader: require.resolve('esbuild-loader'),
        options: {
          loader: 'tsx',
          format: isServer ? 'cjs' : undefined,
          target: isServer ? 'node12' : 'es2017',
        },
      }),
    },
  }
}

module.exports = siteConfig
