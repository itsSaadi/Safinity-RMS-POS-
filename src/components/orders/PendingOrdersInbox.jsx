import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { Check, Inbox, Loader2, X } from 'lucide-react'
import { asList, fetchPendingOrders, mapOrder, reviewPendingOrder } from '../../api'
import { usePos } from '../../context/PosContext'
import { formatTime, itemsLabel, orderLabel, pkr, typeLabel } from '../../utils/format'

const POLL_MS = 30_000
const RING_MS = 30_000

const PendingOrdersContext = createContext(null)

function audioContext() {
  if (typeof window === 'undefined') return null
  const AC = window.AudioContext || window.webkitAudioContext
  if (!AC) return null
  if (!audioContext.ctx) audioContext.ctx = new AC()
  if (audioContext.ctx.state === 'suspended') audioContext.ctx.resume()
  return audioContext.ctx
}

/** Soft two-tone order chime — quieter than kitchen ready bell. */
export function playPendingRing() {
  const ctx = audioContext()
  if (!ctx) return
  const start = ctx.currentTime + 0.02
  const strike = (at, freq, peak, decay) => {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(freq, at)
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(peak, at + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + decay)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(at)
    osc.stop(at + decay + 0.04)
  }
  strike(start, 660, 0.09, 0.55)
  strike(start + 0.22, 880, 0.07, 0.7)
}

function usePendingOrdersState({ enabled = true } = {}) {
  const { branchId, user, offline, can, loadOrders, toast } = usePos()
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(false)
  const [busyId, setBusyId] = useState('')
  const toastRef = useRef(toast)
  const loadOrdersRef = useRef(loadOrders)
  const lastRingAt = useRef(0)
  toastRef.current = toast
  loadOrdersRef.current = loadOrders

  const userId = user?.id || user?._id || ''
  const restaurantId = user?.restaurantId || user?.restaurant?.id || ''
  const canRead = can('order:read')
  const allowed = enabled && Boolean(branchId) && Boolean(userId) && !offline && canRead

  const refresh = useCallback(async ({ silent = true } = {}) => {
    if (!allowed) {
      setOrders([])
      return []
    }
    if (!silent) setLoading(true)
    try {
      const payload = await fetchPendingOrders({
        branchId,
        restaurantId: restaurantId || undefined,
      })
      const rows = asList(payload).map((row) => mapOrder(row)).filter(Boolean)
      setOrders(rows)
      return rows
    } catch (error) {
      if (!silent) toastRef.current(error.message || 'Could not load pending orders', 'bad')
      return []
    } finally {
      if (!silent) setLoading(false)
    }
  }, [allowed, branchId, restaurantId])

  // Poll every 30s while signed in / online.
  useEffect(() => {
    if (!allowed) {
      setOrders([])
      return undefined
    }
    let alive = true
    let busy = false

    const run = async () => {
      if (!alive || busy) return
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      busy = true
      try {
        await refresh({ silent: true })
      } finally {
        busy = false
      }
    }

    run()
    const timer = window.setInterval(run, POLL_MS)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [allowed, refresh])

  // Gentle ring every 30s while anything is still pending; stops after accept/reject clears the list.
  useEffect(() => {
    if (!orders.length) {
      lastRingAt.current = 0
      return undefined
    }

    const maybeRing = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      const now = Date.now()
      if (lastRingAt.current && now - lastRingAt.current < RING_MS) return
      lastRingAt.current = now
      playPendingRing()
    }

    maybeRing()
    const timer = window.setInterval(maybeRing, RING_MS)
    return () => window.clearInterval(timer)
  }, [orders.length > 0]) // eslint-disable-line react-hooks/exhaustive-deps -- ring while any pending remain

  const review = async (orderId, action, reason = '') => {
    if (!orderId || busyId) return false
    if (action === 'reject' && !String(reason || '').trim()) {
      toastRef.current('Add a reject reason', 'warn')
      return false
    }
    setBusyId(orderId)
    try {
      await reviewPendingOrder(orderId, { action, reason })
      setOrders((current) => current.filter((row) => row.id !== orderId))
      toastRef.current(action === 'accept' ? 'Order accepted' : 'Order rejected')
      if (action === 'accept') {
        await loadOrdersRef.current(undefined, undefined, { force: true, silent: true }).catch(() => {})
      }
      return true
    } catch (error) {
      toastRef.current(error.message || `Could not ${action} order`, 'bad')
      return false
    } finally {
      setBusyId('')
    }
  }

  return {
    allowed,
    orders,
    count: orders.length,
    loading,
    busyId,
    refresh,
    accept: (orderId) => review(orderId, 'accept'),
    reject: (orderId, reason) => review(orderId, 'reject', reason),
  }
}

