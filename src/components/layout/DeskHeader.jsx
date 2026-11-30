import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'

export default function DeskHeader({ kicker, title, action, compact = false }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <Link to="/more" className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-[0.14em] text-[#1e293b]">
          <ArrowLeft size={13} /> {kicker}
        </Link>
        <h1 className={compact ? 'mt-1 text-lg font-semibold leading-none' : 'font-display text-2xl leading-none'}>{title}</h1>
      </div>
      {action}
    </div>
  )
}
