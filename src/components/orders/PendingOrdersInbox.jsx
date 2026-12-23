import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Inbox, Loader2, X } from 'lucide-react'
import { asList, fetchPendingOrders, mapOrder, reviewPendingOrder } from '../../api'
import { usePos } from '../../context/PosContext'
import { armKitchenPrintWindow, printPlacedOrder } from '../../printing/printOrder'
import { usesQzTray } from '../../printing/printSettings'
import { formatTime, itemsLabel, lineMeta, lineName, orderLabel, pkr, typeLabel } from '../../utils/format'
import { preparePrintWindow } from '../../utils/printInvoice'

const POLL_MS = 8_000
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
  return (
    <PendingOrdersContext.Provider value={value}>
      {children}
      <PendingOrderAlert />
    </PendingOrdersContext.Provider>
  )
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

async function acceptAndPrintKitchen(order, accept, printCtx) {
  let kitchenWin = null
  if (!usesQzTray(printCtx.user)) {
    try {
      kitchenWin = preparePrintWindow()
      armKitchenPrintWindow(kitchenWin)
    } catch (error) {
      return { ok: false, message: error.message || 'Allow pop-ups to print the kitchen slip' }
    }
  }
  const ok = await accept(order.id)
  if (!ok) {
    kitchenWin?.close()
    return { ok: false }
  }
  void printPlacedOrder(order, printCtx)
  return { ok: true }
}

function printContext(pos) {
  return {
    user: pos.user,
    branchLabel: pos.branchLabel,
    restaurant: pos.user?.restaurant || {},
    productById: pos.productById,
    toast: pos.toast,
    branchId: pos.branchId || pos.user?.branch?.id,
    kitchenEnabled: pos.kitchenEnabled,
    printSlips: 'kitchen',
  }
}

function OrderLines({ order }) {
  const items = order.items || []
  if (!items.length) return <p className="text-sm text-[#64748b]">No items</p>
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li key={item.id || `${item.productId}-${item.name}`} className="flex items-start justify-between gap-3 text-sm">
          <div className="min-w-0">
            <p className="font-semibold text-[#0f172a]">{item.qty} × {lineName(item)}</p>
            {lineMeta(item) ? <p className="text-xs text-[#64748b]">{lineMeta(item)}</p> : null}
            {item.instructions ? <p className="text-xs text-[#64748b]">Note: {item.instructions}</p> : null}
          </div>
          <span className="shrink-0 font-semibold tabular-nums">{pkr((Number(item.unitPrice) || 0) * (Number(item.qty) || 0))}</span>
        </li>
      ))}
    </ul>
  )
}

