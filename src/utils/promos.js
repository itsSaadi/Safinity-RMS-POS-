/** Normalize a branch discount / voucher row from login or API. */
export function mapPromo(row) {
  if (!row) return null
  const id = String(row.id || row._id || '')
  if (!id || id === 'undefined') return null
  return {
    id,
    name: String(row.name || '').trim(),
    code: String(row.code || '').trim().toUpperCase(),
    type: String(row.type || 'FIXED').toUpperCase() === 'PERCENT' ? 'PERCENT' : 'FIXED',
    value: Math.max(0, Number(row.value) || 0),
    description: String(row.description || '').trim(),
    minOrderAmount: Math.max(0, Number(row.minOrderAmount) || 0),
    maxDiscountAmount: row.maxDiscountAmount == null || row.maxDiscountAmount === ''
      ? null
      : Math.max(0, Number(row.maxDiscountAmount) || 0),
    usageLimit: row.usageLimit == null || row.usageLimit === '' ? null : Number(row.usageLimit),
    usedCount: Math.max(0, Number(row.usedCount) || 0),
    startsAt: row.startsAt || null,
    endsAt: row.endsAt || null,
    isActive: row.isActive !== false,
    sortOrder: Number(row.sortOrder) || 0,
  }
}

export function mapPromos(rows = []) {
  return (Array.isArray(rows) ? rows : [])
    .map(mapPromo)
    .filter(Boolean)
    .sort((a, b) => (a.sortOrder - b.sortOrder) || a.name.localeCompare(b.name))
}

function amountOff(base, preset) {
  const floor = Math.max(0, Number(base) || 0)
  if (!preset || floor <= 0) return 0
  const type = String(preset.type || '').toUpperCase()
  let off = type === 'PERCENT'
    ? (floor * (Number(preset.value) || 0)) / 100
    : Number(preset.value) || 0
  if (preset.maxDiscountAmount != null) {
    off = Math.min(off, Number(preset.maxDiscountAmount) || 0)
  }
  return Math.min(floor, Math.max(0, Math.round(off * 100) / 100))
}

export function meetsMinOrder(subtotal, preset) {
  if (!preset) return true
  return Math.max(0, Number(subtotal) || 0) >= Math.max(0, Number(preset.minOrderAmount) || 0)
}

export function voucherAvailable(voucher) {
  if (!voucher) return false
  if (voucher.isActive === false) return false
  if (voucher.usageLimit != null && Number(voucher.usedCount) >= Number(voucher.usageLimit)) return false
  const now = Date.now()
  if (voucher.startsAt) {
    const start = new Date(voucher.startsAt).getTime()
    if (Number.isFinite(start) && now < start) return false
  }
  if (voucher.endsAt) {
    const end = new Date(voucher.endsAt).getTime()
    if (Number.isFinite(end) && now > end) return false
  }
  return true
}

/**
 * Stacking: discount on subtotal, then voucher on remaining. Total off ≤ subtotal.
 */
export function computePromoDiscount(subtotal, { discount = null, voucher = null } = {}) {
  const base = Math.max(0, Number(subtotal) || 0)
  let remaining = base
  let discountOff = 0
  let voucherOff = 0

  if (discount && meetsMinOrder(base, discount)) {
    discountOff = amountOff(remaining, discount)
    remaining = Math.max(0, remaining - discountOff)
  }
  if (voucher && voucherAvailable(voucher) && meetsMinOrder(base, voucher)) {
    voucherOff = amountOff(remaining, voucher)
    remaining = Math.max(0, remaining - voucherOff)
  }

  const totalOff = Math.min(base, Math.round((discountOff + voucherOff) * 100) / 100)
  return {
    discountOff,
    voucherOff,
    totalOff,
    discountName: discount?.name || '',
    voucherCode: voucher?.code || '',
    voucherName: voucher?.name || '',
  }
}

export function promoLabel(discount) {
  if (!discount) return ''
  const value = discount.type === 'PERCENT'
    ? `${discount.value}%`
    : `RS ${Math.round(discount.value).toLocaleString('en-PK')}`
  return `${discount.name} · ${value}`
}

export function voucherLabel(voucher) {
  if (!voucher) return ''
  const code = voucher.code || 'VOUCHER'
  const name = voucher.name || code
  return `${code} — ${name}`
}
