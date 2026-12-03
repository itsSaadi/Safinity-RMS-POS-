import { LayoutGrid } from 'lucide-react'
import { categoryCovers } from '../data/catalog'
import { usePos } from '../context/PosContext'

export default function CategoryChips({ active, onChange }) {
  const { categories } = usePos()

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
            {category.id === 'all' || !cover ? (
              <span className={`grid h-5 w-5 place-items-center rounded-full ${selected ? 'bg-white/15' : 'bg-[#eef3fb]'}`}>
                <LayoutGrid size={12} />
              </span>
            ) : (
              <img src={cover} alt="" className="h-5 w-5 rounded-full object-cover" />
            )}
            {category.name}
          </button>
        )
      })}
    </div>
  )
}