function PendingOrderAlert() {
  const pos = usePos()
  const { allowed, orders, busyId, accept, reject } = usePendingOrders()
  const seenRef = useRef(new Set())
  const primedRef = useRef(false)
  const [alertId, setAlertId] = useState('')
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const [printError, setPrintError] = useState('')

  useEffect(() => {
    if (!allowed) {
      seenRef.current = new Set()
      primedRef.current = false
      setAlertId('')
      return
    }
    const ids = orders.map((order) => order.id)
    if (!primedRef.current) {
      primedRef.current = true
      ids.forEach((id) => seenRef.current.add(id))
      if (orders[0]) setAlertId(orders[0].id)
      return
    }
    const fresh = orders.find((order) => !seenRef.current.has(order.id))
    ids.forEach((id) => seenRef.current.add(id))
    if (fresh) {
      setAlertId(fresh.id)
      setRejecting(false)
      setReason('')
      setPrintError('')
    }
  }, [allowed, orders])

  useEffect(() => {
    if (!alertId) return
    if (orders.some((row) => row.id === alertId)) return
    setAlertId(orders[0]?.id || '')
    setRejecting(false)
    setReason('')
    setPrintError('')
  }, [alertId, orders])

  const order = orders.find((row) => row.id === alertId) || null
  if (!order) return null

  const busy = busyId === order.id
  const close = () => {
    setAlertId('')
    setRejecting(false)
    setReason('')
    setPrintError('')
  }

  const onAccept = async () => {
    setPrintError('')
    const result = await acceptAndPrintKitchen(order, accept, printContext(pos))
    if (result.message) setPrintError(result.message)
  }

  const onReject = async () => {
    await reject(order.id, reason)
  }

  return createPortal(
    <div className="fixed inset-0 z-[95] grid place-items-center bg-[#0f172a]/45 p-4">
      <div role="dialog" aria-modal="true" aria-label="New order" className="flex max-h-[88vh] w-full max-w-[460px] flex-col overflow-hidden rounded-2xl border border-[#d9e4f5] bg-white shadow-[0_18px_40px_-16px_rgba(30,41,59,0.28)]">
        <div className="flex items-start justify-between gap-3 px-5 pb-2 pt-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#64748b]">New order</p>
            <h2 className="mt-1 text-lg font-extrabold text-[#0f172a]">{orderLabel(order)}</h2>
            <p className="mt-0.5 text-xs font-semibold text-[#64748b]">
              {order.source || 'Tab'} · {typeLabel(order.type)}
              {order.table ? ` · ${order.table}` : ''}
              {' · '}
              {formatTime(order.createdAt)}
            </p>
          </div>
          <button type="button" aria-label="Close" onClick={close} className="grid h-9 w-9 place-items-center rounded-full text-[#64748b] hover:bg-[#f1f5f9]">
            <X size={16} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-2">
          <p className="mb-3 text-sm text-[#475569]">
            {order.customer || 'Guest'}
            {order.waiter ? ` · ${order.waiter}` : ''}
          </p>
          <OrderLines order={order} />
          {order.notes ? <p className="mt-3 text-xs text-[#64748b]">Order note: {order.notes}</p> : null}
          <p className="mt-3 flex justify-between border-t border-[#e2e8f0] pt-3 text-sm font-extrabold">
            <span>Total</span>
            <span>{pkr(order.amount)}</span>
          </p>
          {printError ? <p className="mt-2 text-xs font-semibold text-[#b91c1c]">{printError}</p> : null}
          {rejecting ? (
            <textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={2}
              placeholder="Reject reason (required)"
              className="mt-3 w-full rounded-xl border border-[#e2e8f0] bg-white px-2.5 py-1.5 text-sm outline-none focus:border-[#1e293b]"
            />
          ) : null}
        </div>
        <div className="flex gap-2 border-t border-[#e2e8f0] px-5 py-4">
          {rejecting ? (
            <>
              <button type="button" disabled={busy} onClick={() => { setRejecting(false); setReason('') }} className="h-10 flex-1 rounded-xl border border-[#e2e8f0] text-sm font-bold">
                Back
              </button>
              <button type="button" disabled={busy || !reason.trim()} onClick={onReject} className="inline-flex h-10 flex-1 items-center justify-center gap-1 rounded-xl bg-[#dc2626] text-sm font-bold text-white disabled:opacity-50">
                {busy ? <Loader2 size={14} className="animate-spin" /> : <X size={14} />}
                Reject
              </button>
            </>
          ) : (
            <>
              <button type="button" disabled={busy || Boolean(busyId)} onClick={() => setRejecting(true)} className="inline-flex h-10 flex-1 items-center justify-center gap-1 rounded-xl border border-[#fecaca] bg-[#fef2f2] text-sm font-bold text-[#b91c1c] disabled:opacity-50">
                <X size={14} />
                Reject
              </button>
              <button type="button" disabled={busy || Boolean(busyId)} onClick={onAccept} className="inline-flex h-10 flex-1 items-center justify-center gap-1 rounded-xl bg-[#16a34a] text-sm font-bold text-white disabled:opacity-50">
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                Accept
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** Inline accept/reject list for the notifications panel. */
export function PendingOrdersPanel({ className = '' }) {
  const pos = usePos()
  const { allowed, orders, loading, busyId, refresh, accept, reject } = usePendingOrders()
  const [rejectId, setRejectId] = useState('')
  const [reason, setReason] = useState('')
  const [printError, setPrintError] = useState('')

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

      {printError ? <p className="mb-2 text-xs font-semibold text-[#b91c1c]">{printError}</p> : null}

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
                    onClick={async () => {
                      setPrintError('')
                      const result = await acceptAndPrintKitchen(order, accept, printContext(pos))
                      if (result.message) setPrintError(result.message)
                    }}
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
