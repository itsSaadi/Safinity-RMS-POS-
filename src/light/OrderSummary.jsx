import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { channelFromOrderCode } from '../api'
import DeliveryRadius from '../components/DeliveryRadius'
import { cartCharges, usePos } from '../context/PosContext'
import { numericText } from '../utils/format'
import { money } from './money'

const DELIVERY = new Set(['delivery', 'foodpanda', 'bite'])

export default function OrderSummary({ totals, methodLabel, onMethod }) {
  const [open, setOpen] = useState(false)
  const { cart, updateCart, serviceFee, deliveryFee, deliveryCharges, discounts, vouchers } = usePos()
  const discountPreset = discounts.find((row) => row.id === cart.discountId)
  const voucherPreset = vouchers.find((row) => row.id === cart.voucherId)
  const discountLabel = [
    discountPreset?.name,
    voucherPreset?.code || voucherPreset?.name,
  ].filter(Boolean).join(' · ') || 'Discount'
  const channel = channelFromOrderCode(cart.orderType)
  const fees = { serviceFee, deliveryFee, hasTiers: deliveryCharges.length > 0 }
  const deliveryLike = DELIVERY.has(channel)
  const serviceValue = cart.serviceCharge == null || cart.serviceCharge === '' ? '' : cart.serviceCharge
  const deliveryValue = cart.deliveryCharge == null || cart.deliveryCharge === ''
    ? (deliveryLike && !fees.hasTiers ? deliveryFee : '')
    : cart.deliveryCharge
  const { service, delivery } = cartCharges(cart, fees)
  const charges = (totals.taxInclusive ? 0 : totals.tax) + service + delivery
  const taxLabel = totals.taxPercent != null
    ? `${totals.taxInclusive ? 'Tax incl.' : 'Tax'} ${totals.taxPercent}%`
    : (totals.taxInclusive ? 'Tax incl.' : 'Tax')

  return (
    <div className="border-t border-[var(--pos-border)] px-3 py-1.5">
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={() => setOpen((value) => !value)} className="flex h-8 min-w-0 items-center gap-1.5 text-left text-[11px] text-[var(--pos-muted)]">
          <span className="truncate">Subtotal {money(totals.subtotal)} · Charges {money(charges)}</span>
          <ChevronDown size={14} className={`shrink-0 ${open ? 'rotate-180' : ''}`} />
        </button>
        <button type="button" onClick={onMethod} className="h-8 shrink-0 rounded-full border border-[var(--pos-border)] px-3 text-[11px] font-semibold uppercase tracking-wide active:bg-[#eef3fb]">
          {methodLabel}
        </button>
      </div>
      <div className={`mt-1.5 grid gap-1.5 ${deliveryLike ? 'grid-cols-2' : 'grid-cols-1'}`}>
        <ChargeField
          label="Service charges"
          value={serviceValue}
          onChange={(serviceCharge) => updateCart({ serviceCharge })}
        />
        {deliveryLike && (
          fees.hasTiers ? (
            <DeliveryRadius compact />
          ) : (
            <ChargeField
              label="Delivery"
              value={deliveryValue}
              onChange={(deliveryCharge) => updateCart({ deliveryCharge })}
            />
          )
        )}
      </div>
      {open && (
        <div className="mt-2 space-y-1 text-xs text-[var(--pos-muted)]">
          <Row label="Subtotal" value={money(totals.subtotal)} />
          <Row label={discountLabel} value={money(totals.discount)} />
          <Row label="Taxable" value={money(totals.taxable ?? Math.max(0, totals.subtotal - totals.discount))} />
          <Row label={taxLabel} value={money(totals.tax)} />
          <Row label="Service charges" value={money(service)} />
          {deliveryLike && <Row label="Delivery" value={`RS ${money(delivery)}`} />}
          <Row label="Total" value={money(totals.total)} />
        </div>
      )}
    </div>
  )
}

function ChargeField({ label, value, onChange }) {
  return (
    <label className="block text-[11px] font-semibold text-[var(--pos-muted)]">
      {label}
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(numericText(event.target.value))}
        className="mt-0.5 h-7 w-full rounded-lg border border-[var(--pos-border)] bg-white px-2 text-xs font-semibold text-[var(--pos-text)] outline-none focus:border-[var(--pos-accent)]"
      />
    </label>
  )
}

function Row({ label, value }) {
  return (
    <div className="flex justify-between">
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  )
}
