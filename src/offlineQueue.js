const QUEUE_KEY = 'orra.pos.offlineQueue'
const MANUAL_KEY = 'orra.pos.manualOffline'
const PATCH_KEY = 'orra.pos.orderPatches'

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
  return !error || error.status == null || error.status === 0
}

export function isLocalOrderId(id) {
  return String(id || '').startsWith('local:')
}

export function pendingForBranch(queue, branchId) {
  return (queue || [])
    .filter((item) => item?.order && (!branchId || item.branchId === branchId))
    .map((item) => item.order)
}

export function readOrderPatches() {
  try {
    const rows = JSON.parse(localStorage.getItem(PATCH_KEY) || '[]')
    return Array.isArray(rows) ? rows : []
  } catch {
    return []
  }
}

export function writeOrderPatches(rows) {
  localStorage.setItem(PATCH_KEY, JSON.stringify(rows))
}

/** Latest saved status, payment, or cancel wins, so a refresh still shows the device copy. */
export function overlayOrderPatches(rows, patches, branchId) {
  const mine = (patches || []).filter((item) => item?.order && (!branchId || !item.branchId || String(item.branchId) === String(branchId)))
  if (!mine.length) return rows || []
  const byId = new Map(mine.map((item) => [String(item.orderId), item.order]))
  const seen = new Set()
  const next = (rows || []).map((order) => {
    const local = byId.get(String(order.id))
    if (!local) return order
    seen.add(String(order.id))
    return { ...order, ...local, id: order.id, pendingSync: true }
  })
  mine.forEach((item) => {
    if (seen.has(String(item.orderId))) return
    next.push({ ...item.order, id: item.orderId, pendingSync: true })
  })
  return next
}
