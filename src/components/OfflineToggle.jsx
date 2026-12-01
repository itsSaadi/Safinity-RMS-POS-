import { Wifi, WifiOff } from 'lucide-react'
import { usePos } from '../context/PosContext'

export default function OfflineToggle({ compact = false }) {
  const { offline, syncing, offlineQueue, orderPatches, toggleOffline } = usePos()
  const count = offlineQueue.length + (orderPatches?.length || 0)
  const label = syncing ? 'Sending' : offline ? 'Offline' : 'Online'
  return (
    <button
      type="button"
      onClick={() => toggleOffline()}
      aria-pressed={offline}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border font-semibold ${compact ? 'h-9 px-3 text-xs' : 'h-12 px-3 text-sm'} ${offline ? 'border-[#fcd34d] bg-[#fff4d6] text-[#92400e]' : 'border-[var(--pos-border,#e5e7eb)] bg-white/80 text-[var(--pos-text,#111827)]'}`}
    >
      {offline ? <WifiOff size={compact ? 14 : 15} /> : <Wifi size={compact ? 14 : 15} />}
      <span>{label}</span>
      {count > 0 && (
        <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[#b45309] px-1 text-[10px] font-bold text-white">
          {count}
        </span>
      )}
    </button>
  )
}

export function OfflineBar() {
  const { offline, networkOnline, offlineQueue, orderPatches, syncing, toggleOffline, retrySync } = usePos()
  const count = offlineQueue.length + (orderPatches?.length || 0)
  if (!offline && !count && !syncing) return null
  const waiting = `${count} order${count === 1 ? '' : 's'}`
  const text = syncing
    ? `Sending saved orders${count ? ` · ${waiting} left` : ''}…`
    : !networkOnline
      ? (count ? `No connection. ${waiting} will send when you are back online.` : 'No connection. New orders stay on this device.')
      : (count ? `Offline mode is on. ${waiting} waiting to send.` : 'Offline mode is on. New orders stay on this device.')
  return (
    <div className="flex shrink-0 items-center justify-between gap-3 bg-[#fff4d6] px-4 py-2 text-sm font-semibold text-[#92400e]">
      <p className="min-w-0 truncate">{text}</p>
      <button
        type="button"
        onClick={() => (offline ? toggleOffline() : retrySync())}
        className="shrink-0 rounded-full bg-white px-3 py-1 text-xs font-bold text-[#92400e]"
      >
        {syncing ? 'Sending…' : offline ? (networkOnline ? 'Go online' : 'Retry') : 'Send now'}
      </button>
    </div>
  )
}
