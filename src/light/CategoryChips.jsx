import { useMemo, useState } from 'react'
import { LayoutGrid } from 'lucide-react'
import { usePos } from '../context/PosContext'
import { itemFallbackLogo } from '../components/BranchLogo'

function CategoryThumb({ cover, logo, selected }) {
  const [failed, setFailed] = useState(false)
  const src = !failed && cover ? cover : logo

  if (!cover && !logo) {
    return (
      <span className={`grid h-5 w-5 place-items-center rounded-full ${selected ? 'bg-white/15' : 'bg-[#eef3fb]'}`}>
        <LayoutGrid size={12} />
      </span>
    )
  }

  return (
    <span className={`inline-grid h-5 w-5 shrink-0 overflow-hidden rounded-full ${selected ? 'bg-white/15' : 'bg-[#eef3fb]'}`}>
      <img
        src={src}
        alt=""
        onError={() => setFailed(true)}
        className="h-full w-full object-cover object-center"
      />
    </span>
  )
}

export default function CategoryChips({ active, onChange }) {
  const { categories, products, user, branchId, branches } = usePos()
  const logo = itemFallbackLogo(user, { branchId, branches })
  const counts = useMemo(() => {
    const map = new Map()
    for (const product of products) {
      const key = String(product.category)
      map.set(key, (map.get(key) || 0) + 1)
    }
    return map
  }, [products])

  return (
    <div className="no-scrollbar flex gap-1.5 overflow-x-auto py-0.5">
      {categories.map((category) => {
        const selected = active === category.id
        const cover = category.image || ''
        const count = category.id === 'all' ? products.length : (counts.get(String(category.id)) || 0)
        return (
          <button
            key={category.id}
            type="button"
            onClick={() => onChange(category.id)}
            className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium active:scale-[0.98] ${selected ? 'border-[var(--pos-dark)] bg-[var(--pos-dark)] text-white' : 'border-[var(--pos-border)] bg-white text-[var(--pos-text)]'}`}
          >
            {category.id === 'all' ? (
              <span className={`grid h-5 w-5 place-items-center rounded-full ${selected ? 'bg-white/15' : 'bg-[#eef3fb]'}`}>
                <LayoutGrid size={12} />
              </span>
            ) : (
              <CategoryThumb cover={cover} logo={logo} selected={selected} />
            )}
            {category.name}
            <span
              className={`grid h-5 min-w-5 place-items-center rounded-full px-1 text-[10px] font-bold tabular-nums ${
                selected ? 'bg-white text-[var(--pos-dark)]' : 'bg-[var(--pos-dark)] text-white'
              }`}
            >
              {count}
            </span>
          </button>
        )
      })}
    </div>
  )
}
