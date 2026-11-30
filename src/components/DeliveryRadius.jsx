import { channelFromOrderCode } from '../api'
import { numericText } from '../utils/format'
import { usePos } from '../context/PosContext'

const DELIVERY = new Set(['delivery', 'foodpanda', 'bite'])

export default function DeliveryRadius({ className = '' }) {
  const { cart, updateCart, orderChannel, deliveryCharges, pickDeliveryTier, quoteDelivery } = usePos()
  const channel = orderChannel || channelFromOrderCode(cart.orderType)
  if (!DELIVERY.has(channel) || !deliveryCharges.length) return null

  const quote = () => {
    const distance = cart.deliveryDistanceKm
    const hasDistance = distance !== '' && distance != null
    if (hasDistance) {
      quoteDelivery({ distanceKm: distance })
      return
    }
    quoteDelivery({ lat: cart.addressLat, lng: cart.addressLng })
  }

  return (
    <div className={className}>
      <p className="text-[11px] font-semibold text-[var(--pos-muted,#6b7280)]">Radius</p>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {deliveryCharges.map((tier) => {
          const active = String(cart.deliveryRadiusChargeId || '') === String(tier.id)
          return (
            <button
              key={tier.id}
              type="button"
              onClick={() => pickDeliveryTier(tier)}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${active ? 'border-[#15803d] bg-[#dcfce7] text-[#166534]' : 'border-[var(--pos-border,#e5e7eb)] bg-white text-[var(--pos-text,#111827)]'}`}
            >
              {tier.label} · {tier.charge}
            </button>
          )
        })}
      </div>
      <div className="mt-2 flex gap-2">
        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder="Distance km"
          value={cart.deliveryDistanceKm ?? ''}
          onChange={(event) => updateCart({ deliveryDistanceKm: numericText(event.target.value) })}
          className="h-9 min-w-0 flex-1 rounded-lg border border-[var(--pos-border,#e5e7eb)] bg-white px-2 text-sm text-[var(--pos-text,#111827)] outline-none"
        />
        <button
          type="button"
          onClick={quote}
          className="h-9 shrink-0 rounded-lg bg-[#1e293b] px-3 text-xs font-semibold text-white"
        >
          Quote
        </button>
      </div>
    </div>
  )
}
