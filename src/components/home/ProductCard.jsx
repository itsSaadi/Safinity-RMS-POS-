import { motion } from 'framer-motion'
import { useState } from 'react'
import { usePos } from '../../context/PosContext'
import { usePandaSmile } from '../../context/PandaSmile'
import { pkr } from '../../utils/format'
import { MAIN_LOGO, itemFallbackLogo } from '../BranchLogo'

export default function ProductCard({ product, onOpen }) {
  const { user, branchId, branches } = usePos()
  const { hoverItem, leaveItem } = usePandaSmile()
  const logo = itemFallbackLogo(user, { branchId, branches })
  const [failed, setFailed] = useState(false)
  const [logoFailed, setLogoFailed] = useState(false)
  const showImage = product.image && !failed
  const fallbackSrc = !logoFailed && logo ? logo : MAIN_LOGO

  return (
    <motion.article
      layout
      whileHover={{ y: -3 }}
      transition={{ duration: 0.18 }}
      className="rounded-2xl border border-black/[0.04] bg-surface shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-8px_rgba(15,23,42,0.2)]"
      onMouseEnter={hoverItem}
      onMouseLeave={leaveItem}
    >
      <button
        type="button"
        onClick={() => product.available && onOpen(product)}
        onFocus={hoverItem}
        onBlur={leaveItem}
        className="flex w-full flex-col p-2.5 text-left disabled:opacity-50"
        disabled={!product.available}
      >
        <span className="relative block aspect-[4/3] w-full overflow-hidden rounded-xl bg-[#f1f5f9]">
          {showImage ? (
            <img
              src={product.image}
              alt={product.name}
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
          {!product.available && (
            <span className="absolute left-1.5 top-1.5 rounded-full bg-ink/80 px-1.5 py-0.5 text-[9px] font-bold text-white">
              Sold out
            </span>
          )}
        </span>
        <span className="mt-2 truncate text-[12px] font-semibold leading-tight text-ink">{product.name}</span>
        <span className="mt-0.5 truncate text-[11px] font-medium tabular-nums text-muted">{pkr(product.price)}</span>
      </button>
    </motion.article>
  )
}
