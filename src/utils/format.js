export function pkr(value) {
  const amount = Math.round(Number(value) || 0)
  return `Rs ${amount.toLocaleString('en-PK')}`
}

/** Cash tender chips strictly above the due amount, stepping by 500 (e.g. 2000 → 2500, 3000, 3500). */
export function cashSuggestions(total, count = 3, step = 500) {
  const amount = Math.max(0, Number(total) || 0)
  const size = Math.max(1, Number(step) || 500)
  const first = Math.ceil((amount + 0.01) / size) * size
  return Array.from({ length: Math.max(1, count) }, (_, index) => first + index * size)
}

/** Pakistan time. Every clock, ticket, and “today” in the app uses this, not the server’s UTC. */
export const APP_TIME_ZONE = 'Asia/Karachi'

function asDate(value) {
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function zonedParts(value) {
  const date = asDate(value)
  if (!date) return null
  const bag = {}
  for (const part of new Intl.DateTimeFormat('en-US', {
    timeZone: APP_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)) {
    if (part.type !== 'literal') bag[part.type] = part.value
  }
  if (bag.hour === '24') bag.hour = '00'
  return bag
}

export function localYmd(value = new Date()) {
  const parts = zonedParts(value)
  if (!parts) return ''
  return `${parts.year}-${parts.month}-${parts.day}`
}

/** A stored calendar day stays as-is. A server timestamp becomes the Pakistan calendar day. */
export function localDateOnly(value) {
  const raw = String(value || '').trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw
  return localYmd(raw)
}

/** Start and end of a Pakistan calendar day, as real instants. */
export function localDayStart(ymd) {
  const [year, month, day] = String(ymd).split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day, -5, 0, 0, 0))
}

export function localDayEnd(ymd) {
  const [year, month, day] = String(ymd).split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day, 18, 59, 59, 999))
}

