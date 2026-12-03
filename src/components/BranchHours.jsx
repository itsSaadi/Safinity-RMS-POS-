import { useEffect, useState } from 'react'
import { Clock, Moon } from 'lucide-react'
import { usePos } from '../context/PosContext'
import { readBranchGate } from '../utils/branchHours'

export function useBranchGate() {
  const { user } = usePos()
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 20000)
    return () => window.clearInterval(id)
  }, [])

  return readBranchGate(user?.branch, now)
}

export function readBranchHours(user, now = new Date()) {
  const gate = readBranchGate(user?.branch, now)
  if (!gate.known) return null
  const businessDate = String(user?.branch?.businessDay?.businessDate || '')
  return {
    name: gate.name,
    open: gate.openLabel,
    close: gate.closeLabel,
    closed: gate.closed,
    known: true,
    serviceDay: prettyDay(businessDate),
    opensAt: gate.opensAt,
    opensWhen: gate.opensWhen,
  }
}

function prettyDay(ymd) {
  const [year, month, day] = String(ymd || '').split('-').map(Number)
  if (!year || !month || !day) return ''
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  })
}

function Status({ closed, known }) {
  if (!known) return null
  return (
    <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] ${closed ? 'bg-[#fff1f2] text-[#be123c]' : 'bg-[#ecfdf5] text-[#047857]'}`}>
      {closed ? 'Closed' : 'Open now'}
    </span>
  )
}

export function BranchClosed({ gate, className = '' }) {
  if (!gate?.closed) return null
  return (
    <div className={`grid min-h-0 flex-1 place-items-center px-4 py-8 ${className}`.trim()}>
      <div className="w-full max-w-md rounded-3xl border border-[#fecdd3] bg-white px-6 py-8 text-center text-[#0f172a] shadow-[0_24px_50px_-28px_rgba(190,18,60,0.45)]">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-3xl bg-[#fff1f2] text-[#be123c]">
          <Moon size={28} />
        </span>
        <p className="mt-4 text-[11px] font-bold uppercase tracking-[0.16em] text-[#be123c]">Branch closed</p>
        <h2 className="mt-1 text-2xl font-semibold leading-tight">
          {gate.name || 'This branch'} is closed
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[#64748b]">Orders start again when the branch opens.</p>
        <div className="mt-5 rounded-2xl bg-[#ecfdf5] px-4 py-4">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#047857]">
            Opens {gate.opensWhen ? gate.opensWhen.toLowerCase() : 'next'}
          </p>
          <p className="mt-1 text-3xl font-semibold tabular-nums text-[#0f172a]">{gate.opensAt}</p>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 text-left">
          <div className="rounded-2xl bg-[#f8fafc] px-3 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#64748b]">Opens</p>
            <p className="mt-0.5 text-sm font-semibold tabular-nums">{gate.openLabel}</p>
          </div>
          <div className="rounded-2xl bg-[#f8fafc] px-3 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#64748b]">Closes</p>
            <p className="mt-0.5 text-sm font-semibold tabular-nums">{gate.closeLabel}</p>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function BranchHours({ variant = 'pill', size = 'md', className = '' }) {
  const { user } = usePos()
  const gate = useBranchGate()
  const hours = gate.known ? readBranchHours(user) : null
  if (!hours) return null

  if (variant === 'card') {
    return (
      <section className={`rounded-2xl border border-[#e2e8f0] bg-white p-3 text-[#0f172a] ${className}`.trim()}>
        <div className="flex items-center justify-between gap-3">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#64748b]">Branch hours</p>
          <Status closed={hours.closed} known={hours.known} />
        </div>
        {hours.name && <p className="mt-1 truncate text-sm font-semibold">{hours.name}</p>}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-[#ecfdf5] px-3 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#047857]">Opens</p>
            <p className="mt-0.5 text-lg font-semibold tabular-nums">{hours.open || '—'}</p>
          </div>
          <div className="rounded-2xl bg-[#fff7ed] px-3 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#c2410c]">Closes</p>
            <p className="mt-0.5 text-lg font-semibold tabular-nums">{hours.close || '—'}</p>
          </div>
        </div>
        {hours.closed && hours.opensAt && (
          <p className="mt-2 text-[11px] font-semibold text-[#be123c]">
            Opens {hours.opensWhen ? hours.opensWhen.toLowerCase() : 'next'} at {hours.opensAt}
          </p>
        )}
        {hours.serviceDay && (
          <p className="mt-2 text-[11px] text-[#64748b]">Service day · {hours.serviceDay}</p>
        )}
      </section>
    )
  }

  const compact = size === 'sm' || size === 'dense'
  const closed = hours.known && hours.closed
  return (
    <div
      className={`shrink-0 items-center rounded-full border border-[#d9e4f5] bg-white/95 ${compact ? 'h-9 gap-1.5 pl-1 pr-2.5' : 'h-12 gap-2 pl-1.5 pr-3'} ${size === 'sm' ? 'hidden lg:inline-flex' : 'hidden md:inline-flex'}`}
      title={`${hours.name ? `${hours.name} · ` : ''}${hours.open} to ${hours.close}`}
    >
      <span className={`grid place-items-center rounded-full ${compact ? 'h-7 w-7' : 'h-9 w-9'} ${closed ? 'bg-[#fff1f2] text-[#be123c]' : 'bg-[#ecfdf5] text-[#047857]'}`}>
        <Clock size={compact ? 13 : 15} />
      </span>
      <span className="leading-tight">
        <span className={`block font-bold uppercase tracking-[0.12em] ${compact ? 'text-[9px]' : 'text-[10px]'} ${closed ? 'text-[#be123c]' : 'text-[#047857]'}`}>
          {hours.known ? (hours.closed ? 'Closed' : 'Open') : 'Hours'}
        </span>
        <span className={`block font-semibold tabular-nums text-[#0f172a] ${compact ? 'text-[11px]' : 'text-xs'}`}>
          {hours.open} – {hours.close}
        </span>
      </span>
    </div>
  )
}
