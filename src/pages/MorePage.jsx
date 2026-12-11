import { Link } from 'react-router-dom'
import { ArrowLeft, BarChart3, Bike, Landmark, Printer, Receipt, Settings, Wallet } from 'lucide-react'
import { isCashier } from '../api'
import { usePos } from '../context/PosContext'
import { orderLabel, pkr } from '../utils/format'

const tiles = [
  { to: '/history', title: 'History', copy: 'Earlier tickets', icon: Receipt, permission: 'order:read' },
  { to: '/riders', title: 'Riders', copy: 'Who is out', icon: Bike, permission: 'rider:read' },
  { to: '/stats', title: 'Stats', copy: 'Sales and menu', icon: BarChart3, permission: 'report:read' },
  { to: '/expenses', title: 'Expenses', copy: 'Costs in a date range', icon: Wallet, permission: 'expense:read' },
  { to: '/cash', title: 'Cash closing', copy: 'Count the drawer', icon: Landmark, permission: 'cash_closing:read' },
  { to: '/devices', title: 'Printer settings', copy: 'Printers for this branch', icon: Printer, permission: 'branch:read' },
  { to: '/settings', title: 'Layout', copy: 'Classic or light', icon: Settings },
]

export default function MorePage() {
  const { orders, user, can, shiftRequired, currentShift } = usePos()
  const cashier = isCashier(user)
  const latest = orders[0]
  const links = tiles
    .filter((tile) => {
      if (!shiftRequired && (tile.to === '/expenses' || tile.to === '/cash')) return false
      return !tile.permission || can(tile.permission)
    })
    .map((tile) => {
      if (tile.to === '/cash' && shiftRequired) {
        return currentShift
          ? { ...tile, title: 'Close shift', copy: 'Count the drawer and close' }
          : { ...tile, title: 'Open shift', copy: 'Opening balance to start' }
      }
      if (!cashier) return tile
      if (tile.to === '/stats') return { ...tile, copy: 'Today’s sales' }
      if (tile.to === '/expenses') return { ...tile, copy: 'Today’s costs' }
      return tile
    })

  return (
    <div className="h-full overflow-y-auto px-4 py-4 pb-24 md:px-6">
      <div className="flex items-end justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link to="/" aria-label="Back to counter" className="grid h-11 w-11 place-items-center rounded-full border border-[#d9e4f5] bg-white text-[#0f172a]">
            <ArrowLeft size={18} />
          </Link>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-orange-500">Counter</p>
            <h1 className="mt-1 text-xl font-semibold leading-none">More</h1>
          </div>
        </div>
        <p className="text-right text-xs text-muted">
          {orders.length} open
          <span className="mt-0.5 block">{latest ? `${orderLabel(latest)} · ${pkr(latest.amount)}` : 'No ticket yet'}</span>
        </p>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
        {links.map((tile) => (
          <Link
            key={tile.to}
            to={tile.to}
            className="flex min-h-14 items-center gap-2.5 rounded-xl border border-line bg-surface px-3 py-2 active:scale-[0.98]"
          >
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-orange-500/10 text-orange-500">
              <tile.icon size={16} />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">{tile.title}</span>
              <span className="block truncate text-[11px] text-muted">{tile.copy}</span>
            </span>
          </Link>
        ))}
      </div>
    </div>
  )
}
