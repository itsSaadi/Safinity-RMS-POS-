import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronDown, CreditCard, LayoutGrid, Pencil, Rows3, Search } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { channelFromOrderCode, fetchOrdersInRange, isBranchManager, isClosedOnToday, isPackedOrder, mapOrder } from '../api'
import { usePos } from '../context/PosContext'
import { formatTime, itemsLabel, localDayEnd, localDayStart, localYmd, orderLabel, pkr, prepLabel, sameDay, typeLabel } from '../utils/format'
import Badge from '../components/ui/Badge'
import DealLines from '../components/ui/DealLines'
import EmptyNote from '../components/EmptyNote'
import OrderDrawer from '../components/orders/OrderDrawer'
import PrintInvoiceMenu from '../components/orders/PrintInvoiceMenu'
import ModuleLoader from '../components/ui/ModuleLoader'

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
    dot: 'bg-[#f59e0b]',
  },
  preparing: {
    header: 'bg-[#fef3c7] text-[#92400e]',
    footer: 'bg-[#fffbeb]',
    select: 'border-[#fcd34d] bg-[#fde68a] text-[#92400e]',
    dot: 'bg-[#f59e0b]',
  },
  ready: {
    header: 'bg-[#dcfce7] text-[#166534]',
    footer: 'bg-[#f0fdf4]',
    select: 'border-[#86efac] bg-[#bbf7d0] text-[#166534]',
    dot: 'bg-[#16a34a]',
  },
  dispatched: {
    header: 'bg-[#e7e5e4] text-[#44403c]',
    footer: 'bg-[#f5f5f4]',
    select: 'border-[#d6d3d1] bg-[#e7e5e4] text-[#44403c]',
    dot: 'bg-[#a8a29e]',
  },
  received: {
    header: 'bg-[#ffedd5] text-[#9a3412]',
    footer: 'bg-[#fff7ed]',
    select: 'border-[#fdba74] bg-[#ffedd5] text-[#9a3412]',
    dot: 'bg-[#f59e0b]',
  },
  cancelled: {
    header: 'bg-[#fee2e2] text-[#991b1b]',
    footer: 'bg-[#fef2f2]',
    select: 'border-[#fca5a5] bg-[#fecaca] text-[#991b1b]',
    dot: 'bg-[#ef4444]',
  },
}

function FilterRule() {
  return <span className="mx-2 h-7 w-1 shrink-0 rounded-full bg-[#64748b]" aria-hidden="true" />
}

