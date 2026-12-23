import { LayoutGrid } from 'lucide-react'
import { usePos } from '../../context/PosContext'
import { itemFallbackLogo } from '../BranchLogo'
import FoodImage from '../ui/FoodImage'

export default function CategoryRail({ active, onChange }) {
  const { categories, products, user, branchId, branches } = usePos()
  const logo = itemFallbackLogo(user, { branchId, branches })

  return (
    <>
      <aside className="hidden h-full w-[92px] shrink-0 flex-col gap-1 overflow-y-auto bg-[#1F2937] py-2 xl:flex">
        {categories.map((category) => (
          <RailButton
            key={category.id}
            category={category}
            products={products}
            active={active === category.id}
            onClick={() => onChange(category.id)}
            logo={logo}
          />
        ))}
      </aside>
      <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 py-3 xl:hidden">
        {categories.map((category) => {
          const count = category.id === 'all' ? products.length : products.filter((item) => item.category === category.id).length
          const selected = active === category.id
          return (
            <button
              key={category.id}
              type="button"
              onClick={() => onChange(category.id)}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold ${selected ? 'bg-orange-500 text-white' : 'bg-surface text-ink'}`}
            >
              {category.name}
              <span className={`ml-2 inline-grid h-5 min-w-5 place-items-center rounded-full px-1 text-[10px] font-bold ${selected ? 'bg-white text-orange-500' : 'bg-brand text-white'}`}>{count}</span>
            </button>
          )
        })}
      </div>
    </>
  )
}

function RailButton({ category, products, active, onClick, logo }) {
  const count = category.id === 'all' ? products.length : products.filter((item) => item.category === category.id).length
  return (
    <button type="button" onClick={onClick} className={`relative mx-2 flex flex-col items-center gap-1 rounded-3xl px-2 py-2.5 ${active ? 'bg-white/10' : 'hover:bg-white/5'}`}>
      {active && <span className="absolute bottom-4 left-0 top-4 w-1 rounded-full bg-orange-500" />}
      {category.id === 'all' ? (
        <span className="grid h-10 w-10 place-items-center rounded-full bg-orange-500 text-white">
          <LayoutGrid size={20} />
        </span>
      ) : (
        <FoodImage
          src={category.image}
          alt={category.name}
          fallbackSrc={logo}
          className="h-10 w-10 rounded-full"
        />
      )}
      <span className="text-[12px] font-bold text-white">{category.name}</span>
      <span className="grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1 text-[10px] font-bold text-white">{count}</span>
    </button>
  )
}
