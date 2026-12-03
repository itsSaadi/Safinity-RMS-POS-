import { useState } from 'react'
import { usePos } from '../context/PosContext'

export function branchLogoUrl(user) {
  const url = user?.branch?.logoUrl || user?.branch?.logo || ''
  return String(url || '').trim()
}

export default function BranchLogo({ size = 40, className = '', fallback = null }) {
  const { user } = usePos()
  const src = branchLogoUrl(user)
  const [failed, setFailed] = useState(false)
  if (!src || failed) return fallback
  return (
    <img
      src={src}
      alt=""
      onError={() => setFailed(true)}
      className={`shrink-0 bg-white object-contain ${className}`.trim()}
      style={{ width: size, height: size }}
    />
  )
}