function FilterChip({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex h-7 shrink-0 items-center rounded-full px-2.5 text-[10px] font-bold uppercase leading-none tracking-wide ${active ? 'bg-brand text-white' : 'border border-[#e2e8f0] bg-white text-[#334155]'}`}
    >
      {children}
    </button>
  )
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
  const { orders, history, orderTypes, loadOrders, ordersLoading, branchId, user, setPrepStatus, startCollect, startEditOrder, canEditOrder, offline, kitchenEnabled } = usePos()
  const navigate = useNavigate()
  const readOnly = source === 'history'
  const deskActions = readOnly && isBranchManager(user)
  const preps = kitchenEnabled
    ? (readOnly ? historyPreps : todayPreps)
    : ['all', 'dispatched', 'cancelled']
  const flowOptions = kitchenEnabled
    ? statusOptions
    : statusOptions.filter((item) => item.id === 'dispatched')
  const [mode, setMode] = useState('cards')
  const [query, setQuery] = useState('')
  const [type, setType] = useState('all')
  const [payment, setPayment] = useState('all')
  const [prep, setPrep] = useState('all')
  const today = localYmd()
  const [from, setFrom] = useState(() => (source === 'history' ? today : ''))
  const [to, setTo] = useState(() => (source === 'history' ? today : ''))
  const [ranged, setRanged] = useState(null)
  const [rangeLoading, setRangeLoading] = useState(false)
  const [rangeError, setRangeError] = useState('')
  const [active, setActive] = useState(null)
  const pool = useMemo(() => {
    if (readOnly) {
      const sourceRows = ranged ?? []
      const fresh = new Map(history.map((order) => [order.id, order]))
      return sourceRows.map((order) => fresh.get(order.id) || order)
    }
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
    const start = from || to || today
    const end = to || from || today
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
  }, [readOnly, branchId, from, to, user, today])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return pool.filter((order) => {
      const itemText = (order.items || []).map((item) => item.name).join(' ')
      const text = `${orderLabel(order)} ${order.customer} ${order.waiter} ${order.table} ${order.phone} ${itemText}`.toLowerCase()
      if (q && !text.includes(q)) return false
      if (type !== 'all' && order.type !== type && channelFromOrderCode(order.type) !== channelFromOrderCode(type)) return false
      if (payment !== 'all' && order.paymentStatus !== payment) return false
      if (prep !== 'all' && flowStatus(order.prepStatus) !== prep) return false
      // Today keeps unpaid carry-over after day close — do not hide by calendar date.
      if (readOnly) {
        const start = localDayStart(from || to || today)
        const end = localDayEnd(to || from || today)
        const created = new Date(order.createdAt)
        if (created < start || created > end) return false
      }
      return true
    })
  }, [pool, query, type, payment, prep, from, to, readOnly, today])

  const setStatus = (order, next) => {
    if ((readOnly && !deskActions) || !next || flowStatus(next) === flowStatus(order.prepStatus)) return
    setPrepStatus(order.id, next)
  }

  const pay = (order) => {
    if (readOnly && !deskActions) return
    startCollect(order.id, order)
    navigate('/')
  }

  const edit = (order) => {
    if (readOnly) return
    if (!canEditOrder(order)) return
    if (startEditOrder(order)) navigate('/')
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden px-4 py-4 md:px-6">
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#94a3b8]" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Order number, guest, waiter, table, or item" className="h-10 w-full rounded-full border border-[#e2e8f0] bg-white pl-9 pr-3 text-sm font-semibold text-[#0f172a] outline-none" />
        </div>
        {(ordersLoading || rangeLoading) && <ModuleLoader variant="inline" className="shrink-0" label="Syncing orders" />}
        <button type="button" onClick={() => loadOrders(undefined, undefined, { force: true }).catch(() => {})} className="h-10 shrink-0 rounded-full border border-[#e2e8f0] bg-white px-4 text-sm font-bold text-[#0f172a]">
          Refresh
        </button>
        <div className="flex h-10 shrink-0 items-center rounded-full border border-[#e2e8f0] bg-white p-1">
          <button type="button" aria-label="Cards" onClick={() => setMode('cards')} className={`grid h-8 w-8 place-items-center rounded-full ${mode === 'cards' ? 'bg-brand text-white' : 'text-[#64748b]'}`}>
            <LayoutGrid size={15} />
          </button>
          <button type="button" aria-label="Table" onClick={() => setMode('table')} className={`grid h-8 w-8 place-items-center rounded-full ${mode === 'table' ? 'bg-brand text-white' : 'text-[#64748b]'}`}>
            <Rows3 size={15} />
          </button>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1.5">
        {readOnly && (
          <>
            <div className="flex h-7 items-center gap-1.5">
              <input type="date" aria-label="From" value={from || today} max={to || undefined} onChange={(event) => setFrom(event.target.value)} className="h-7 rounded-full border border-[#e2e8f0] bg-white px-2.5 text-[11px] font-bold text-[#334155]" />
              <input type="date" aria-label="To" value={to || today} min={from || undefined} onChange={(event) => setTo(event.target.value)} className="h-7 rounded-full border border-[#e2e8f0] bg-white px-2.5 text-[11px] font-bold text-[#334155]" />
              {(from !== today || to !== today) && (
                <button type="button" onClick={() => { setFrom(today); setTo(today) }} className="h-7 rounded-full px-2 text-[10px] font-bold uppercase tracking-wide text-[#64748b]">
                  Today
                </button>
              )}
            </div>
            <FilterRule />
          </>
        )}
        <div className="flex h-7 items-center gap-1">
          <FilterChip active={type === 'all'} onClick={() => setType('all')}>All</FilterChip>
          {orderTypes.map((item) => (
            <FilterChip
              key={item.code}
              active={type === item.code}
              onClick={() => setType(type === item.code ? 'all' : item.code)}
            >
              {item.label}
            </FilterChip>
          ))}
        </div>
        {readOnly && (
          <>
            <FilterRule />
            <div className="flex h-7 items-center gap-1">
              {payments.map((item) => (
                <FilterChip
                  key={item}
                  active={payment === item}
                  onClick={() => setPayment(payment === item && item !== 'all' ? 'all' : item)}
                >
                  {item === 'all' ? 'All' : item}
                </FilterChip>
              ))}
            </div>
            <FilterRule />
            <div className="flex h-7 items-center gap-1">
              {preps.map((item) => (
                <FilterChip
                  key={item}
                  active={prep === item}
                  onClick={() => setPrep(prep === item && item !== 'all' ? 'all' : item)}
                >
                  {item === 'all' ? 'All' : prepLabel(item)}
                </FilterChip>
              ))}
            </div>
          </>
        )}
      </div>

      <div className="mt-4 min-h-0 flex-1 overflow-y-auto pb-20">
        {filtered.length === 0 && (
          (ordersLoading || rangeLoading)
            ? <ModuleLoader variant="panel" size="md" label="Loading orders" />
            : <EmptyNote emoji="🧾" title={rangeError || 'No orders'} />
        )}
        {mode === 'cards' ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            <AnimatePresence>
              {filtered.map((order) => (
                <OrderCard
                  key={order.id}
                  order={order}
                  readOnly={readOnly}
                  deskActions={deskActions}
                  kitchenEnabled={kitchenEnabled}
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
                  {['Order number', 'Items', 'Guest', 'Table', 'Waiter', 'Time', 'Type', 'Amount', 'Payment', 'Prep', 'Actions'].map((head) => (
                    <th key={head} className="px-4 py-3 font-bold">{head}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((order) => {
                  const canAct = !readOnly || deskActions
                  const canPay = canAct && order.paymentStatus !== 'paid' && order.prepStatus !== 'cancelled'
                  const showEdit = !readOnly && canEditOrder(order)
                  const unpaid = !readOnly && order.paymentStatus !== 'paid' && order.prepStatus !== 'cancelled'
                  return (
                    <tr key={order.id} className={unpaid ? 'bg-[#fff5f5]' : undefined}>
                      <td className="px-4 py-3">
                        <button type="button" onClick={() => setActive(order)} className={`text-left font-extrabold hover:text-orange-500 ${unpaid ? 'text-[#991b1b]' : ''}`}>
                          {orderLabel(order)}
                        </button>
                      </td>
                      <td className="max-w-[220px] px-4 py-3 text-muted">{(order.items || []).length ? itemsLabel(order) : 'N/A'}</td>
                      <td className="px-4 py-3">{order.customer || <span className="text-muted">N/A</span>}</td>
                      <td className="px-4 py-3">{order.table ? <span className="inline-flex items-center gap-1.5 font-extrabold"><TableMark />{order.table}</span> : <span className="text-muted">N/A</span>}</td>
                      <td className="px-4 py-3">{order.waiter ? <span className="font-extrabold">{order.waiter}</span> : <span className="text-muted">N/A</span>}</td>
                      <td className="px-4 py-3">{formatTime(order.createdAt)}</td>
                      <td className="px-4 py-3">{typeLabel(order.type)}</td>
                      <td className={`px-4 py-3 font-bold ${unpaid ? 'text-[#991b1b]' : ''}`}>{pkr(order.amount)}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1">
                          <Badge tone={order.paymentStatus}>{order.paymentStatus}</Badge>
                          {order.isOngoing && !readOnly ? (
                            <span className="rounded-full bg-[#fff7ed] px-2 py-0.5 text-[10px] font-bold uppercase text-[#c2410c]">
                              {order.ongoingLabel || 'Ongoing order'}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3"><Badge tone={order.prepStatus}>{prepLabel(order.prepStatus)}</Badge></td>
                      <td className="px-4 py-3">
                        {!canAct ? (
                          <PrintInvoiceMenu order={order} buttonClassName="grid h-9 w-9 place-items-center rounded-xl bg-[#e0f2fe] text-[#0369a1]" />
                        ) : (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {kitchenEnabled && order.prepStatus !== 'cancelled' && (
                              <select
                                value={flowStatus(order.prepStatus)}
                                onChange={(event) => setStatus(order, event.target.value)}
                                className={`h-9 rounded-xl border px-2 text-xs font-bold ${toneFor(order.prepStatus).select}`}
                              >
                                {flowOptions.map((item) => (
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
                        )}
                      </td>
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
            deskActions={deskActions}
            kitchenEnabled={kitchenEnabled}
            onStatus={(next) => setStatus(pool.find((item) => item.id === active.id) || active, next)}
            onClose={() => setActive(null)}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

function OrderCard({ order, onOpen, onStatus, onPay, onEdit, readOnly, deskActions, canEdit, kitchenEnabled = true }) {
  const { productById } = usePos()
  const canAct = !readOnly || deskActions
  const canPay = canAct && order.paymentStatus !== 'paid' && order.prepStatus !== 'cancelled'
  const unpaid = order.paymentStatus !== 'paid' && order.prepStatus !== 'cancelled'
  const items = order.items || []
  const tone = toneFor(order.prepStatus)
  const headerClass = !readOnly && unpaid
    ? 'bg-[#fee2e2] text-[#991b1b]'
    : tone.header

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className={`flex h-[200px] flex-col overflow-hidden rounded-2xl text-left shadow-card ${!readOnly && unpaid ? 'bg-[#fff5f5] ring-1 ring-[#fecaca]' : 'bg-surface'}`}
    >
      <button type="button" onClick={onOpen} className={`w-full shrink-0 px-3 py-2 text-left ${headerClass}`}>
        <div className="flex items-center justify-between gap-3">
          <p className="min-w-0 truncate text-sm font-extrabold leading-none">{orderLabel(order)}</p>
          <p className="shrink-0 text-sm font-extrabold leading-none">{pkr(order.amount)}</p>
        </div>
        <div className="mt-1.5 flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap gap-1">
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${order.paymentStatus === 'paid' ? 'bg-[#16a34a] text-white' : 'bg-[#dc2626] text-white'}`}>{order.paymentStatus}</span>
            {order.isOngoing && !readOnly ? (
              <span className="rounded-full bg-[#fff7ed] px-2 py-0.5 text-[10px] font-bold uppercase text-[#c2410c]">
                {order.ongoingLabel || 'Ongoing order'}
              </span>
            ) : null}
            {!canAct ? <span className="rounded-full bg-white/70 px-2 py-0.5 text-[10px] font-bold uppercase">{prepLabel(order.prepStatus)}</span> : null}
            <span className="rounded-full bg-white/70 px-2 py-0.5 text-[10px] font-bold uppercase">{typeLabel(order.type)}</span>
            {order.source ? <span className="rounded-full bg-white/70 px-2 py-0.5 text-[10px] font-bold uppercase">{order.source}</span> : null}
          </div>
          {(order.table || order.waiter) && (
            <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] font-extrabold leading-none">
              {order.table ? (
                <>
                  <TableMark />
                  <span>{order.table}</span>
                </>
              ) : null}
              {order.waiter ? <span>{order.waiter}</span> : null}
            </span>
          )}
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
          {!items.length && <li className="text-xs text-muted list-none -ml-4">🍽️ No items</li>}
        </ul>
      </div>
      <p className="shrink-0 truncate px-3 pb-2 text-[11px] text-muted">
        {formatTime(order.createdAt)}{order.externalRef ? ` · ${order.externalRef}` : ''}
        {(order.offline || order.pendingSync) ? ' · waiting to send' : ''}
        {order.syncError ? ` · ${order.syncError}` : ''}
      </p>

      {!canAct ? (
        <div className="flex items-center justify-end border-t border-[#e8eef6] bg-white px-2 py-1.5">
          <PrintInvoiceMenu order={order} buttonClassName="grid h-8 w-8 place-items-center rounded-full border border-[#bae6fd] bg-[#f0f9ff] text-[#0369a1]" />
        </div>
      ) : order.prepStatus !== 'cancelled' && (
        <div className="flex items-center justify-between gap-2 border-t border-[#e8eef6] bg-white px-2 py-1.5">
          {kitchenEnabled ? (
            <label className="relative inline-flex min-w-0 flex-1">
              <span className={`pointer-events-none absolute left-2.5 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full ${tone.dot}`} />
              <select
                value={flowStatus(order.prepStatus)}
                onChange={(event) => onStatus(event.target.value)}
                className="h-8 w-full appearance-none rounded-full border border-[#e2e8f0] bg-white pl-6 pr-7 text-xs font-semibold text-[#0f172a] outline-none"
                aria-label="Change status"
              >
                {statusOptions.map((item) => (
                  <option key={item.id} value={item.id}>{item.label}</option>
                ))}
              </select>
              <ChevronDown size={13} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[#64748b]" />
            </label>
          ) : (
            <span className="min-w-0 flex-1 truncate px-1 text-xs font-semibold text-[#64748b]">
              {prepLabel(order.prepStatus)}
            </span>
          )}
          <div className="flex shrink-0 items-center gap-1">
            {canPay && (
              <button type="button" aria-label="Take payment" onClick={onPay} className="grid h-8 w-8 place-items-center rounded-full border border-[#bbf7d0] bg-[#f0fdf4] text-[#15803d]">
                <CreditCard size={14} />
              </button>
            )}
            <PrintInvoiceMenu order={order} buttonClassName="grid h-8 w-8 place-items-center rounded-full border border-[#bae6fd] bg-[#f0f9ff] text-[#0369a1]" />
            {canEdit && (
              <button type="button" aria-label="Edit order" onClick={onEdit} className="grid h-8 w-8 place-items-center rounded-full border border-[#fde68a] bg-[#fffbeb] text-[#b45309]">
                <Pencil size={14} />
              </button>
            )}
          </div>
        </div>
      )}
    </motion.article>
  )
}

function TableMark() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" className="shrink-0">
      <rect x="1.2" y="4.2" width="13.6" height="3.2" rx="1" fill="currentColor" />
      <path d="M3.2 7.4v5.2M12.8 7.4v5.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

function lineMetaShort(item) {
  return [item.variation, ...(item.choices || [])].filter(Boolean).join(', ')
}
