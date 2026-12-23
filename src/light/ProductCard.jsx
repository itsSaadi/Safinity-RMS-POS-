import { useState } from 'react'
import { usePos } from '../context/PosContext'
import { usePandaSmile } from '../context/PandaSmile'
import { MAIN_LOGO, itemFallbackLogo } from '../components/BranchLogo'
import { money } from './money'

export default function ProductCard({ product, onAdd }) {
  const { user, branchId, branches } = usePos()
  const { hoverItem, leaveItem } = usePandaSmile()
  const logo = itemFallbackLogo(user, { branchId, branches })
  const [failed, setFailed] = useState(false)
  const [logoFailed, setLogoFailed] = useState(false)
  const showImage = product.image && !failed
  const fallbackSrc = !logoFailed && logo ? logo : MAIN_LOGO

  return (
    <button
      type="button"
      disabled={!product.available}
      onClick={() => onAdd(product)}
      onMouseEnter={hoverItem}
      onMouseLeave={leaveItem}
      onFocus={hoverItem}
      onBlur={leaveItem}
      className="flex flex-col rounded-2xl border border-black/[0.04] bg-white p-2.5 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_20px_-6px_rgba(15,23,42,0.18)] transition active:translate-y-px active:shadow-[0_1px_2px_rgba(15,23,42,0.06),0_4px_12px_-4px_rgba(15,23,42,0.16)] disabled:opacity-50"
    >
      <span className="relative block aspect-[4/3] w-full overflow-hidden rounded-xl bg-[#f1f5f9]">
        {showImage ? (
          <img
            src={product.image}
            alt=""
            onError={() => setFailed(true)}
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
        ) : (
          <img
            src={fallbackSrc}
            alt=""
            onError={() => setLogoFailed(true)}
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
        )}
      </span>
      <span className="mt-2 truncate text-[12px] font-semibold leading-tight text-[#0f172a]">{product.name}</span>
      <span className="mt-0.5 truncate text-[11px] font-medium tabular-nums text-[#64748b]">Rs {money(product.price)}</span>
      {!product.available && <span className="mt-0.5 text-[10px] font-medium text-[var(--pos-danger)]">Sold out</span>}
    </button>
  )
}
