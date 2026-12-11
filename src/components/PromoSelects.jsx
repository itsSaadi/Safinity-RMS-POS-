import { computePromoDiscount, meetsMinOrder, promoLabel, voucherLabel } from '../utils/promos'
import { usePos } from '../context/PosContext'
import { pkr } from '../utils/format'

export default function PromoSelects({ compact = false }) {
  const { cart, updateCart, discounts, vouchers, can } = usePos()
  const canDiscount = can('discount:read')
  const canVoucher = can('voucher:read')
  if (!canDiscount && !canVoucher) return null

  const subtotal = (cart.lines || []).reduce(
    (sum, line) => sum + (Number(line.unitPrice) || 0) * (Number(line.qty) || 0),
    0,
  )
  const selectedDiscount = discounts.find((row) => row.id === cart.discountId) || null
  const selectedVoucher = vouchers.find((row) => row.id === cart.voucherId) || null
  const preview = computePromoDiscount(subtotal, {
    discount: selectedDiscount,
    voucher: selectedVoucher,
  })
  const fieldClass = compact
    ? 'mt-0.5 h-8 w-full rounded-lg border border-[var(--pos-border,#d9e4f5)] bg-white px-2 text-[11px] font-semibold text-[var(--pos-text,#0f172a)] outline-none'
    : 'mt-1 h-11 w-full rounded-2xl border border-line bg-bg px-3 text-sm font-semibold text-ink outline-none'
  const labelClass = compact
    ? 'block text-[11px] font-semibold text-[var(--pos-muted)]'
    : 'block text-[11px] font-bold uppercase tracking-[0.14em] text-muted'

  return (
    <div className={compact ? 'space-y-1.5' : 'space-y-2'}>
      {canDiscount ? (
        <label className={labelClass}>
          Discount
          <select
            value={cart.discountId || ''}
            onChange={(event) => updateCart({ discountId: event.target.value })}
            className={fieldClass}
          >
            <option value="">None</option>
            {discounts.map((row) => {
              const ok = meetsMinOrder(subtotal, row)
              return (
                <option key={row.id} value={row.id} disabled={!ok}>
                  {promoLabel(row)}{!ok ? ` · min ${pkr(row.minOrderAmount)}` : ''}
                </option>
              )
            })}
          </select>
        </label>
      ) : null}

      {canVoucher ? (
        <label className={labelClass}>
          Voucher
          <select
            value={cart.voucherId || ''}
            onChange={(event) => updateCart({ voucherId: event.target.value })}
            className={fieldClass}
          >
            <option value="">None</option>
            {vouchers.map((row) => {
              const ok = meetsMinOrder(subtotal, row)
              return (
                <option key={row.id} value={row.id} disabled={!ok}>
                  {voucherLabel(row)}{!ok ? ` · min ${pkr(row.minOrderAmount)}` : ''}
                </option>
              )
            })}
          </select>
        </label>
      ) : null}

      {(selectedDiscount || selectedVoucher) && preview.totalOff > 0 ? (
        <p className={compact ? 'text-[10px] text-[var(--pos-muted)]' : 'text-xs text-muted'}>
          {[
            selectedDiscount ? selectedDiscount.name : '',
            selectedVoucher ? (selectedVoucher.code || selectedVoucher.name) : '',
          ].filter(Boolean).join(' · ')}
          {' · '}
          −{pkr(preview.totalOff)}
        </p>
      ) : null}
    </div>
  )
}
