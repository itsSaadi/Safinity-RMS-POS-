import { useState } from 'react'
import { usePos } from '../context/PosContext'

/** App default mark when branch/restaurant has no logo. */
export const MAIN_LOGO = '/main-logo.icon.png'

export function mainLogoUrl() {
  if (typeof window === 'undefined') return MAIN_LOGO
  return `${window.location.origin}${MAIN_LOGO}`
}

export function branchLogoUrl(user, { fallback = true } = {}) {
  const branch = user?.branch || {}
  const restaurant = user?.restaurant || {}
  const url = branch.logoUrl || branch.logo || restaurant.logoUrl || restaurant.logo || ''
  const trimmed = String(url || '').trim()
  if (trimmed) return trimmed
  return fallback ? MAIN_LOGO : ''
}

export default function BranchLogo({ size = 40, className = '', fallback = null }) {
  const { user } = usePos()
  const remote = branchLogoUrl(user, { fallback: false })
  const [failed, setFailed] = useState(false)
  const useFallback = !remote || failed

  if (useFallback && fallback) return fallback

  return (
    <img
      src={useFallback ? MAIN_LOGO : remote}
      alt=""
      onError={() => {
        if (!failed) setFailed(true)
      }}
      className={`shrink-0 bg-white object-contain ${className}`.trim()}
      style={{ width: size, height: size }}
    />
  )
}
