import { useState } from 'react'
import { Plus, UtensilsCrossed } from 'lucide-react'
import { money } from './money'

export default function ProductCard({ product, onAdd }) {
  const [failed, setFailed] = useState(false)
  const showImage = product.image && !failed

  return (
    <button
      type="button"
      disabled={!product.available}
      onClick={() => onAdd(product)}
      className="relative flex flex-col overflow-hidden rounded-[var(--pos-radius)] border border-[var(--pos-border)] bg-white text-center shadow-[var(--pos-shadow)] active:scale-[0.98] active:border-[var(--pos-dark)] disabled:opacity-50"
    >
      <span className="relative block aspect-[4/3] w-full overflow-hidden bg-[#eef2f7]">
        {showImage ? (
          <img
            src={product.image}
            alt=""
            onError={() => setFailed(true)}
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
        ) : (
          <span className="grid h-full w-full place-items-center bg-[linear-gradient(145deg,#f8fafc,#e2e8f0)]">
            <UtensilsCrossed className="text-[var(--pos-muted)]" size={28} />
          </span>
        )}
        {product.available ? (
          <span className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-[var(--pos-dark)] text-white shadow">
            <Plus size={15} />
          </span>
        ) : null}
      </span>
      <span className="line-clamp-2 px-1.5 pt-1.5 text-[11px] font-medium leading-4">{product.name}</span>
      <span className="px-1.5 pb-1.5 pt-0.5 text-xs font-bold tabular-nums">{money(product.price)}</span>
      {!product.available && <span className="px-2 pb-2 text-[11px] text-[var(--pos-danger)]">Sold out</span>}
    </button>
  )
}
