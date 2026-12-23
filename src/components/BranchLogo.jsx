import { useState } from 'react'
import { usePos } from '../context/PosContext'

/** App default mark when branch/restaurant has no logo (icon only, no wordmark). */
export const MAIN_LOGO = '/main-logo.ribbon.png'

export function mainLogoUrl() {
  if (typeof window === 'undefined') return MAIN_LOGO
  return `${window.location.origin}${MAIN_LOGO}`
}

function restaurantLogo(user) {
  const restaurant = user?.restaurant || {}
  return String(restaurant.logoUrl || restaurant.logo || '').trim()
}

export function branchLogoUrl(user, { fallback = true, branchId, branches } = {}) {
  const selected = Array.isArray(branches)
    ? branches.find((row) => String(row?.id) === String(branchId || user?.branch?.id || ''))
    : null
  const branch = selected || user?.branch || {}
  const url = String(branch.logoUrl || branch.logo || '').trim() || restaurantLogo(user)
  if (url) return url
  return fallback ? MAIN_LOGO : ''
}

/** Menu photo fallback: restaurant logo, else the branch logo, else the packed mark. */
export function itemFallbackLogo(user, options = {}) {
  const restaurant = restaurantLogo(user)
  if (restaurant) return restaurant
  return branchLogoUrl(user, { fallback: true, ...options })
}

export default function BranchLogo({ size = 40, className = '', fallback = null }) {
  const { user } = usePos()
  const remote = branchLogoUrl(user, { fallback: false })
  const [failed, setFailed] = useState(false)
  const useFallback = !remote || failed

  if (useFallback && fallback) return fallback

  return (
    <span
      className={`inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-white ${className}`.trim()}
      style={{ width: size, height: size }}
    >
      <img
        src={useFallback ? MAIN_LOGO : remote}
        alt=""
        onError={() => {
          if (!failed) setFailed(true)
        }}
        className="h-full w-full object-cover"
      />
    </span>
  )
}