export function greeting(date = new Date()) {
  const hour = Number(zonedParts(date)?.hour ?? 0)
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

/** A branch wall-clock such as "13:43" becomes "1:43 PM". */
export function formatWallClock(value) {
  const match = String(value || '').trim().match(/^(\d{1,2}):(\d{2})$/)
  if (!match) return ''
  let hour = Number(match[1])
  const minute = match[2]
  if (!Number.isFinite(hour) || hour > 23) return ''
  const suffix = hour >= 12 ? 'PM' : 'AM'
  hour = hour % 12 || 12
  return `${hour}:${minute} ${suffix}`
}

export function formatClock(date) {
  const stamp = asDate(date)
  if (!stamp) return ''
  return stamp.toLocaleTimeString('en-PK', { timeZone: APP_TIME_ZONE, hour: 'numeric', minute: '2-digit' })
}

export function formatDate(date) {
  const stamp = asDate(date)
  if (!stamp) return ''
  return stamp.toLocaleDateString('en-GB', { timeZone: APP_TIME_ZONE, weekday: 'short', day: 'numeric', month: 'short' })
}

export function formatShortDate(value) {
  const stamp = asDate(value)
  if (!stamp) return ''
  return stamp.toLocaleDateString('en-GB', { timeZone: APP_TIME_ZONE })
}

export function formatTime(timestamp) {
  const stamp = asDate(timestamp)
  if (!stamp) return ''
  return stamp.toLocaleTimeString('en-PK', { timeZone: APP_TIME_ZONE, hour: 'numeric', minute: '2-digit' })
}

export function formatDateTime(value) {
  const stamp = asDate(value)
  if (!stamp) return ''
  return `${formatShortDate(stamp)}, ${formatTime(stamp)}`
}

export function formatDay(timestamp) {
  return formatDate(timestamp)
}

export function elapsedLabel(from, now = Date.now()) {
  const seconds = Math.max(0, Math.floor((now - from) / 1000))
  const minutes = Math.floor(seconds / 60)
  const remain = seconds % 60
  return `${minutes}:${String(remain).padStart(2, '0')}`
}

export function sameDay(a, b) {
  const left = localYmd(a)
  const right = localYmd(b)
  return Boolean(left) && left === right
}

export function uid(prefix = 'id') {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`
}

/** Digits only, with a single decimal point. Used by amount and distance fields. */
export function numericText(value, { decimal = true } = {}) {
  const raw = String(value ?? '')
  if (!decimal) return raw.replace(/\D/g, '')
  const cleaned = raw.replace(/[^\d.]/g, '')
  const dot = cleaned.indexOf('.')
  if (dot === -1) return cleaned
  return `${cleaned.slice(0, dot + 1)}${cleaned.slice(dot + 1).replace(/\./g, '')}`
}

/** Variation text for a line (e.g. Single Patty). */
export function lineVariation(line) {
  const raw = line?.variation
  if (!raw) return ''
  if (typeof raw === 'string') return raw.trim()
  return String(raw.name || '').trim()
}

/** Choices / addons only — variation belongs beside the name. */
export function lineMeta(line) {
  return [...(line.choices || []), ...(line.addons || [])].filter(Boolean).join(' · ')
}

/** Item title with variation in parentheses: Chicken Burger (Single Patty). */
export function lineName(line) {
  const base = String(line?.name || '').trim()
  if (!base) return ''
  const variation = lineVariation(line)
  if (!variation || base.includes(`(${variation})`)) return base
  return `${base} (${variation})`
}

/** Included items on a deal. Prices on those rows are ignored. */
export function dealContents(source) {
  if (!source) return []
  const ready = Array.isArray(source.dealLines) ? source.dealLines : null
  const rows = ready?.length ? ready : (source.dealItems || [])
  return rows.map((row) => {
    const qty = Math.max(1, Number(row.qty ?? row.quantity) || 1)
    const variation = row.variation?.name || (typeof row.variation === 'string' ? row.variation : '')
    const base = String(row.label || row.name || '').trim()
    if (!base) return null
    const label = variation && !base.includes(`(${variation})`) ? `${base} (${variation})` : base
    return { qty, label }
  }).filter(Boolean)
}

/** Human order label — never a Mongo ObjectId / UUID. */
export function orderLabel(order) {
  const number = String(order?.orderNumber || '').trim()
  if (number && !/^[a-f\d]{24}$/i.test(number) && !/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(number)) {
    return number
  }
  if (order?.createdAt) {
    const parts = zonedParts(order.createdAt)
    if (parts) return `Order ${parts.hour}${parts.minute}`
  }
  return 'Order'
}

export function itemsLabel(order, limit = 3) {
  const items = order?.items || []
  if (!items.length) return 'No items'
  const shown = items.slice(0, limit).map((item) => `${item.qty}× ${item.name}`).join(', ')
  const extra = items.length - limit
  return extra > 0 ? `${shown} +${extra} more` : shown
}

export function typeLabel(type) {
  const labels = {
    DINE_IN: 'Dine In',
    TAKE_AWAY: 'Take Away',
    DELIVERY: 'Delivery',
    FOOD_PANDA: 'Foodpanda',
    FOODPANDA: 'Foodpanda',
    BITES: 'Bites',
    BITE: 'Bites',
    'dine-in': 'Dine In',
    takeaway: 'Take Away',
    delivery: 'Delivery',
    foodpanda: 'Foodpanda',
    bite: 'Bites',
  }
  return labels[type] || labels[String(type || '').toUpperCase().replace(/[\s-]+/g, '_')] || type
}

export function prepLabel(status) {
  const labels = {
    new: 'Received',
    received: 'Received',
    preparing: 'Preparing',
    ready: 'Ready',
    dispatched: 'Dispatched',
    cancelled: 'Cancelled',
    PENDING: 'Received',
    RECEIVED: 'Received',
    PREPARING: 'Preparing',
    READY: 'Ready',
    DISPATCHED: 'Dispatched',
    CANCELLED: 'Cancelled',
  }
  return labels[status] || status
}
