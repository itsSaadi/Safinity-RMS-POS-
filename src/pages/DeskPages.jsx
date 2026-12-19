import { useEffect, useMemo, useRef, useState } from 'react'
import { Pencil, Plus, Printer, Trash2 } from 'lucide-react'
import { asList, createExpense, deleteExpense, fetchCashClosingSummary, fetchExpenses, fetchMenuConsumed, fetchSalesReport, fetchShiftCloseSummary, getStoredRead, isCashier, postCashClosing, setCashOpeningFloat, setStoredRead, updateExpense } from '../api'
import { usePos } from '../context/PosContext'
import { APP_TIME_ZONE, localDateOnly, localYmd, numericText, pkr, typeLabel } from '../utils/format'
import { preparePrintWindow, printSalesReport } from '../utils/printInvoice'
import { normalizeSalesSummary } from '../utils/salesSummary'
import DeskHeader from '../components/layout/DeskHeader'
import EmptyNote from '../components/EmptyNote'
import OpenShiftCard from '../components/OpenShiftCard'
import ModuleLoader, { BusySpinner } from '../components/ui/ModuleLoader'

function ymd(date) {
  return localYmd(date)
}

function addDays(ymdValue, days) {
  const [year, month, day] = String(ymdValue).split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day + days))
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(date.getUTCDate()).padStart(2, '0')
  return `${date.getUTCFullYear()}-${mm}-${dd}`
}

function rangeFor(preset) {
  const end = ymd(new Date())
  if (preset === 'week') {
    const weekday = new Intl.DateTimeFormat('en-US', { timeZone: APP_TIME_ZONE, weekday: 'short' }).format(new Date())
    const index = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 }[weekday] ?? 0
    return { from: addDays(end, -index), to: end }
  }
  if (preset === 'month') return { from: `${end.slice(0, 8)}01`, to: end }
  return { from: end, to: end }
}

function DateRange({ preset, from, to, onPreset, onFrom, onTo }) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5">
      {['today', 'week', 'month'].map((id) => (
        <button
          key={id}
          type="button"
          onClick={() => onPreset(id)}
          className={`h-8 rounded-full px-3 text-xs font-semibold capitalize ${preset === id ? 'bg-brand text-white' : 'bg-white text-[#334155]'}`}
        >
          {id === 'today' ? 'Today' : id === 'week' ? 'This week' : 'This month'}
        </button>
      ))}
      <input type="date" value={from} onChange={(event) => onFrom(event.target.value)} className="h-8 rounded-full border border-line bg-white px-2 text-xs font-semibold" />
      <span className="text-xs text-muted">to</span>
      <input type="date" value={to} onChange={(event) => onTo(event.target.value)} className="h-8 rounded-full border border-line bg-white px-2 text-xs font-semibold" />
    </div>
  )
}

function useDateRange(lockedToday = false) {
  const initial = rangeFor('today')
  const [preset, setPreset] = useState('today')
  const [from, setFrom] = useState(initial.from)
  const [to, setTo] = useState(initial.to)
  const choose = (id) => {
    const next = rangeFor(id)
    setPreset(id)
    setFrom(next.from)
    setTo(next.to)
  }
  if (lockedToday) {
    const today = rangeFor('today')
    return {
      preset: 'today',
      from: today.from,
      to: today.to,
      locked: true,
      setFrom: () => {},
      setTo: () => {},
      choose: () => {},
    }
  }
  return {
    preset,
    from,
    to,
    locked: false,
    setFrom: (value) => { setPreset('custom'); setFrom(value) },
    setTo: (value) => { setPreset('custom'); setTo(value) },
    choose,
  }
}

const fieldClass = 'h-9 w-full rounded-xl border border-line bg-white px-2.5 text-sm font-medium text-ink outline-none focus:border-brand'

function reportBusinessDate(sales, menu) {
  return (
    sales?.shift?.businessDate
    || menu?.shift?.businessDate
    || sales?.shift?.businessDateFrom
    || menu?.shift?.businessDateFrom
    || ''
  )
}

function reportBusinessHours(sales, menu) {
  const shift = sales?.shift || menu?.shift
  if (!shift?.openingTime || !shift?.closingTime) return ''
  return `${shift.openingTime}–${shift.closingTime}`
}

