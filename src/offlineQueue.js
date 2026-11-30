const QUEUE_KEY = 'orra.pos.offlineQueue'
const MANUAL_KEY = 'orra.pos.manualOffline'

export function readOfflineQueue() {
  try {
    const rows = JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]')
    return Array.isArray(rows) ? rows : []
  } catch {
    return []
  }
}

export function writeOfflineQueue(rows) {
  localStorage.setItem(QUEUE_KEY, JSON.stringify(rows))
}

export function readManualOffline() {
  return localStorage.getItem(MANUAL_KEY) === '1'
}

export function writeManualOffline(on) {
  localStorage.setItem(MANUAL_KEY, on ? '1' : '0')
}

export function isNetworkError(error) {
  return !error || error.status == null
}

export function isLocalOrderId(id) {
  return String(id || '').startsWith('local:')
}

export function pendingForBranch(queue, branchId) {
  return (queue || [])
    .filter((item) => item?.order && (!branchId || item.branchId === branchId))
    .map((item) => item.order)
}
