import { Wifi, WifiOff } from 'lucide-react'
import { usePos } from '../context/PosContext'
import { BusySpinner } from './ui/ModuleLoader'

export default function OfflineToggle({ compact = false, joined = false }) {
  const { offline, syncing, offlineQueue, orderPatches, toggleOffline } = usePos()
  const count = offlineQueue.length + (orderPatches?.length || 0)
  const label = offline ? 'Offline' : 'Online'
  const size = compact || joined ? 'h-8 px-3 text-xs' : 'h-12 px-3 text-sm'
  const tone = offline
    ? joined
      ? 'bg-[#fff4d6] text-[#92400e]'
      : 'border border-[#fcd34d] bg-[#fff4d6] text-[#92400e]'
    : joined
      ? 'text-[var(--pos-text,#111827)] active:bg-white'
      : 'border border-[var(--pos-border,#e5e7eb)] bg-white/80 text-[var(--pos-text,#111827)]'
  return (
    <button
      type="button"
      onClick={() => toggleOffline()}
      aria-pressed={offline}
      aria-busy={syncing || undefined}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full font-semibold ${size} ${tone}`}
    >
      {syncing ? <BusySpinner tone="slate" /> : offline ? <WifiOff size={compact ? 14 : 15} /> : <Wifi size={compact ? 14 : 15} />}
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
  const text = !networkOnline
    ? (count ? `No connection. ${waiting} will send when you are back online.` : 'No connection. New orders stay on this device.')
    : (count ? `Offline mode is on. ${waiting} waiting to send.` : 'Offline mode is on. New orders stay on this device.')
  return (
    <div className="flex shrink-0 items-center justify-between gap-3 bg-[#fff4d6] px-4 py-2 text-sm font-semibold text-[#92400e]">
      <div className="flex min-w-0 items-center gap-2">
        {syncing ? <BusySpinner tone="slate" /> : null}
        <p className="min-w-0 truncate">{syncing ? (count ? `${waiting} left` : 'Syncing') : text}</p>
      </div>
      <button
        type="button"
        onClick={() => (offline ? toggleOffline() : retrySync())}
        disabled={syncing}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold text-[#92400e] disabled:opacity-60"
      >
        {syncing ? <BusySpinner tone="slate" /> : null}
        {offline ? (networkOnline ? 'Go online' : 'Retry') : 'Send now'}
      </button>
    </div>
  )
}
