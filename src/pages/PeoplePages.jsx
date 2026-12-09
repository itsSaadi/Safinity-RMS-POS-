import { usePos } from '../context/PosContext'
import DeskHeader from '../components/layout/DeskHeader'
import EmptyNote from '../components/EmptyNote'

const statuses = [
  { id: 'free', label: 'Free' },
  { id: 'out', label: 'On delivery' },
]

export default function RidersPage() {
  const { riders, setRiderStatus, orders } = usePos()
  return (
    <div className="h-full overflow-y-auto px-4 py-5 pb-24 md:px-8">
      <DeskHeader kicker="More" title="Riders" />
      {riders.length === 0 ? (
        <EmptyNote emoji="🛵" title="No riders" className="mt-8" />
      ) : (
      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {riders.map((rider) => {
          const jobs = orders.filter((order) => order.rider === rider.name && order.prepStatus !== 'dispatched').length
          const detail = [rider.vehicle, rider.phone].filter(Boolean).join(' · ')
          return (
            <article key={rider.id} className="rounded-2xl bg-surface px-3 py-2.5 shadow-card">
              <div className="flex items-center justify-between gap-2">
                <h2 className="min-w-0 truncate text-sm font-extrabold">{rider.name}</h2>
                <span className="shrink-0 rounded-full bg-soft px-2 py-0.5 text-[10px] font-bold">{jobs} active</span>
              </div>
              {detail && <p className="mt-0.5 truncate text-xs text-muted">{detail}</p>}
              <div className="mt-2 flex gap-1.5">
                {statuses.map((status) => (
                  <button key={status.id} type="button" onClick={() => setRiderStatus(rider.id, status.id)} className={`h-8 flex-1 rounded-xl text-xs font-bold ${rider.status === status.id ? 'bg-brand text-white' : 'bg-soft'}`}>
                    {status.label}
                  </button>
                ))}
              </div>
            </article>
          )
        })}
      </div>
      )}
    </div>
  )
}
