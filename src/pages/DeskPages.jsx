import { useEffect, useMemo, useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { asList, createExpense, deleteExpense, fetchExpenses, fetchMenuConsumed, fetchSalesReport, getStoredRead, isCashier, setStoredRead, updateExpense } from '../api'
import { usePos } from '../context/PosContext'
import { APP_TIME_ZONE, localDateOnly, localYmd, numericText, pkr, typeLabel } from '../utils/format'
import { preparePrintWindow, printSalesReport } from '../utils/printInvoice'
import DeskHeader from '../components/layout/DeskHeader'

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
          className={`h-8 rounded-full px-3 text-xs font-semibold capitalize ${preset === id ? 'bg-[#1e293b] text-white' : 'bg-white text-[#334155]'}`}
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

const fieldClass = 'h-9 w-full rounded-xl border border-line bg-white px-2.5 text-sm font-medium text-ink outline-none focus:border-[#1e293b]'

export function StatsPage() {
  const { branchId, branchLabel, toast, can, user } = usePos()
  const cashier = isCashier(user)
  const range = useDateRange(cashier)
  const [tab, setTab] = useState('menu')
  const [sales, setSales] = useState(null)
  const [menu, setMenu] = useState(null)
  const [loading, setLoading] = useState(false)
  const allowed = can('report:read') || cashier

  useEffect(() => {
    if (!branchId || !allowed || !range.from || !range.to || range.from > range.to) return undefined
    const key = `stats:${branchId}|${range.from}|${range.to}`
    const hit = getStoredRead(key)
    if (hit?.data) {
      setSales(hit.data.sales || null)
      setMenu(hit.data.menu || null)
      if (Date.now() - hit.savedAt < 60_000) return undefined
    }
    let stop = false
    setLoading(!hit?.data)
    Promise.all([
      fetchSalesReport({ branchId, from: range.from, to: range.to }),
      fetchMenuConsumed({ branchId, from: range.from, to: range.to }),
    ]).then(([salesPayload, menuPayload]) => {
      if (stop) return
      const next = { sales: salesPayload || null, menu: menuPayload || null }
      setSales(next.sales)
      setMenu(next.menu)
      setStoredRead(key, next)
    }).catch((error) => {
      if (stop || hit?.data) return
      setSales(null)
      setMenu(null)
      toast(error.message || 'Could not load the report', 'bad')
    }).finally(() => {
      if (!stop) setLoading(false)
    })
    return () => { stop = true }
  }, [branchId, allowed, range.from, range.to])

  const summary = sales?.summary || {}
  const maxDay = Math.max(1, ...(sales?.byDay || []).map((row) => Number(row.sales) || 0))
  const menuRows = tab === 'variations' ? (menu?.variations || []) : (menu?.items || [])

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
    const expenseKey = `expenses:${branchId}|${range.from}|${range.to}`
    const expenseHit = getStoredRead(expenseKey)
    let expenses = expenseHit?.data || []
    if (!expenseHit?.data || Date.now() - expenseHit.savedAt >= 60_000) {
      try {
        const payload = await fetchExpenses({ branchId, from: range.from, to: range.to, limit: 200 })
        expenses = asList(payload).map(mapExpense)
        setStoredRead(expenseKey, expenses)
      } catch {
        expenses = expenseHit?.data || []
      }
    }
    try {
      printSalesReport({
        cashier: user?.name || 'Cashier',
        branch: branchLabel,
        logoUrl: user?.branch?.logoUrl || '',
        from: range.from,
        to: range.to,
        summary,
        expenses,
        items: menu?.items || [],
        payments: sales?.byPaymentType || [],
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
          <button type="button" onClick={printReport} className="h-8 rounded-full bg-[#1e293b] px-3 text-xs font-semibold text-white">
            Print report
          </button>
        ) : null}
      />
      {cashier ? (
        <p className="mt-2 text-xs font-semibold text-muted">Today</p>
      ) : (
        <DateRange preset={range.preset} from={range.from} to={range.to} onPreset={range.choose} onFrom={range.setFrom} onTo={range.setTo} />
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
              <button key={id} type="button" onClick={() => setTab(id)} className={`h-8 rounded-full px-3 text-xs font-semibold ${tab === id ? 'bg-[#1e293b] text-white' : 'bg-white text-[#334155]'}`}>
                {label}
              </button>
            ))}
          </div>
          <section className="mt-2 overflow-hidden rounded-2xl border border-[#e2e8f0] bg-white">
            {tab === 'days' && (
              <DataTable
                loading={loading && !sales}
                empty="Nothing in this range."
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
                empty="Nothing in this range."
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
                empty="Nothing in this range."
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
                empty="Nothing sold in this range."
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
        <span className="block h-5 w-24 rounded-full bg-[#f1f5f9]" />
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
      <span className="block h-full rounded-full bg-[#1e293b]" style={{ width: `${width}%` }} />
    </span>
  )
}

function DataTable({ columns, rows, rowKey, empty, loading, caption }) {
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
                    <span className={`block h-3 rounded-full bg-[#f1f5f9] ${column.align === 'right' ? 'ml-auto w-14' : 'w-28 max-w-full'}`} />
                  </td>
                ))}
              </tr>
            ))}
            {!loading && !rows.length && (
              <tr className="is-static">
                <td colSpan={columns.length} className="py-8 text-center text-sm text-[#64748b]">{empty}</td>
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
              <button type="button" onClick={openCreate} className="inline-flex h-8 items-center gap-1 rounded-full bg-[#1e293b] px-3 text-xs font-semibold text-white">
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
            <button type="submit" disabled={saving} className="h-9 rounded-xl bg-[#1e293b] px-3 text-xs font-semibold text-white disabled:opacity-60">
              {saving ? 'Saving…' : editing ? 'Update' : 'Save'}
            </button>
          </div>
        </form>
      )}
      {branchId && canRead && (
        <section className="mt-3 overflow-hidden rounded-2xl border border-[#e2e8f0] bg-white">
          <DataTable
            loading={loading && !rows.length}
            empty="No expenses in this range."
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

export function CashPage() {
  const { orders, openingFloat, closing, setClosing, toast, branchId } = usePos()
  const [counts, setCounts] = useState(() => Object.fromEntries(notes.map((note) => [note, ''])))
  const [cashExpenses, setCashExpenses] = useState(0)
  const cashSales = orders.reduce((sum, order) => sum + (order.cashAmount || 0), 0)
  useEffect(() => {
    if (!branchId) return undefined
    const day = ymd(new Date())
    let stop = false
    const key = `expenses:${branchId}|${day}|${day}`
    const hit = getStoredRead(key)
    const totalOf = (rows) => (rows || []).reduce((sum, row) => sum + (Number(row.amount) || 0), 0)
    if (hit?.data) {
      setCashExpenses(totalOf(hit.data))
      if (Date.now() - hit.savedAt < 60_000) return undefined
    }
    fetchExpenses({ branchId, from: day, to: day })
      .then((payload) => {
        if (stop) return
        const next = asList(payload).map(mapExpense)
        setStoredRead(key, next)
        setCashExpenses(totalOf(next))
      })
      .catch(() => { if (!stop && !hit?.data) setCashExpenses(0) })
    return () => { stop = true }
  }, [branchId])
  const expected = openingFloat + cashSales - cashExpenses
  const counted = notes.reduce((sum, note) => sum + note * (Number(counts[note]) || 0), 0)
  const variance = counted - expected

  return (
    <div className="h-full overflow-y-auto px-4 py-5 pb-24 md:px-8">
      <DeskHeader kicker="More" title="Cash closing" />
      <div className="mt-5 grid gap-3 lg:grid-cols-[1fr_0.8fr]">
        <section className="rounded-[28px] bg-surface p-5 shadow-card">
          <h2 className="font-extrabold">Count</h2>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {notes.map((note) => (
              <label key={note} className="text-xs font-bold text-muted">
                Rs {note.toLocaleString('en-PK')}
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={counts[note]}
                  onChange={(event) => setCounts((current) => ({ ...current, [note]: numericText(event.target.value, { decimal: false }) }))}
                  className="mt-1 h-12 w-full rounded-2xl border border-line bg-bg px-3 text-base font-extrabold text-ink"
                  placeholder="0"
                />
              </label>
            ))}
          </div>
        </section>
        <section className="rounded-[28px] bg-nav p-5 text-white">
          <Line label="Opening float" value={pkr(openingFloat)} />
          <Line label="Cash sales" value={pkr(cashSales)} />
          <Line label="Cash expenses" value={pkr(cashExpenses)} />
          <Line label="Expected" value={pkr(expected)} />
          <Line label="Counted" value={pkr(counted)} />
          <p className={`mt-3 font-display text-2xl ${variance === 0 ? 'text-emerald-300' : 'text-orange-300'}`}>
            {variance === 0 ? 'Balanced' : `${variance > 0 ? 'Over' : 'Short'} ${pkr(Math.abs(variance))}`}
          </p>
          <button
            type="button"
            onClick={() => {
              setClosing({ expected, counted, variance, at: Date.now() })
              toast('Drawer closing saved')
            }}
            className="mt-4 h-12 w-full rounded-2xl bg-orange-500 font-extrabold"
          >
            {closing ? 'Update closing' : 'Post closing'}
          </button>
        </section>
      </div>
    </div>
  )
}

function Line({ label, value }) {
  return (
    <div className="flex justify-between border-b border-white/10 py-2 text-sm">
      <span className="text-white/60">{label}</span>
      <span className="font-bold">{value}</span>
    </div>
  )
}
