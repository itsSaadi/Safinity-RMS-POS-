import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronDown, CreditCard, LayoutGrid, Pencil, Rows3, Search } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { channelFromOrderCode, fetchOrdersInRange, isClosedOnToday, isPackedOrder, mapOrder } from '../api'
import { usePos } from '../context/PosContext'
import { formatTime, itemsLabel, localDayEnd, localDayStart, orderLabel, pkr, prepLabel, sameDay, typeLabel } from '../utils/format'
import Badge from '../components/ui/Badge'
import DealLines from '../components/ui/DealLines'
import OrderDrawer from '../components/orders/OrderDrawer'
import PrintInvoiceMenu from '../components/orders/PrintInvoiceMenu'

const payments = ['all', 'paid', 'unpaid', 'partial']
const todayPreps = ['all', 'received', 'preparing', 'dispatched', 'cancelled']
const historyPreps = ['all', 'received', 'preparing', 'dispatched', 'cancelled']
const statusOptions = [
  { id: 'received', label: 'Received' },
  { id: 'preparing', label: 'Preparing' },
  { id: 'dispatched', label: 'Dispatched' },
]

function flowStatus(status) {
  const key = String(status || '').toLowerCase()
  if (key === 'preparing' || key === 'ready') return 'preparing'
  if (key === 'dispatched') return 'dispatched'
  if (key === 'cancelled') return 'cancelled'
  return 'received'
}

const statusTone = {
  new: {
    header: 'bg-[#ffedd5] text-[#9a3412]',
    footer: 'bg-[#fff7ed]',
    select: 'border-[#fdba74] bg-[#ffedd5] text-[#9a3412]',
  },
  preparing: {
    header: 'bg-[#fef3c7] text-[#92400e]',
    footer: 'bg-[#fffbeb]',
    select: 'border-[#fcd34d] bg-[#fde68a] text-[#92400e]',
  },
  ready: {
    header: 'bg-[#dcfce7] text-[#166534]',
    footer: 'bg-[#f0fdf4]',
    select: 'border-[#86efac] bg-[#bbf7d0] text-[#166534]',
  },
  dispatched: {
    header: 'bg-[#e7e5e4] text-[#44403c]',
    footer: 'bg-[#f5f5f4]',
    select: 'border-[#d6d3d1] bg-[#e7e5e4] text-[#44403c]',
  },
  received: {
    header: 'bg-[#ffedd5] text-[#9a3412]',
    footer: 'bg-[#fff7ed]',
    select: 'border-[#fdba74] bg-[#ffedd5] text-[#9a3412]',
  },
  cancelled: {
    header: 'bg-[#fee2e2] text-[#991b1b]',
    footer: 'bg-[#fef2f2]',
    select: 'border-[#fca5a5] bg-[#fecaca] text-[#991b1b]',
  },
}

function toneFor(status) {
  return statusTone[flowStatus(status)] || statusTone.dispatched
}

function startOfLocalDayIso(value) {
  return localDayStart(value).toISOString()
}

function endOfLocalDayIso(value) {
  return localDayEnd(value).toISOString()
}