export function PendingOrdersProvider({ children }) {
  const value = usePendingOrdersState()
  return <PendingOrdersContext.Provider value={value}>{children}</PendingOrdersContext.Provider>
}

export function usePendingOrders() {
  const ctx = useContext(PendingOrdersContext)
  return ctx || {
    allowed: false,
    orders: [],
    count: 0,
    loading: false,
    busyId: '',
    refresh: async () => [],
    accept: async () => false,
    reject: async () => false,
  }
}

/** Inline accept/reject list for the notifications panel. */
export function PendingOrdersPanel({ className = '' }) {
  const { allowed, orders, loading, busyId, refresh, accept, reject } = usePendingOrders()
  const [rejectId, setRejectId] = useState('')
  const [reason, setReason] = useState('')

  if (!allowed) return null

  const submitReject = async () => {
    const ok = await reject(rejectId, reason)
    if (ok) {
      setRejectId('')
      setReason('')
    }
  }

  return (
    <div className={className}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#ea580c]">
          Pending orders{orders.length ? ` · ${orders.length}` : ''}
        </p>
        <button
          type="button"
          onClick={() => refresh({ silent: false })}
          className="text-[11px] font-semibold text-[#64748b] hover:text-[#0f172a]"
        >
          Refresh
        </button>
      </div>

      {loading && !orders.length ? (
        <div className="flex items-center justify-center gap-2 py-6 text-sm text-[#64748b]">
          <Loader2 size={16} className="animate-spin" />
          Loading…
        </div>
      ) : null}

      {!loading && !orders.length ? (
        <div className="rounded-2xl bg-[#f8fafc] px-3 py-5 text-center">
          <Inbox className="mx-auto text-[#94a3b8]" size={18} />
          <p className="mt-1.5 text-sm font-semibold">No pending orders</p>
          <p className="mt-0.5 text-[11px] text-[#64748b]">Tab / Web / Mobile tickets land here.</p>
        </div>
      ) : null}

      <div className="space-y-2">
        {orders.map((order) => {
          const busy = busyId === order.id
          const rejecting = rejectId === order.id
          return (
            <article key={order.id} className="rounded-2xl border border-[#e2e8f0] bg-[#f8fafc] p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-extrabold">{orderLabel(order)}</p>
                  <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#64748b]">
                    {order.source || 'External'} · {typeLabel(order.type)}
                  </p>
                </div>
                <p className="shrink-0 text-sm font-bold tabular-nums">{pkr(order.amount)}</p>
              </div>
              <p className="mt-1 truncate text-xs text-[#475569]">{itemsLabel(order) || 'No items'}</p>
              <p className="mt-0.5 text-[11px] text-[#94a3b8]">
                {order.customer || 'Guest'}
                {order.table ? ` · ${order.table}` : ''}
                {' · '}
                {formatTime(order.createdAt)}
              </p>

              {rejecting ? (
                <div className="mt-2 space-y-2">
                  <textarea
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    rows={2}
                    placeholder="Reject reason (required)"
                    className="w-full rounded-xl border border-[#e2e8f0] bg-white px-2.5 py-1.5 text-sm outline-none focus:border-brand"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => { setRejectId(''); setReason('') }}
                      className="h-8 flex-1 rounded-xl border border-[#e2e8f0] bg-white text-xs font-bold"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={busy || !reason.trim()}
                      onClick={submitReject}
                      className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-xl bg-[#dc2626] text-xs font-bold text-white disabled:opacity-50"
                    >
                      {busy ? <Loader2 size={13} className="animate-spin" /> : <X size={13} />}
                      Reject
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    disabled={busy || Boolean(busyId)}
                    onClick={() => { setRejectId(order.id); setReason('') }}
                    className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-xl border border-[#fecaca] bg-[#fef2f2] text-xs font-bold text-[#b91c1c] disabled:opacity-50"
                  >
                    <X size={13} />
                    Reject
                  </button>
                  <button
                    type="button"
                    disabled={busy || Boolean(busyId)}
                    onClick={() => accept(order.id)}
                    className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-xl bg-[#16a34a] text-xs font-bold text-white disabled:opacity-50"
                  >
                    {busy ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                    Accept
                  </button>
                </div>
              )}
            </article>
          )
        })}
      </div>
    </div>
  )
}

export function PendingBellBadge() {
  const { allowed, count } = usePendingOrders()
  if (!allowed || count < 1) return null
  return (
    <span className="absolute -right-0.5 -top-0.5 grid min-w-[1.1rem] place-items-center rounded-full bg-[#ea580c] px-1 text-[9px] font-bold leading-4 text-white">
      {count > 99 ? '99+' : count}
    </span>
  )
}
