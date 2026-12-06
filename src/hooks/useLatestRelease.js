import { useEffect, useState } from 'react'

export const FALLBACK_RELEASE = {
  version: 'v0.16.0',
  url: 'https://github.com/harlanc/xiu/releases/tag/v0.16.0',
}

const CACHE_KEY = 'xiu_latest_release_v1'
const CACHE_TTL_MS = 60 * 60 * 1000 // 1 hour

let inflightPromise = null

export async function fetchLatestRelease() {
  if (typeof window === 'undefined') {
    return FALLBACK_RELEASE
  }

  try {
    const cachedRaw = window.sessionStorage.getItem(CACHE_KEY)
    if (cachedRaw) {
      const cached = JSON.parse(cachedRaw)
      if (
        cached &&
        cached.version &&
        cached.url &&
        Date.now() - cached.ts < CACHE_TTL_MS
      ) {
        return { version: cached.version, url: cached.url }
      }
    }
  } catch {
    // Ignore storage errors
  }

  if (!inflightPromise) {
    inflightPromise = fetch(
      'https://api.github.com/repos/harlanc/xiu/releases/latest',
      {
        headers: { Accept: 'application/vnd.github+json' },
      }
    )
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json()
      })
      .then((data) => {
        if (data && typeof data.tag_name === 'string' && data.html_url) {
          const release = {
            version: data.tag_name,
            url: data.html_url,
          }
          try {
            window.sessionStorage.setItem(
              CACHE_KEY,
              JSON.stringify({ ...release, ts: Date.now() })
            )
          } catch {
            // Ignore storage errors
          }
          return release
        }
        return FALLBACK_RELEASE
      })
      .catch(() => FALLBACK_RELEASE)
      .finally(() => {
        inflightPromise = null
      })
  }

  return inflightPromise
}

export default function useLatestRelease() {
  const [release, setRelease] = useState(FALLBACK_RELEASE)

  useEffect(() => {
    let active = true
    fetchLatestRelease().then((latest) => {
      if (active && latest) {
        setRelease(latest)
      }
    })
    return () => {
      active = false
    }
  }, [])

  return release
}
