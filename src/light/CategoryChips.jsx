import { useState } from 'react'
import { LayoutGrid } from 'lucide-react'
import { categoryCovers } from '../data/catalog'
import { usePos } from '../context/PosContext'
import { branchLogoUrl } from '../components/BranchLogo'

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
    <img
      src={src}
      alt=""
      onError={() => setFailed(true)}
      className="h-5 w-5 rounded-full bg-white object-cover"
    />
  )
}

export default function CategoryChips({ active, onChange }) {
  const { categories, user } = usePos()
  const logo = branchLogoUrl(user)

  return (
    <div className="no-scrollbar flex gap-1.5 overflow-x-auto py-0.5">
      {categories.map((category) => {
        const selected = active === category.id
        const cover = category.image || categoryCovers[category.id]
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
          </button>
        )
      })}
    </div>
  )
}