export default function OrdersPage({ source = 'today' }) {
  const { orders, history, orderTypes, loadOrders, ordersLoading, branchId, user, setPrepStatus, startCollect, startEditOrder, canEditOrder, offline } = usePos()
  const navigate = useNavigate()
  const readOnly = source === 'history'
  const preps = readOnly ? historyPreps : todayPreps
  const [mode, setMode] = useState('cards')
  const [query, setQuery] = useState('')
  const [type, setType] = useState('all')
  const [payment, setPayment] = useState('all')
  const [prep, setPrep] = useState('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [ranged, setRanged] = useState(null)
  const [rangeLoading, setRangeLoading] = useState(false)
  const [rangeError, setRangeError] = useState('')
  const [active, setActive] = useState(null)
  const pool = useMemo(() => {
    if (readOnly) return ranged ?? history
    const open = orders.filter((order) => !isClosedOnToday(order))
    if (!offline) return open
    const seen = new Set(open.map((order) => order.id))
    const packed = history.filter((order) => (
      !seen.has(order.id) && isPackedOrder(order) && sameDay(order.createdAt, Date.now())
    ))
    return [...open, ...packed].sort((a, b) => b.createdAt - a.createdAt)
  }, [readOnly, ranged, history, orders, offline])

  useEffect(() => {
    if (!readOnly) return undefined
    if (!from && !to) {
      setRanged(null)
      setRangeError('')
      setRangeLoading(false)
      return undefined
    }
    const start = from || to
    const end = to || from
    if (start > end) {
      setRanged([])
      setRangeError('Start date is after the end date')
      setRangeLoading(false)
      return undefined
    }
    if (!branchId) return undefined
    let cancelled = false
    setRangeLoading(true)
    setRangeError('')
    const timer = window.setTimeout(async () => {
      try {
        const rows = await fetchOrdersInRange({
          branchId,
          restaurantId: user?.restaurantId || user?.restaurant?.id,
          from: startOfLocalDayIso(start),
          to: endOfLocalDayIso(end),
        })
        if (cancelled) return
        setRanged(rows.map((row) => mapOrder(row)).filter(Boolean))
      } catch (error) {
        if (cancelled) return
        setRanged([])
        setRangeError(error.message || 'Could not load that date range')
      } finally {
        if (!cancelled) setRangeLoading(false)
      }
    }, 250)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [readOnly, branchId, from, to, user])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return pool.filter((order) => {
      const itemText = (order.items || []).map((item) => item.name).join(' ')
      const text = `${orderLabel(order)} ${order.customer} ${order.waiter} ${order.table} ${order.phone} ${itemText}`.toLowerCase()
      if (q && !text.includes(q)) return false
      if (type !== 'all' && order.type !== type && channelFromOrderCode(order.type) !== channelFromOrderCode(type)) return false
      if (payment !== 'all' && order.paymentStatus !== payment) return false
      if (prep !== 'all' && flowStatus(order.prepStatus) !== prep) return false
      if (!readOnly && !sameDay(order.createdAt, new Date())) return false
      if (readOnly && (from || to)) {
        const start = localDayStart(from || to)
        const end = localDayEnd(to || from)
        const created = new Date(order.createdAt)
        if (created < start || created > end) return false
      }
      return true
    })
  }, [pool, query, type, payment, prep, from, to, readOnly])

  const setStatus = (order, next) => {
    if (readOnly || !next || flowStatus(next) === flowStatus(order.prepStatus)) return
    setPrepStatus(order.id, next)
  }

  const pay = (order) => {
    if (readOnly) return
    startCollect(order.id)
    navigate('/')
  }

  const edit = (order) => {
    if (readOnly) return
    if (!canEditOrder(order)) return
    if (startEditOrder(order)) navigate('/')
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden px-4 py-4 md:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {/* <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-orange-500">{readOnly ? 'Browse only' : 'Live service'}</p> */}
          {/* <h1 className="font-display text-2xl leading-none">{readOnly ? 'Order history' : 'Today’s orders'}</h1> */}
          {(ordersLoading || rangeLoading) && <p className="mt-1 text-xs font-bold text-muted">Syncing…</p>}
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => loadOrders(undefined, undefined, { force: true }).catch(() => {})} className="h-10 rounded-full bg-surface px-4 text-sm font-bold shadow-card">
            Refresh
          </button>
          <div className="flex rounded-full bg-surface p-1 shadow-card">
            <button type="button" onClick={() => setMode('cards')} className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold ${mode === 'cards' ? 'bg-ink text-white' : ''}`}><LayoutGrid size={15} /> Cards</button>
            <button type="button" onClick={() => setMode('table')} className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold ${mode === 'table' ? 'bg-ink text-white' : ''}`}><Rows3 size={15} /> Table</button>
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ticket, guest, waiter, table, or item" className="h-11 w-full rounded-full border border-line bg-surface pl-10 pr-3 text-sm font-semibold outline-none" />
        </div>
        {readOnly && (
          <div className="flex items-center gap-1.5">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-muted">
              From
              <input type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} className="h-11 rounded-full border border-line bg-surface px-3 text-sm font-semibold text-ink" />
            </label>
            <label className="flex items-center gap-1.5 text-xs font-semibold text-muted">
              To
              <input type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} className="h-11 rounded-full border border-line bg-surface px-3 text-sm font-semibold text-ink" />
            </label>
            {(from || to) && (
              <button type="button" onClick={() => { setFrom(''); setTo('') }} className="h-11 rounded-full px-3 text-sm font-bold text-[#1e293b]">
                Clear
              </button>
            )}
          </div>
        )}
        <select value={type} onChange={(event) => setType(event.target.value)} className="h-11 rounded-full border border-line bg-surface px-3 text-sm font-semibold">
          <option value="all">All types</option>
          {orderTypes.map((item) => <option key={item.code} value={item.code}>{item.label}</option>)}
        </select>
        <select value={payment} onChange={(event) => setPayment(event.target.value)} className="h-11 rounded-full border border-line bg-surface px-3 text-sm font-semibold">
          {payments.map((item) => <option key={item} value={item}>{item === 'all' ? 'All payments' : item}</option>)}
        </select>
        <select value={prep} onChange={(event) => setPrep(event.target.value)} className="h-11 rounded-full border border-line bg-surface px-3 text-sm font-semibold">
          {preps.map((item) => <option key={item} value={item}>{item === 'all' ? 'All statuses' : prepLabel(item)}</option>)}
        </select>
      </div>

      <div className="mt-4 min-h-0 flex-1 overflow-y-auto pb-20">
        {filtered.length === 0 && (
          <div className="rounded-[28px] bg-surface px-6 py-16 text-center">
            <p className="font-display text-3xl">No tickets here</p>
            <p className="text-sm text-muted">{rangeError || (readOnly ? 'Try a different date range.' : 'Change the filters or take a new order.')}</p>
          </div>
        )}
        {mode === 'cards' ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            <AnimatePresence>
              {filtered.map((order) => (
                <OrderCard
                  key={order.id}
                  order={order}
                  readOnly={readOnly}
                  canEdit={!readOnly && canEditOrder(order)}
                  onOpen={() => setActive(order)}
                  onStatus={(next) => setStatus(order, next)}
                  onPay={() => pay(order)}
                  onEdit={() => edit(order)}
                />
              ))}
            </AnimatePresence>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-[28px] bg-surface">
            <table className="data-grid min-w-[980px]">
              <thead className="text-[11px] uppercase tracking-wide text-muted">
                <tr>
                  {(readOnly
                    ? ['Ticket', 'Items', 'Guest', 'Waiter', 'Time', 'Type', 'Amount', 'Payment', 'Prep']
                    : ['Ticket', 'Items', 'Guest', 'Waiter', 'Time', 'Type', 'Amount', 'Payment', 'Prep', 'Actions']
                  ).map((head) => (
                    <th key={head} className="px-4 py-3 font-bold">{head}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((order) => {
                  const canPay = !readOnly && order.paymentStatus !== 'paid' && order.prepStatus !== 'cancelled'
                  const showEdit = !readOnly && canEditOrder(order)
                  return (
                    <tr key={order.id}>
                      <td className="px-4 py-3">
                        <button type="button" onClick={() => setActive(order)} className="text-left font-extrabold hover:text-orange-500">
                          {orderLabel(order)}
                        </button>
                      </td>
                      <td className="max-w-[220px] px-4 py-3 text-muted">{itemsLabel(order)}</td>
                      <td className="px-4 py-3">{order.customer || 'Walk-in'}</td>
                      <td className="px-4 py-3">{order.waiter || '—'}</td>
                      <td className="px-4 py-3">{formatTime(order.createdAt)}</td>
                      <td className="px-4 py-3">{typeLabel(order.type)}</td>
                      <td className="px-4 py-3 font-bold">{pkr(order.amount)}</td>
                      <td className="px-4 py-3"><Badge tone={order.paymentStatus}>{order.paymentStatus}</Badge></td>
                      <td className="px-4 py-3"><Badge tone={order.prepStatus}>{prepLabel(order.prepStatus)}</Badge></td>
                      {!readOnly && (
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {order.prepStatus !== 'cancelled' && (
                              <select
                                value={flowStatus(order.prepStatus)}
                                onChange={(event) => setStatus(order, event.target.value)}
                                className={`h-9 rounded-xl border px-2 text-xs font-bold ${toneFor(order.prepStatus).select}`}
                              >
                                {statusOptions.map((item) => (
                                  <option key={item.id} value={item.id}>{item.label}</option>
                                ))}
                              </select>
                            )}
                            {canPay && (
                              <button type="button" aria-label="Take payment" onClick={() => pay(order)} className="grid h-9 w-9 place-items-center rounded-xl bg-[#dcfce7] text-[#166534]">
                                <CreditCard size={14} />
                              </button>
                            )}
                            <PrintInvoiceMenu order={order} buttonClassName="grid h-9 w-9 place-items-center rounded-xl bg-[#e0f2fe] text-[#0369a1]" />
                            {showEdit && (
                              <button type="button" aria-label="Edit order" onClick={() => edit(order)} className="grid h-9 w-9 place-items-center rounded-xl bg-[#fff4d6] text-[#b45309]">
                                <Pencil size={14} />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <AnimatePresence>
        {active && (
          <OrderDrawer
            order={pool.find((item) => item.id === active.id) || active}
            readOnly={readOnly}
            onClose={() => setActive(null)}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

function OrderCard({ order, onOpen, onStatus, onPay, onEdit, readOnly, canEdit }) {
  const { productById } = usePos()
  const canPay = !readOnly && order.paymentStatus !== 'paid' && order.prepStatus !== 'cancelled'
  const items = order.items || []
  const tone = toneFor(order.prepStatus)

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex h-[248px] flex-col overflow-hidden rounded-2xl bg-surface text-left shadow-card"
    >
      <button type="button" onClick={onOpen} className={`w-full shrink-0 px-3 py-2.5 text-left ${tone.header}`}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-base font-extrabold leading-none">{orderLabel(order)}</p>
            <p className="mt-1 truncate text-sm font-semibold opacity-80">{order.customer || 'Walk-in'}</p>
            {order.waiter ? <p className="mt-0.5 truncate text-xs font-semibold opacity-75">{order.waiter}</p> : null}
          </div>
          <p className="shrink-0 text-sm font-extrabold">{pkr(order.amount)}</p>
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${order.paymentStatus === 'paid' ? 'bg-[#16a34a] text-white' : 'bg-white/70'}`}>{order.paymentStatus}</span>
          <span className="rounded-full bg-white/70 px-2 py-0.5 text-[10px] font-bold uppercase">{prepLabel(order.prepStatus)}</span>
          <span className="rounded-full bg-white/70 px-2 py-0.5 text-[10px] font-bold uppercase">{typeLabel(order.type)}</span>
        </div>
      </button>

      <div
        onClick={onOpen}
        className="min-h-0 flex-1 cursor-pointer overflow-y-auto overscroll-contain scroll-smooth px-3 py-2 text-left [scrollbar-width:thin]"
      >
        <ul className="list-disc space-y-1.5 pl-4 marker:text-stone-400">
          {items.map((item) => (
            <li key={item.id} className="text-xs font-semibold text-ink">
              <p>
                {item.qty} × {item.name}
                {lineMetaShort(item) ? <span className="font-medium text-muted"> · {lineMetaShort(item)}</span> : null}
              </p>
              <DealLines source={productById(item.productId) || item} className="mt-0.5 list-disc space-y-0.5 pl-4 text-[11px] font-medium text-muted marker:text-stone-300" />
            </li>
          ))}
          {!items.length && <li className="text-xs text-muted list-none -ml-4">No items</li>}
        </ul>
      </div>
      <p className="shrink-0 truncate px-3 pb-2 text-[11px] text-muted">
        {formatTime(order.createdAt)} · {order.table || order.externalRef || 'Counter'}
        {(order.offline || order.pendingSync) ? ' · waiting to send' : ''}
        {order.syncError ? ` · ${order.syncError}` : ''}
        {order.balance > 0 ? ` · due ${pkr(order.balance)}` : ''}
      </p>

      {!readOnly && order.prepStatus !== 'cancelled' && (
        <div className={`flex items-center justify-between gap-2 px-2 py-2 ${tone.footer}`}>
          <label className="relative inline-flex min-w-0 flex-1">
            <select
              value={flowStatus(order.prepStatus)}
              onChange={(event) => onStatus(event.target.value)}
              className={`h-10 w-full appearance-none rounded-xl border pl-3 pr-8 text-xs font-bold shadow-sm outline-none ${tone.select}`}
              aria-label="Change status"
            >
              {statusOptions.map((item) => (
                <option key={item.id} value={item.id}>{item.label}</option>
              ))}
            </select>
            <ChevronDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 opacity-70" />
          </label>
          <div className="flex shrink-0 items-center gap-1.5">
            {canPay && (
              <button type="button" aria-label="Take payment" onClick={onPay} className="grid h-10 w-10 place-items-center rounded-xl bg-[#16a34a] text-white shadow-sm">
                <CreditCard size={16} />
              </button>
            )}
            <PrintInvoiceMenu order={order} buttonClassName="grid h-10 w-10 place-items-center rounded-xl bg-[#e0f2fe] text-[#0369a1] shadow-sm" />
            {canEdit && (
              <button type="button" aria-label="Edit order" onClick={onEdit} className="grid h-10 w-10 place-items-center rounded-xl bg-[#fff4d6] text-[#b45309] shadow-sm">
                <Pencil size={16} />
              </button>
            )}
          </div>
        </div>
      )}
    </motion.article>
  )
}

function lineMetaShort(item) {
  return [item.variation, ...(item.choices || [])].filter(Boolean).join(', ')
}