export function StatsPage() {
  const { branchId, branchLabel, toast, can, user, currentShift } = usePos()
  const cashier = isCashier(user)
  const [tab, setTab] = useState('menu')
  const [sales, setSales] = useState(null)
  const [menu, setMenu] = useState(null)
  const [loading, setLoading] = useState(false)
  const allowed = can('report:read') || cashier
  const toastRef = useRef(toast)
  toastRef.current = toast

  useEffect(() => {
    if (!branchId || !allowed) return undefined
    const key = `stats:${branchId}|business-day`
    const hit = getStoredRead(key)
    // Show last snapshot immediately, but always refetch on visit / branch change.
    if (hit?.data) {
      setSales(hit.data.sales || null)
      setMenu(hit.data.menu || null)
    } else {
      setSales(null)
      setMenu(null)
    }
    let stop = false
    setLoading(true)
    Promise.all([
      fetchSalesReport({ branchId }),
      fetchMenuConsumed({ branchId }),
    ]).then(([salesPayload, menuPayload]) => {
      if (stop) return
      const next = { sales: salesPayload || null, menu: menuPayload || null }
      setSales(next.sales)
      setMenu(next.menu)
      setStoredRead(key, next)
    }).catch((error) => {
      if (stop) return
      if (!hit?.data) {
        setSales(null)
        setMenu(null)
      }
      toastRef.current(error.message || 'Could not load the report', 'bad')
    }).finally(() => {
      if (!stop) setLoading(false)
    })
    return () => { stop = true }
  }, [branchId, allowed])

  const summary = normalizeSalesSummary(sales?.summary || {})
  const maxDay = Math.max(1, ...(sales?.byDay || []).map((row) => Number(row.sales) || 0))
  const menuRows = tab === 'variations' ? (menu?.variations || []) : (menu?.items || [])
  const businessDate = reportBusinessDate(sales, menu)
  const businessHours = reportBusinessHours(sales, menu)
  const shiftLabel = sales?.shift?.label || menu?.shift?.label || ''

  const printReport = async () => {
    if (!sales) {
      toast(loading ? 'The report is still loading' : 'Nothing to print yet', 'warn')
      return
    }
    let win
    try {
      win = preparePrintWindow('width=800,height=900')
    } catch (error) {
      toast(error.message || 'Allow pop-ups to print the report', 'bad')
      return
    }
    const day = businessDate || localYmd(new Date())
    const expenseKey = `expenses:${branchId}|${day}|${day}`
    const expenseHit = getStoredRead(expenseKey)
    let expenses = expenseHit?.data || []
    if (!expenseHit?.data || Date.now() - expenseHit.savedAt >= 60_000) {
      try {
        const payload = await fetchExpenses({ branchId, from: day, to: day, limit: 200 })
        expenses = asList(payload).map(mapExpense)
        setStoredRead(expenseKey, expenses)
      } catch {
        expenses = expenseHit?.data || []
      }
    }
    try {
      let shiftDetails = sales?.shiftDetails
        || sales?.currentShift
        || (currentShift ? {
          id: currentShift.id || currentShift._id,
          openedByName: currentShift.openedByName || user?.name,
          openedAt: currentShift.openedAt,
          closedAt: currentShift.closedAt,
          openingBalance: currentShift.openingBalance,
          workingHours: currentShift.workingHours,
        } : null)

      let drawer = sales?.drawer || sales?.cashDrawer || sales?.cashClosing || null
      const openShiftId = String(currentShift?.id || currentShift?._id || '')
      if (!drawer && openShiftId) {
        try {
          const closeSummary = await fetchShiftCloseSummary(openShiftId)
          const opening = Number(closeSummary?.openingFloat ?? currentShift?.openingBalance) || 0
          const cashSales = Number(closeSummary?.cashSales) || 0
          const expected = Number(closeSummary?.expected) || 0
          drawer = {
            startingBalance: opening,
            openingFloat: opening,
            cashSales,
            cashExpenses: closeSummary?.cashExpenses,
            systemCash: opening + cashSales,
            expectedClosingCash: expected,
            expected,
          }
          if (closeSummary?.shift) {
            shiftDetails = {
              ...(shiftDetails || {}),
              id: closeSummary.shift.id || closeSummary.shift._id || openShiftId,
              openedByName: closeSummary.shift.openedByName || shiftDetails?.openedByName || user?.name,
              openedAt: closeSummary.shift.openedAt || shiftDetails?.openedAt,
              closedAt: closeSummary.shift.closedAt || shiftDetails?.closedAt,
              openingBalance: opening,
            }
          }
        } catch {
          // Drawer section stays omitted when close-summary is unavailable.
        }
      }

      printSalesReport({
        cashier: user?.name || 'Cashier',
        branch: branchLabel,
        logoUrl: user?.branch?.logoUrl || user?.restaurant?.logoUrl || `${window.location.origin}/main-logo.ribbon.png`,
        from: day,
        to: day,
        summary: normalizeSalesSummary(summary),
        expenses,
        items: menu?.items || sales?.topMenuItems || [],
        payments: sales?.byPaymentType || [],
        byPaymentType: sales?.byPaymentType || [],
        byOrderType: sales?.byOrderType || [],
        bySource: sales?.bySource || sales?.channelSales || [],
        channelSales: sales?.channelSales || [],
        cashOrders: sales?.cashOrders || [],
        cashOrdersSummary: sales?.cashOrdersSummary || null,
        creditOrders: sales?.creditOrders || [],
        tips: sales?.tips || sales?.waiterTips || null,
        wastedItems: sales?.wastedItems || menu?.wastedItems || [],
        returnedItems: sales?.returnedItems || menu?.returnedItems || [],
        drawer,
        shiftDetails,
        foodpandaNote: sales?.foodpandaNote || summary.foodpandaNote || '',
      }, win)
    } catch (error) {
      if (win && !win.closed) win.close()
      toast(error.message || 'Could not print the report', 'bad')
    }
  }

  return (
    <div className="h-full overflow-y-auto px-4 py-4 pb-24 md:px-6">
      <DeskHeader
        compact
        kicker="More"
        title="Stats"
        action={allowed && branchId ? (
          <button type="button" onClick={printReport} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-brand px-3 text-xs font-semibold text-white">
            <Printer size={13} />
            Print report
          </button>
        ) : null}
      />
      {allowed && branchId && (
        <p className="mt-2 text-xs font-semibold text-muted">
          {businessDate
            ? `Business day: ${prettyDay(businessDate)}${businessHours ? ` · ${businessHours}` : ''}${shiftLabel === 'last' ? ' · last closed' : ''}`
            : (loading ? 'Loading business day…' : 'Branch business day')}
        </p>
      )}
      {!branchId && <p className="mt-4 text-sm text-muted">Select a branch first.</p>}
      {branchId && !allowed && <p className="mt-4 text-sm text-muted">This account cannot view reports.</p>}
      {allowed && branchId && (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
            <Metric label="Gross sales" value={pkr(summary.grossSales)} loading={loading && !sales} />
            <Metric label="Expenses" value={pkr(summary.expenses)} loading={loading && !sales} />
            <Metric label="Net sales" value={pkr(summary.netSales)} emphasis loading={loading && !sales} />
            <Metric label="Orders" value={String(summary.orderCount || 0)} hint={summary.collected != null ? `${pkr(summary.collected)} collected` : ''} loading={loading && !sales} />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-1">
            {[
              ['menu', 'Menu'],
              ['variations', 'Variations'],
              ['days', 'By day'],
              ['types', 'Order type'],
              ['payments', 'Payment'],
            ].map(([id, label]) => (
              <button key={id} type="button" onClick={() => setTab(id)} className={`h-8 rounded-full px-3 text-xs font-semibold ${tab === id ? 'bg-brand text-white' : 'bg-white text-[#334155]'}`}>
                {label}
              </button>
            ))}
          </div>
          <section className="mt-2 overflow-hidden rounded-2xl border border-[#e2e8f0] bg-white">
            {tab === 'days' && (
              <DataTable
                loading={loading && !sales}
                empty="No sales"
                emptyEmoji="📅"
                columns={[
                  { key: 'date', label: 'Date', render: (row) => prettyDay(row.date) },
                  { key: 'bar', label: '', render: (row) => <Bar value={row.sales} max={maxDay} /> },
                  { key: 'orders', label: 'Orders', align: 'right', render: (row) => row.orderCount ?? 0 },
                  { key: 'sales', label: 'Sales', align: 'right', render: (row) => pkr(row.sales) },
                ]}
                rows={sales?.byDay || []}
                rowKey={(row) => row.date}
              />
            )}
            {tab === 'types' && (
              <DataTable
                loading={loading && !sales}
                empty="No sales"
                emptyEmoji="🧾"
                columns={[
                  { key: 'name', label: 'Order type', clip: true, render: (row) => typeLabel(row.orderType) },
                  { key: 'orders', label: 'Orders', align: 'right', render: (row) => row.orderCount ?? 0 },
                  { key: 'sales', label: 'Sales', align: 'right', render: (row) => pkr(row.sales) },
                ]}
                rows={sales?.byOrderType || []}
                rowKey={(row) => row.orderType || typeLabel(row.orderType)}
              />
            )}
            {tab === 'payments' && (
              <DataTable
                loading={loading && !sales}
                empty="No payments"
                emptyEmoji="💳"
                columns={[
                  { key: 'name', label: 'Payment', clip: true, render: (row) => row.paymentTypeName || 'Payment' },
                  { key: 'orders', label: 'Orders', align: 'right', render: (row) => row.orderCount ?? 0 },
                  { key: 'amount', label: 'Collected', align: 'right', render: (row) => pkr(row.collected ?? row.sales) },
                ]}
                rows={sales?.byPaymentType || []}
                rowKey={(row) => row.paymentTypeId || row.paymentTypeName}
              />
            )}
            {(tab === 'menu' || tab === 'variations') && (
              <DataTable
                loading={loading && !menu}
                empty="No items"
                emptyEmoji="🍽️"
                caption={menu?.summary ? `${menu.summary.uniqueItems ?? menuRows.length} items · ${menu.summary.totalQuantity ?? 0} sold · ${pkr(menu.summary.totalRevenue)}` : ''}
                columns={tab === 'variations'
                  ? [
                    { key: 'name', label: 'Item', clip: true, render: (row) => row.name },
                    { key: 'variation', label: 'Variation', clip: true, render: (row) => row.variationName || '—' },
                    { key: 'qty', label: 'Qty', align: 'right', render: (row) => row.quantity ?? 0 },
                    { key: 'amount', label: 'Amount', align: 'right', render: (row) => pkr(row.revenue) },
                  ]
                  : [
                    { key: 'name', label: 'Item', clip: true, render: (row) => row.name },
                    { key: 'qty', label: 'Qty', align: 'right', render: (row) => row.quantity ?? 0 },
                    { key: 'amount', label: 'Amount', align: 'right', render: (row) => pkr(row.revenue) },
                  ]}
                rows={menuRows}
                rowKey={(row) => `${row.menuItemId}-${row.variationId || 'base'}`}
              />
            )}
          </section>
        </>
      )}
    </div>
  )
}

