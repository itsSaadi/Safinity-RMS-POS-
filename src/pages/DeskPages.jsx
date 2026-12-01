import { useEffect, useMemo, useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { asList, createExpense, deleteExpense, fetchExpenses, fetchMenuConsumed, fetchSalesReport, isCashier, updateExpense } from '../api'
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
  const [tab, setTab] = useState('days')
  const [sales, setSales] = useState(null)
  const [menu, setMenu] = useState(null)
  const [loading, setLoading] = useState(false)
  const allowed = can('report:read') || cashier

  useEffect(() => {
    if (!branchId || !allowed || !range.from || !range.to || range.from > range.to) return undefined
    let stop = false
    setLoading(true)
    Promise.all([
      fetchSalesReport({ branchId, from: range.from, to: range.to }),
      fetchMenuConsumed({ branchId, from: range.from, to: range.to }),
    ]).then(([salesPayload, menuPayload]) => {
      if (stop) return
      setSales(salesPayload || null)
      setMenu(menuPayload || null)
    }).catch((error) => {
      if (stop) return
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
    let expenses = []
    try {
      const payload = await fetchExpenses({ branchId, from: range.from, to: range.to, limit: 200 })
      expenses = asList(payload).map(mapExpense)
    } catch {
      expenses = []
    }
    try {
      printSalesReport({
        cashier: user?.name || 'Cashier',
        branch: branchLabel,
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
            <Metric label="Gross sales" value={pkr(summary.grossSales)} />
            <Metric label="Expenses" value={pkr(summary.expenses)} />
            <Metric label="Net sales" value={pkr(summary.netSales)} emphasis />
            <Metric label="Orders" value={String(summary.orderCount || 0)} hint={summary.collected != null ? `${pkr(summary.collected)} collected` : ''} />
          </div>
          <div className="mt-3 flex flex-wrap gap-1">
            {[
              ['days', 'By day'],
              ['types', 'Order type'],
              ['payments', 'Payment'],
              ['menu', 'Menu'],
              ['variations', 'Variations'],
            ].map(([id, label]) => (
              <button key={id} type="button" onClick={() => setTab(id)} className={`h-8 rounded-full px-3 text-xs font-semibold ${tab === id ? 'bg-[#1e293b] text-white' : 'bg-white text-[#334155]'}`}>
                {label}
              </button>
            ))}
            {loading && <span className="self-center text-[11px] text-muted">Loading…</span>}
          </div>
          <section className="mt-2 overflow-hidden rounded-2xl border border-line bg-white">
            {tab === 'days' && <DayList rows={sales?.byDay || []} max={maxDay} />}
            {tab === 'types' && <SimpleList rows={sales?.byOrderType || []} name={(row) => typeLabel(row.orderType)} qty={(row) => row.orderCount} amount={(row) => row.sales} />}
            {tab === 'payments' && <SimpleList rows={sales?.byPaymentType || []} name={(row) => row.paymentTypeName || 'Payment'} qty={(row) => row.orderCount} amount={(row) => row.collected ?? row.sales} />}
            {(tab === 'menu' || tab === 'variations') && (
              <MenuList rows={menuRows} summary={menu?.summary} variation={tab === 'variations'} />
            )}
          </section>
        </>
      )}
    </div>
  )
}

function Metric({ label, value, hint, emphasis }) {
  return (
    <article className={`rounded-2xl border px-3 py-2.5 ${emphasis ? 'border-[#86efac] bg-[#f0fdf4]' : 'border-line bg-white'}`}>
      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className={`mt-0.5 text-base font-semibold leading-none ${emphasis ? 'text-[#166534]' : 'text-ink'}`}>{value}</p>
      {hint && <p className="mt-1 text-[11px] text-muted">{hint}</p>}
    </article>
  )
}

function DayList({ rows, max }) {
  if (!rows.length) return <Empty />
  return (
    <ul>
      {rows.map((row) => (
        <li key={row.date} className="flex items-center gap-3 border-b border-line px-3 py-2 last:border-b-0">
          <span className="w-24 shrink-0 text-xs font-semibold">{row.date}</span>
          <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[#f1f5f9]">
            <span className="block h-full rounded-full bg-[#1e293b]" style={{ width: `${((Number(row.sales) || 0) / max) * 100}%` }} />
          </span>
          <span className="w-8 text-right text-[11px] text-muted">{row.orderCount}</span>
          <span className="w-24 text-right text-xs font-semibold">{pkr(row.sales)}</span>
        </li>
      ))}
    </ul>
  )
}

function SimpleList({ rows, name, qty, amount }) {
  if (!rows.length) return <Empty />
  return (
    <ul>
      {rows.map((row) => (
        <li key={name(row)} className="flex items-center justify-between gap-3 border-b border-line px-3 py-2 text-sm last:border-b-0">
          <span className="min-w-0 truncate font-medium">{name(row)}</span>
          <span className="shrink-0 text-xs text-muted">{qty(row)} orders</span>
          <span className="w-24 shrink-0 text-right text-xs font-semibold">{pkr(amount(row))}</span>
        </li>
      ))}
    </ul>
  )
}

function MenuList({ rows, summary, variation }) {
  return (
    <div>
      <p className="border-b border-line px-3 py-2 text-[11px] text-muted">
        {summary?.uniqueItems ?? rows.length} items · {summary?.totalQuantity ?? 0} sold · {pkr(summary?.totalRevenue)}
      </p>
      {!rows.length && <Empty />}
      <ul>
        {rows.map((row) => (
          <li key={`${row.menuItemId}-${row.variationId || 'base'}`} className="flex items-center justify-between gap-3 border-b border-line px-3 py-2 last:border-b-0">
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{row.name}</span>
              {variation && row.variationName && <span className="block truncate text-[11px] text-muted">{row.variationName}</span>}
            </span>
            <span className="shrink-0 text-xs text-muted">{row.quantity}</span>
            <span className="w-24 shrink-0 text-right text-xs font-semibold">{pkr(row.revenue)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Empty() {
  return <p className="px-3 py-6 text-center text-sm text-muted">Nothing in this range.</p>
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
  const [saving, setSaving] = useState(false)
  const canCreate = can('expense:create')
  const canUpdate = can('expense:update')
  const canDelete = can('expense:delete')
  const canRead = can('expense:read')

  const load = () => {
    if (!branchId || !canRead || !range.from || !range.to || range.from > range.to) {
      setRows([])
      return
    }
    setLoading(true)
    fetchExpenses({ branchId, from: range.from, to: range.to, limit: 200 })
      .then((payload) => setRows(asList(payload).map(mapExpense)))
      .catch((error) => {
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
      toast(editing ? 'Expense updated' : 'Expense added')
      load()
    } catch (error) {
      toast(error.message || 'Could not save the expense', 'bad')
    } finally {
      setSaving(false)
    }
  }

  const startEdit = (row) => {
    setEditing(row.id)
    setTitle(row.title)
    setCategory(row.category || 'Other')
    setAmount(String(row.amount || ''))
    setNotes(row.notes || '')
    setExpenseDate(row.expenseDate || range.to)
  }

  const remove = async (row) => {
    try {
      await deleteExpense(row.id)
      toast('Expense removed')
      load()
    } catch (error) {
      toast(error.message || 'Could not remove the expense', 'bad')
    }
  }

  return (
    <div className="h-full overflow-y-auto px-4 py-4 pb-24 md:px-6">
      <DeskHeader compact kicker="More" title="Expenses" action={<span className="text-sm font-semibold">{pkr(total)}</span>} />
      {cashier ? (
        <p className="mt-2 text-xs font-semibold text-muted">Today</p>
      ) : (
        <DateRange preset={range.preset} from={range.from} to={range.to} onPreset={range.choose} onFrom={range.setFrom} onTo={range.setTo} />
      )}
      {!branchId && <p className="mt-4 text-sm text-muted">Select a branch first.</p>}
      {branchId && !canRead && <p className="mt-4 text-sm text-muted">This account cannot view expenses.</p>}
      {branchId && canCreate && (
        <form onSubmit={save} className="mt-3 grid grid-cols-2 gap-2 rounded-2xl border border-line bg-white p-2.5 sm:grid-cols-6">
          <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Title" className={`${fieldClass} sm:col-span-2`} required />
          <input value={category} onChange={(event) => setCategory(event.target.value)} list="expense-categories" placeholder="Category" className={fieldClass} />
          <datalist id="expense-categories">
            {categories.map((item) => <option key={item} value={item} />)}
          </datalist>
          <input value={amount} onChange={(event) => setAmount(numericText(event.target.value))} inputMode="decimal" autoComplete="off" placeholder="Amount" className={fieldClass} required />
          {cashier ? null : (
            <input type="date" value={expenseDate} onChange={(event) => setExpenseDate(event.target.value)} className={fieldClass} required />
          )}
          <div className="col-span-2 flex gap-1.5 sm:col-span-1">
            <button type="submit" disabled={saving} className="h-9 flex-1 rounded-xl bg-[#1e293b] text-xs font-semibold text-white disabled:opacity-60">
              {saving ? 'Saving…' : editing ? 'Update' : 'Add'}
            </button>
            {editing && (
              <button type="button" onClick={() => { setEditing(null); setTitle(''); setAmount(''); setNotes('') }} className="h-9 rounded-xl bg-[#f1f5f9] px-2 text-xs font-semibold">
                Cancel
              </button>
            )}
          </div>
          <input value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Notes, optional" className={`${fieldClass} col-span-2 sm:col-span-6`} />
        </form>
      )}
      <ul className="mt-2 overflow-hidden rounded-2xl border border-line bg-white">
        {loading && <li className="px-3 py-4 text-sm text-muted">Loading…</li>}
        {!loading && !rows.length && canRead && <li className="px-3 py-6 text-center text-sm text-muted">No expenses in this range.</li>}
        {rows.map((row) => (
          <li key={row.id} className="flex items-center gap-2 border-b border-line px-3 py-2 last:border-b-0">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{row.title}</p>
              <p className="truncate text-[11px] text-muted">{[row.category, row.expenseDate, row.notes].filter(Boolean).join(' · ')}</p>
            </div>
            <p className="shrink-0 text-sm font-semibold">{pkr(row.amount)}</p>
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
          </li>
        ))}
      </ul>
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
    fetchExpenses({ branchId, from: day, to: day })
      .then((payload) => {
        if (stop) return
        setCashExpenses(asList(payload).reduce((sum, row) => sum + (Number(row.amount) || 0), 0))
      })
      .catch(() => { if (!stop) setCashExpenses(0) })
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
