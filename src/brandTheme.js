const KEY = 'orra-brand'
export const DEFAULT_BRAND = '#1e293b'

function normalizeHex(value) {
  const raw = String(value || '').trim()
  if (/^#[0-9a-f]{6}$/i.test(raw)) return raw.toLowerCase()
  if (/^#[0-9a-f]{3}$/i.test(raw)) {
    const [, a, b, c] = raw
    return `#${a}${a}${b}${b}${c}${c}`.toLowerCase()
  }
  return ''
}

function hexToRgb(hex) {
  const value = normalizeHex(hex).slice(1)
  if (!value) return null
  const n = Number.parseInt(value, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function darkenHex(hex, amount = 0.28) {
  const rgb = hexToRgb(hex)
  if (!rgb) return DEFAULT_BRAND
  const next = rgb.map((channel) => Math.max(0, Math.round(channel * (1 - amount))))
  return `#${next.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`
}

export function readBrandColor() {
  try {
    return normalizeHex(localStorage.getItem(KEY)) || DEFAULT_BRAND
  } catch {
    return DEFAULT_BRAND
  }
}

/** Apply brand CSS vars only — no React updates, safe for color-input drag. */
export function applyBrandColor(hex) {
  const brand = normalizeHex(hex) || DEFAULT_BRAND
  const rgb = hexToRgb(brand)
  if (!rgb) return DEFAULT_BRAND
  const dark = darkenHex(brand)
  const darkRgb = hexToRgb(dark)
  const root = document.documentElement
  root.style.setProperty('--brand', brand)
  root.style.setProperty('--brand-rgb', rgb.join(' '))
  root.style.setProperty('--brand-dark', dark)
  root.style.setProperty('--brand-dark-rgb', darkRgb.join(' '))
  return brand
}

export function persistBrandColor(hex) {
  const brand = applyBrandColor(hex)
  try {
    localStorage.setItem(KEY, brand)
  } catch {
    // ignore quota / private mode
  }
  return brand
}

applyBrandColor(readBrandColor())