function prettyDay(value) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!match) return value || '—'
  return `${match[3]}/${match[2]}/${match[1]}`
}

function Metric({ label, value, hint, emphasis, loading }) {
  return (
    <article className={`flex h-[84px] flex-col justify-between rounded-2xl border px-3.5 py-3 ${emphasis ? 'border-[#bbf7d0] bg-[#f0fdf4]' : 'border-[#e2e8f0] bg-white'}`}>
      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#64748b]">{label}</p>
      {loading ? (
        <ModuleLoader variant="inline" tone="slate" className="justify-start" label={label} />
      ) : (
        <p className={`text-lg font-semibold leading-none tabular-nums ${emphasis ? 'text-[#166534]' : 'text-[#0f172a]'}`}>{value}</p>
      )}
      <p className="h-4 truncate text-[11px] text-[#64748b]">{loading ? '' : hint || ''}</p>
    </article>
  )
}

function Bar({ value, max }) {
  const width = max > 0 ? Math.max(0, Math.min(100, ((Number(value) || 0) / max) * 100)) : 0
  return (
    <span className="block h-1.5 w-full overflow-hidden rounded-full bg-[#f1f5f9]">
      <span className="block h-full rounded-full bg-brand" style={{ width: `${width}%` }} />
    </span>
  )
}

