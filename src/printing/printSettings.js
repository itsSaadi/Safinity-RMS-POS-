import { fetchPrintSettingsByMac } from '../api'

const MAC_KEY = 'orra.pos.terminalMac'

const emptySettings = {
  kotItemFontSize: 'small',
  kotSelectionType: 'category',
  printMultiplePrinters: false,
  stickerPrinting: false,
  useQzTray: false,
  separateKotsOnSinglePrinter: false,
  devices: [],
}

let overlay = null

export function normalizeMac(value) {
  return String(value || '').replace(/[^a-fA-F0-9]/g, '').toLowerCase()
}

function normalizePrinter(row) {
  return {
    id: String(row?.id || ''),
    name: String(row?.name || '').trim(),
    categoryIds: [...new Set((row?.categoryIds || []).map((id) => String(id || '').trim()).filter(Boolean))],
  }
}

function normalizeDevice(row) {
  return {
    id: String(row?.id || ''),
    name: String(row?.name || '').trim(),
    macAddress: String(row?.macAddress || '').trim(),
    customerReceiptPrinter: String(row?.customerReceiptPrinter || '').trim(),
    masterKotPrinter: String(row?.masterKotPrinter || '').trim(),
    kotPrinters: (row?.kotPrinters || []).map(normalizePrinter).filter((printer) => printer.name),
  }
}

export function normalizePrintSettings(input) {
  const source = input || {}
  return {
    kotItemFontSize: source.kotItemFontSize === 'large' ? 'large' : 'small',
    kotSelectionType: source.kotSelectionType === 'item' ? 'item' : 'category',
    printMultiplePrinters: Boolean(source.printMultiplePrinters),
    stickerPrinting: Boolean(source.stickerPrinting),
    useQzTray: Boolean(source.useQzTray),
    separateKotsOnSinglePrinter: Boolean(source.separateKotsOnSinglePrinter),
    devices: (source.devices || []).map(normalizeDevice),
  }
}

export function usesQzTray(user) {
  return settingsFromUser(user).useQzTray
}

export function readStoredMac() {
  try {
    return localStorage.getItem(MAC_KEY) || ''
  } catch {
    return ''
  }
}

export function writeStoredMac(mac) {
  const value = String(mac || '').trim()
  if (!value) return
  try {
    localStorage.setItem(MAC_KEY, value)
  } catch {
    // private mode
  }
}

export function resolveDeviceByMac(settings, mac) {
  const key = normalizeMac(mac)
  if (!key) return null
  return (settings?.devices || []).find((device) => normalizeMac(device.macAddress) === key) || null
}

export function settingsFromUser(user) {
  const fromBranch = normalizePrintSettings(user?.branch?.printSettings)
  if (!overlay?.settings) return fromBranch
  return normalizePrintSettings({
    ...fromBranch,
    ...overlay.settings,
    devices: overlay.settings.devices?.length ? overlay.settings.devices : fromBranch.devices,
  })
}

export function deviceForTerminal(settings, mac) {
  if (overlay?.device && normalizeMac(overlay.device.macAddress) === normalizeMac(mac)) return overlay.device
  return resolveDeviceByMac(settings, mac)
}

export async function refreshPrintSettings(branchId, mac, base) {
  if (!branchId || !mac) return null
  const payload = await fetchPrintSettingsByMac(branchId, mac)
  const previous = base || overlay?.settings || {}
  const settings = normalizePrintSettings({
    ...previous,
    ...payload,
    devices: payload?.devices?.length ? payload.devices : (previous.devices || []),
  })
  const device = payload?.device ? normalizeDevice(payload.device) : resolveDeviceByMac(settings, mac)
  overlay = { settings, device, mac }
  return overlay
}

export function watchPrintSettings(read) {
  let timer = 0
  const run = () => {
    const { user, branchId } = read() || {}
    if (!usesQzTray(user) || !branchId) return
    const mac = readStoredMac()
    if (!mac) return
    refreshPrintSettings(branchId, mac).catch((error) => {
      console.warn('[print] Could not refresh print settings', error)
    })
  }
  const schedule = () => {
    window.clearTimeout(timer)
    timer = window.setTimeout(run, 400)
  }
  const onVisible = () => {
    if (document.visibilityState === 'visible') schedule()
  }
  window.addEventListener('focus', schedule)
  document.addEventListener('visibilitychange', onVisible)
  return () => {
    window.clearTimeout(timer)
    window.removeEventListener('focus', schedule)
    document.removeEventListener('visibilitychange', onVisible)
  }
}

export function blankPrintSettings() {
  return { ...emptySettings, devices: [] }
}

/** Keep a saved branch config in memory so the next ticket uses it. */
export function rememberPrintSettings(settings) {
  const next = normalizePrintSettings(settings)
  const mac = overlay?.mac || readStoredMac()
  overlay = {
    settings: next,
    device: resolveDeviceByMac(next, mac),
    mac,
  }
  return overlay
}
