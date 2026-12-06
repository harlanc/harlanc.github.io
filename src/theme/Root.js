import React, { useEffect } from 'react'
import { fetchLatestRelease } from '../hooks/useLatestRelease'

export default function Root({ children }) {
  useEffect(() => {
    let active = true
    fetchLatestRelease().then((release) => {
      if (!active || !release) return
      const el = document.getElementById('announcement-link')
      if (el) {
        el.textContent = `XIU ${release.version}`
        el.setAttribute('href', release.url)
      }
    })
    return () => {
      active = false
    }
  }, [])

  return <>{children}</>
}