function DataTable({ columns, rows, rowKey, empty, emptyEmoji = '📭', loading, caption }) {
  return (
    <div>
      {caption ? <p className="border-b border-[#eef2f6] px-3.5 py-2 text-[11px] font-medium text-[#64748b]">{caption}</p> : null}
      <div className="overflow-x-auto">
        <table className="data-grid">
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.key} className={column.align === 'right' ? 'num' : ''}>{column.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading && Array.from({ length: 6 }, (_, index) => (
              <tr key={index} className="is-static">
                {columns.map((column) => (
                  <td key={column.key} className={column.align === 'right' ? 'num' : ''}>
                    <span className={`block h-3 animate-pulse rounded-full bg-[#e2e8f0] ${column.align === 'right' ? 'ml-auto w-14' : 'w-28 max-w-full'}`} />
                  </td>
                ))}
              </tr>
            ))}
            {!loading && !rows.length && (
              <tr className="is-static">
                <td colSpan={columns.length}>
                  <EmptyNote emoji={emptyEmoji} title={empty} className="py-8" />
                </td>
              </tr>
            )}
            {!loading && rows.map((row) => (
              <tr key={rowKey(row)}>
                {columns.map((column) => (
                  <td key={column.key} className={column.align === 'right' ? 'num' : column.clip ? 'clip' : ''}>{column.render(row)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

const categories = ['Utilities', 'Kitchen', 'Staff', 'Supplies', 'Repair', 'Other']

export function ExpensesPage() {
  const { branchId, toast, can, user } = usePos()
  const cashier = isCashier(user)
  const range = useDateRange(cashier)
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(false)
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState('Utilities')
  const [amount, setAmount] = useState('')
  const [notes, setNotes] = useState('')
  const [expenseDate, setExpenseDate] = useState(range.to)
  const [editing, setEditing] = useState(null)
  const [formOpen, setFormOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const canCreate = can('expense:create')
  const canUpdate = can('expense:update')
  const canDelete = can('expense:delete')
  const canRead = can('expense:read')

  const load = (force = false) => {
    if (!branchId || !canRead || !range.from || !range.to || range.from > range.to) {
      setRows([])
      return
    }
    const key = `expenses:${branchId}|${range.from}|${range.to}`
    const hit = getStoredRead(key)
    if (!force && hit?.data) {
      setRows(hit.data)
      if (Date.now() - hit.savedAt < 60_000) return
    }
    setLoading(!hit?.data)
    fetchExpenses({ branchId, from: range.from, to: range.to, limit: 200 })
      .then((payload) => {
        const next = asList(payload).map(mapExpense)
        setRows(next)
        setStoredRead(key, next)
      })
      .catch((error) => {
        if (hit?.data) return
        setRows([])
        toast(error.message || 'Could not load expenses', 'bad')
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => { load() }, [branchId, canRead, range.from, range.to])
  useEffect(() => { if (!editing) setExpenseDate(range.to) }, [range.to, editing])

  const total = useMemo(() => rows.reduce((sum, row) => sum + row.amount, 0), [rows])

  const save = async (event) => {
    event.preventDefault()
    const value = Number(amount)
    if (!title.trim()) {
      toast('Add a title', 'warn')
      return
    }
    if (!Number.isFinite(value) || value <= 0) {
      toast('Enter an amount', 'warn')
      return
    }
    setSaving(true)
    try {
      const body = {
        title: title.trim(),
        category: category.trim() || 'Other',
        amount: value,
        notes: notes.trim() || undefined,
        expenseDate: cashier ? range.to : (expenseDate || range.to),
      }
      if (editing) await updateExpense(editing, body)
      else await createExpense({ ...body, branchId })
      setTitle('')
      setAmount('')
      setNotes('')
      setEditing(null)
      setFormOpen(false)
      toast(editing ? 'Expense updated' : 'Expense added')
      load(true)
    } catch (error) {
      toast(error.message || 'Could not save the expense', 'bad')
    } finally {
      setSaving(false)
    }
  }

  const closeForm = () => {
    setFormOpen(false)
    setEditing(null)
    setTitle('')
    setAmount('')
    setNotes('')
    setCategory('Utilities')
    setExpenseDate(range.to)
  }

  const openCreate = () => {
    setEditing(null)
    setTitle('')
    setAmount('')
    setNotes('')
    setCategory('Utilities')
    setExpenseDate(range.to)
    setFormOpen(true)
  }

  const startEdit = (row) => {
    setEditing(row.id)
    setTitle(row.title)
    setCategory(row.category || 'Other')
    setAmount(String(row.amount || ''))
    setNotes(row.notes || '')
    setExpenseDate(row.expenseDate || range.to)
    setFormOpen(true)
  }

  const remove = async (row) => {
    try {
      await deleteExpense(row.id)
      toast('Expense removed')
      load(true)
    } catch (error) {
      toast(error.message || 'Could not remove the expense', 'bad')
    }
  }

  return (
    <div className="h-full overflow-y-auto px-4 py-4 pb-24 md:px-6">
      <DeskHeader
        compact
        kicker="More"
        title="Expenses"
        action={(
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold tabular-nums text-[#0f172a]">{pkr(total)}</span>
            {branchId && canCreate && (
              <button type="button" onClick={openCreate} className="inline-flex h-8 items-center gap-1 rounded-full bg-brand px-3 text-xs font-semibold text-white">
                <Plus size={13} /> New expense
              </button>
            )}
          </div>
        )}
      />
      {cashier ? (
        <p className="mt-2 text-xs font-semibold text-muted">Today</p>
      ) : (
        <DateRange preset={range.preset} from={range.from} to={range.to} onPreset={range.choose} onFrom={range.setFrom} onTo={range.setTo} />
      )}
      {!branchId && <p className="mt-4 text-sm text-muted">Select a branch first.</p>}
      {branchId && !canRead && <p className="mt-4 text-sm text-muted">This account cannot view expenses.</p>}
      {branchId && formOpen && (canCreate || editing) && (
        <form onSubmit={save} className="mt-3 rounded-2xl border border-[#e2e8f0] bg-white p-3">
          <p className="text-sm font-semibold text-[#0f172a]">{editing ? 'Edit expense' : 'New expense'}</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Title" className={fieldClass} required />
            <input value={category} onChange={(event) => setCategory(event.target.value)} list="expense-categories" placeholder="Category" className={fieldClass} />
            <datalist id="expense-categories">
              {categories.map((item) => <option key={item} value={item} />)}
            </datalist>
            <input value={amount} onChange={(event) => setAmount(numericText(event.target.value))} inputMode="decimal" autoComplete="off" placeholder="Amount" className={fieldClass} required />
            {cashier ? null : (
              <input type="date" value={expenseDate} onChange={(event) => setExpenseDate(event.target.value)} className={fieldClass} required />
            )}
            <input value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Notes, optional" className={`${fieldClass} sm:col-span-2 lg:col-span-4`} />
          </div>
          <div className="mt-2 flex justify-end gap-1.5">
            <button type="button" onClick={closeForm} className="h-9 rounded-xl bg-[#f1f5f9] px-3 text-xs font-semibold text-[#334155]">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand px-3 text-xs font-semibold text-white disabled:opacity-60">
              {saving ? <><BusySpinner /> {editing ? 'Update' : 'Save'}</> : (editing ? 'Update' : 'Save')}
            </button>
          </div>
        </form>
      )}
      {branchId && canRead && (
        <section className="mt-3 overflow-hidden rounded-2xl border border-[#e2e8f0] bg-white">
          <DataTable
            loading={loading && !rows.length}
            empty="No expenses"
            emptyEmoji="💸"
            columns={[
              { key: 'date', label: 'Date', render: (row) => prettyDay(row.expenseDate) },
              { key: 'title', label: 'Title', clip: true, render: (row) => row.title },
              { key: 'category', label: 'Category', render: (row) => row.category || '—' },
              { key: 'notes', label: 'Notes', clip: true, render: (row) => row.notes || '—' },
              { key: 'amount', label: 'Amount', align: 'right', render: (row) => pkr(row.amount) },
              ...((canUpdate || canDelete) ? [{
                key: 'actions',
                label: '',
                align: 'right',
                render: (row) => (
                  <span className="inline-flex justify-end gap-1">
                    {canUpdate && (
                      <button type="button" aria-label="Edit expense" onClick={() => startEdit(row)} className="grid h-8 w-8 place-items-center rounded-lg bg-[#fff4d6] text-[#b45309]">
                        <Pencil size={14} />
                      </button>
                    )}
                    {canDelete && (
                      <button type="button" aria-label="Remove expense" onClick={() => remove(row)} className="grid h-8 w-8 place-items-center rounded-lg bg-[#fee2e2] text-[#b91c1c]">
                        <Trash2 size={14} />
                      </button>
                    )}
                  </span>
                ),
              }] : []),
            ]}
            rows={rows}
            rowKey={(row) => row.id}
          />
        </section>
      )}
    </div>
  )
}

function mapExpense(row) {
  return {
    id: String(row.id || row._id),
    title: row.title || 'Expense',
    category: row.category || '',
    amount: Number(row.amount) || 0,
    notes: row.notes || '',
    expenseDate: localDateOnly(row.expenseDate || row.createdAt),
  }
}

const notes = [5000, 1000, 500, 100, 50, 20, 10]
const emptyCounts = () => Object.fromEntries(notes.map((note) => [note, '']))

function DrawerSheet({
  summary,
  closed,
  canCreate,
  counts,
  setCounts,
  notesText,
  setNotesText,
  counted,
  variance,
  tone,
  busy,
  onPost,
  postLabel,
  opening,
  meta,
}) {
  return (
    <div className="mx-auto mt-3 flex w-full max-w-5xl flex-col gap-2">
      <div className="flex items-center gap-2">
        <p className="min-w-0 shrink truncate text-[11px] font-semibold text-[#64748b]">{meta}</p>
        {closed && <span className="shrink-0 rounded-full bg-[#ecfdf5] px-2 py-0.5 text-[10px] font-bold uppercase text-[#047857]">Closed</span>}
        {closed && summary.closing?.postedByName && (
          <span className="ml-auto shrink-0 truncate text-[11px] text-[#94a3b8]">Posted by {summary.closing.postedByName}</span>
        )}
      </div>

      <div className="grid grid-cols-4 gap-2">
        <Stat label="Opening">{opening}</Stat>
        <Stat label="Cash sales" value={pkr(summary.cashSales)} />
        <Stat label="Expenses" value={pkr(summary.cashExpenses)} />
        <Stat label="Expected" value={pkr(summary.expected)} />
      </div>

      <section className="grid grid-cols-2 gap-x-8 rounded-2xl border border-[#e2e8f0] bg-white px-4">
        {[notes.slice(0, 4), notes.slice(4)].map((column) => (
          <div key={column[0]}>
            {column.map((note) => {
              const qty = Number(counts[note]) || 0
              return (
                <label key={note} className="flex items-center gap-3 border-b border-[#f1f5f9] py-1.5 last:border-0">
                  <span className="w-14 shrink-0 text-sm font-bold tabular-nums text-[#0f172a]">{note.toLocaleString('en-PK')}</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    disabled={closed || !canCreate}
                    value={counts[note]}
                    placeholder="0"
                    aria-label={`${note} notes`}
                    onChange={(event) => setCounts((current) => ({ ...current, [note]: numericText(event.target.value, { decimal: false }) }))}
                    className="h-7 w-16 rounded-lg border border-[#e2e8f0] bg-[#f8fafc] text-center text-sm font-semibold text-[#0f172a] outline-none disabled:opacity-60"
                  />
                  <span className="ml-auto text-xs font-semibold tabular-nums text-[#64748b]">{pkr(note * qty)}</span>
                </label>
              )
            })}
          </div>
        ))}
      </section>

      <div className="flex items-center gap-2 rounded-2xl bg-brand px-3 py-2 text-white">
        {!closed ? (
          <input
            value={notesText}
            disabled={!canCreate}
            onChange={(event) => setNotesText(event.target.value)}
            placeholder="Note, optional"
            className="h-8 min-w-0 flex-1 rounded-lg bg-white/10 px-2.5 text-xs font-semibold text-white outline-none placeholder:text-white/40"
          />
        ) : (
          <p className="min-w-0 flex-1 truncate text-xs text-white/70">{notesText || 'No note'}</p>
        )}
        <div className="shrink-0 text-right">
          <p className="text-[10px] font-bold uppercase tracking-wide text-white/60">Counted {pkr(counted)}</p>
          <p className={`text-sm font-bold leading-none ${tone}`}>
            {variance === 0 ? 'Balanced' : `${variance < 0 ? 'Short' : 'Over'} ${pkr(Math.abs(variance))}`}
          </p>
        </div>
        {!closed && canCreate && (
          <button
            type="button"
            disabled={busy}
            onClick={onPost}
            className="h-8 shrink-0 rounded-full bg-white px-3 text-xs font-bold text-[#0f172a] disabled:opacity-60"
          >
            {busy ? <span className="inline-flex items-center gap-1.5"><BusySpinner tone="ink" />{postLabel}</span> : postLabel}
          </button>
        )}
      </div>
    </div>
  )
}

function DayCashPage() {
  const { toast, branchId, can } = usePos()
  const canCreate = can('cash_closing:create')
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [counts, setCounts] = useState(emptyCounts)
  const [notesText, setNotesText] = useState('')
  const [floatDraft, setFloatDraft] = useState('')

  const load = () => {
    if (!branchId) {
      setLoading(false)
      setError('Select a branch')
      return
    }
    setLoading(true)
    setError('')
    fetchCashClosingSummary(branchId)
      .then((row) => {
        setSummary(row)
        const posted = row?.closing
        const next = emptyCounts()
        for (const denom of posted?.denominations || []) next[denom.value] = String(denom.count ?? '')
        setCounts(next)
        setNotesText(posted?.notes || '')
        setFloatDraft(row?.openingFloat == null ? '' : String(row.openingFloat))
      })
      .catch((err) => {
        setSummary(null)
        setError(err.message || 'Could not load the drawer')
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => { load() }, [branchId])

  const closed = Boolean(summary?.alreadyClosed)
  const expected = Number(summary?.expected) || 0
  const counted = notes.reduce((sum, note) => sum + note * (Number(counts[note]) || 0), 0)
  const variance = counted - expected
  const floatDirty = summary && String(Number(floatDraft) || 0) !== String(Number(summary.openingFloat) || 0)

  const saveFloat = async () => {
    if (!canCreate || closed || busy) return
    const openingFloat = Math.max(0, Number(floatDraft) || 0)
    setBusy(true)
    try {
      const next = await setCashOpeningFloat({ branchId, openingFloat })
      setSummary(next)
      setFloatDraft(String(next.openingFloat ?? openingFloat))
      toast('Opening float saved')
    } catch (err) {
      toast(err.message || 'Could not save the opening float', 'bad')
    } finally {
      setBusy(false)
    }
  }

  const post = async () => {
    if (!canCreate || closed || busy) return
    setBusy(true)
    try {
      await postCashClosing({
        branchId,
        denominations: notes.map((value) => ({ value, count: Number(counts[value]) || 0 })),
        notes: notesText.trim(),
      })
      toast('Drawer closed')
      load()
    } catch (err) {
      toast(err.message || 'Could not post the closing', 'bad')
    } finally {
      setBusy(false)
    }
  }

  const tone = variance === 0 ? 'text-[#86efac]' : variance < 0 ? 'text-[#fda4af]' : 'text-[#fcd34d]'

  return (
    <div className="flex h-full flex-col overflow-hidden px-4 py-3 md:px-8">
      <DeskHeader
        compact
        kicker="More"
        title="Cash closing"
        action={(
          <button type="button" onClick={load} className="h-8 rounded-full border border-[#e2e8f0] bg-white px-3 text-xs font-semibold text-[#334155]">
            Refresh
          </button>
        )}
      />

      {loading && <ModuleLoader variant="panel" size="md" label="Loading shift" className="mt-3" />}
      {!loading && error && <p className="mt-3 text-sm font-semibold text-[#be123c]">{error}</p>}

      {!loading && summary && (
        <DrawerSheet
          summary={{ ...summary, expected }}
          closed={closed}
          canCreate={canCreate}
          counts={counts}
          setCounts={setCounts}
          notesText={notesText}
          setNotesText={setNotesText}
          counted={counted}
          variance={variance}
          tone={tone}
          busy={busy}
          onPost={post}
          postLabel="Post closing"
          meta={`${summary.businessDate || ''}${summary.shift?.openingTime ? ` · ${summary.shift.openingTime}–${summary.shift.closingTime}` : ''}`}
          opening={canCreate && !closed ? (
            <div className="mt-0.5 flex items-center gap-1">
              <input
                value={floatDraft}
                inputMode="decimal"
                aria-label="Opening float"
                onChange={(event) => setFloatDraft(numericText(event.target.value))}
                className="h-6 min-w-0 flex-1 bg-transparent text-sm font-bold tabular-nums text-[#0f172a] outline-none"
              />
              <button
                type="button"
                disabled={!floatDirty || busy}
                onClick={saveFloat}
                className="h-6 shrink-0 rounded-full bg-brand px-2 text-[10px] font-bold text-white disabled:opacity-30"
              >
                Save
              </button>
            </div>
          ) : (
            <p className="mt-0.5 truncate text-sm font-bold tabular-nums text-[#0f172a]">{pkr(summary.openingFloat)}</p>
          )}
        />
      )}
    </div>
  )
}

function shiftId(shift) {
  return String(shift?.id || shift?._id || '')
}

function ShiftCashPage() {
  const { toast, can, currentShift, closeShift } = usePos()
  const canCreate = can('cash_closing:create') || can('order:create')
  const id = shiftId(currentShift)
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(Boolean(id))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [counts, setCounts] = useState(emptyCounts)
  const [notesText, setNotesText] = useState('')

  const load = () => {
    if (!id) {
      setLoading(false)
      setSummary(null)
      return
    }
    setLoading(true)
    setError('')
    fetchShiftCloseSummary(id)
      .then((row) => {
        setSummary({
          businessDate: row?.shift?.businessDate || currentShift?.businessDate || '',
          openingFloat: row?.openingFloat,
          cashSales: row?.cashSales,
          cashExpenses: row?.cashExpenses,
          expected: row?.expected,
          openedByName: row?.shift?.openedByName || currentShift?.openedByName || '',
        })
        setCounts(emptyCounts())
      })
      .catch((err) => {
        setSummary(null)
        setError(err.message || 'Could not load the shift')
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => { load() }, [id])

  const expected = Number(summary?.expected) || 0
  const counted = notes.reduce((sum, note) => sum + note * (Number(counts[note]) || 0), 0)
  const variance = counted - expected
  const tone = variance === 0 ? 'text-[#86efac]' : variance < 0 ? 'text-[#fda4af]' : 'text-[#fcd34d]'

  const post = async () => {
    if (!canCreate || busy || !id) return
    setBusy(true)
    try {
      await closeShift({
        denominations: notes.map((value) => ({ value, count: Number(counts[value]) || 0 })),
        notes: notesText.trim(),
      })
      toast('Shift closed')
    } catch (err) {
      toast(err.message || 'Could not close the shift', 'bad')
    } finally {
      setBusy(false)
    }
  }

  if (!id) {
    return (
      <div className="flex h-full flex-col overflow-hidden px-4 py-3 md:px-8">
        <DeskHeader compact kicker="More" title="Open shift" />
        <div className="grid min-h-0 flex-1 place-items-center">
          <OpenShiftCard />
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col overflow-hidden px-4 py-3 md:px-8">
      <DeskHeader
        compact
        kicker="More"
        title="Close shift"
        action={(
          <button type="button" onClick={load} className="h-8 rounded-full border border-[#e2e8f0] bg-white px-3 text-xs font-semibold text-[#334155]">
            Refresh
          </button>
        )}
      />

      {loading && <ModuleLoader variant="panel" size="md" label="Loading shift" className="mt-3" />}
      {!loading && error && <p className="mt-3 text-sm font-semibold text-[#be123c]">{error}</p>}

      {!loading && summary && (
        <DrawerSheet
          summary={{ ...summary, expected }}
          closed={false}
          canCreate={canCreate}
          counts={counts}
          setCounts={setCounts}
          notesText={notesText}
          setNotesText={setNotesText}
          counted={counted}
          variance={variance}
          tone={tone}
          busy={busy}
          onPost={post}
          postLabel="Close shift"
          meta={[summary.businessDate, summary.openedByName ? `Opened by ${summary.openedByName}` : ''].filter(Boolean).join(' · ')}
          opening={<p className="mt-0.5 truncate text-sm font-bold tabular-nums text-[#0f172a]">{pkr(summary.openingFloat)}</p>}
        />
      )}
    </div>
  )
}

export function CashPage() {
  const { shiftRequired } = usePos()
  if (shiftRequired) return <ShiftCashPage />
  return <DayCashPage />
}

function Stat({ label, value, children }) {
  return (
    <div className="min-w-0 rounded-xl border border-[#e2e8f0] bg-white px-3 py-1.5">
      <p className="text-[10px] font-bold uppercase tracking-wide text-[#94a3b8]">{label}</p>
      {children || <p className="mt-0.5 truncate text-sm font-bold tabular-nums text-[#0f172a]">{value}</p>}
    </div>
  )
}
