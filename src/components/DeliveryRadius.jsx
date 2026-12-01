import { channelFromOrderCode } from '../api'
import { usePos } from '../context/PosContext'

const DELIVERY = new Set(['delivery', 'foodpanda', 'bite'])

export default function DeliveryRadius({ className = '' }) {
  const { cart, orderChannel, deliveryCharges, pickDeliveryTier } = usePos()
  const channel = orderChannel || channelFromOrderCode(cart.orderType)
  if (!DELIVERY.has(channel) || !deliveryCharges.length) return null

  return (
    <label className={`block text-[11px] font-semibold text-[var(--pos-muted,#6b7280)] ${className}`}>
      Delivery
      <select
        value={cart.deliveryRadiusChargeId || ''}
        onChange={(event) => {
          const tier = deliveryCharges.find((row) => String(row.id) === event.target.value)
          if (tier) pickDeliveryTier(tier)
        }}
        className="mt-1 h-11 w-full rounded-lg border border-[var(--pos-border,#e5e7eb)] bg-white px-2 text-sm font-semibold normal-case tracking-normal text-[var(--pos-text,#111827)] outline-none"
      >
        <option value="">Select delivery charge</option>
        {deliveryCharges.map((tier) => (
          <option key={tier.id} value={tier.id}>
            {tier.label} · RS {Number(tier.charge).toLocaleString('en-PK')}
          </option>
        ))}
      </select>
    </label>
  )
}
