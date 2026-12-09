import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Armchair, Bike, Check, Users } from 'lucide-react'
import { authorizeItemReduce, groupTablesByFloor, isClosedOnToday, isPackedOrder, isTableLocked } from '../api'
import { channelFromOrderCode } from '../api'
import { PendingOrdersPanel, usePendingOrders } from '../components/orders/PendingOrdersInbox'
import { resolveTaxPercent, summarize, usePos } from '../context/PosContext'
import { choiceGroupError, choiceHint, choiceIds, groupLimits, hydrateChoiceMap, lineGroups, requiredFieldsOpen, stateKey, toggleGroupChoice } from '../utils/choices'
import { cashSuggestions, formatTime, itemsLabel, lineMeta, numericText, orderLabel, prepLabel, sameDay } from '../utils/format'
import { INVOICE_TYPES, kitchenAdditions, preparePrintWindow, printInvoice } from '../utils/printInvoice'
import { armCustomerPrintWindow, consumeArmedPrintWindow } from '../printing/printOrder'
import { usesQzTray } from '../printing/printSettings'
import EmptyNote from '../components/EmptyNote'
import ModuleLoader, { BusySpinner } from '../components/ui/ModuleLoader'
import Button from './Button'
import Chip from './Chip'
import ChoicePicker from '../components/ui/ChoicePicker'
import DealLines from '../components/ui/DealLines'
import { buildLine } from './line'
import Modal from './Modal'
import { money } from './money'

const tableStatusMeta = {
  AVAILABLE: { label: 'Free', tone: 'free' },
  OCCUPIED: { label: 'Busy', tone: 'busy' },
  RESERVED: { label: 'Held', tone: 'held' },
  OUT_OF_SERVICE: { label: 'Closed', tone: 'closed' },
}

export default function LightDialogs({ dialog, close, openDialog, editor, payMethod, setPayMethod, onAdd, onUpdate }) {
  if (!dialog) return null
  if (dialog === 'clear') return <ClearDialog close={close} />
  if (dialog === 'discount') return <DiscountDialog close={close} />
  if (dialog === 'customer') return <CustomerDialog close={close} />
  if (dialog === 'table') return <TableDialog close={close} />
  if (dialog === 'waiter') return <WaiterDialog close={close} />
  if (dialog === 'rider') return <RiderDialog close={close} />
  if (dialog === 'type' || dialog === 'menu') return <TypeDialog close={close} />
  if (dialog === 'item' && editor) return <ItemDialog editor={editor} close={close} onAdd={onAdd} onUpdate={onUpdate} />
  if (dialog === 'method' || dialog === 'pay') return <PayDialog close={close} openDialog={openDialog} payMethod={payMethod} setPayMethod={setPayMethod} take={dialog === 'pay'} />
  if (dialog === 'save') return <SaveDialog close={close} />
  if (dialog === 'print') return <PrintDialog close={close} />
  if (dialog === 'note') return <OrderNoteDialog close={close} />
  if (dialog === 'pending') return <TicketList close={close} mode="today" />
  if (dialog === 'history') return <TicketList close={close} mode="history" />
  if (dialog === 'bell') return <BellDialog close={close} />
  if (dialog === 'nav') return <NavDialog close={close} />
  return null
}

export function ReducePinDialog({ close, onConfirm, removing = false }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    if (busy) return
    if (!email.trim() || !password) {
      setError('Enter the admin email and PIN')
      return
    }
    setBusy(true)
    setError('')
    try {
      await authorizeItemReduce({ email: email.trim(), password })
      onConfirm()
      close()
    } catch (err) {
      setError(err.message || 'Admin approval failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Admin PIN"
      onClose={busy ? () => {} : close}
      footer={(
        <>
          <Button onClick={close} disabled={busy}>Cancel</Button>
          <Button variant="primary" type="submit" form="reduce-pin" disabled={busy}>{busy ? <><BusySpinner /> Approve</> : 'Approve'}</Button>
        </>
      )}
    >
      <form id="reduce-pin" onSubmit={submit} className="space-y-3">
        <p className="text-sm text-[var(--pos-muted)]">
          {removing
            ? 'An admin must enter their email and PIN to delete this item.'
            : 'An admin must enter their email and PIN to reduce this item.'}
        </p>
        <label className="block text-xs font-medium text-[var(--pos-muted)]">
          Admin email
          <input
            value={email}
            onChange={(event) => { setEmail(event.target.value); setError('') }}
            type="email"
            autoComplete="off"
            autoFocus
            required
            className="mt-1 h-12 w-full rounded-[var(--pos-radius)] border border-[var(--pos-border)] px-3 text-sm font-semibold normal-case tracking-normal text-[var(--pos-text)] outline-none focus:border-[var(--pos-accent)]"
          />
        </label>
        <label className="block text-xs font-medium text-[var(--pos-muted)]">
          PIN
          <input
            value={password}
            onChange={(event) => { setPassword(event.target.value); setError('') }}
            type="password"
            autoComplete="off"
            required
            className="mt-1 h-12 w-full rounded-[var(--pos-radius)] border border-[var(--pos-border)] px-3 text-sm font-semibold text-[var(--pos-text)] outline-none focus:border-[var(--pos-accent)]"
          />
        </label>
        {error && <p className="text-sm font-semibold text-[var(--pos-danger)]">{error}</p>}
      </form>
    </Modal>
  )
}

function ClearDialog({ close }) {
  const { clearCart, cart } = usePos()
  return (
    <Modal
      title="Clear order?"
      onClose={close}
      footer={(
        <>
          <Button onClick={close}>Cancel</Button>
          <Button
            variant="danger"
            onClick={() => {
              if (cart.lines.length) clearCart()
              close()
            }}
          >
            Clear
          </Button>
        </>
      )}
    >
      <p className="text-sm text-[var(--pos-muted)]">This removes every item on the open ticket. It does not delete orders already sent.</p>
    </Modal>
  )
}

function DiscountDialog({ close }) {
  const { cart, updateCart } = usePos()
  const [value, setValue] = useState(String(cart.discount || ''))
  return (
    <Modal
      title="Discount"
      onClose={close}
      footer={(
        <>
          <Button onClick={close}>Cancel</Button>
          <Button variant="primary" onClick={() => { updateCart({ discount: Math.max(0, Number(value) || 0) }); close() }}>Apply</Button>
        </>
      )}
    >
      <label className="block text-xs font-medium text-[var(--pos-muted)]">
        Amount off the subtotal
        <input value={value} onChange={(event) => setValue(numericText(event.target.value))} inputMode="decimal" autoComplete="off" className="mt-2 h-12 w-full rounded-[var(--pos-radius)] border border-[var(--pos-border)] px-3 text-base text-[var(--pos-text)] outline-none focus:border-[var(--pos-accent)]" />
      </label>
    </Modal>
  )
}

function CustomerDialog({ close }) {
  const { cart, updateCart, waiters, zones, searchCustomers, addCustomer, editCustomer, toast } = usePos()
  const [draft, setDraft] = useState({
    customerId: cart.customerId,
    customer: cart.customer,
    phone: cart.phone,
    email: cart.email || '',
    address: cart.address,
    addressLat: cart.addressLat ?? '',
    addressLng: cart.addressLng ?? '',
    waiterId: cart.waiterId,
    zoneId: cart.zoneId,
    externalRef: cart.externalRef,
  })
  const [linked, setLinked] = useState(() => (
    cart.customerId
      ? { id: cart.customerId, name: cart.customer || '', phone: cart.phone || '', email: cart.email || '', address: cart.address || '' }
      : null
  ))
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState([])
  const [searching, setSearching] = useState(false)
  const [saving, setSaving] = useState(false)
  const [updating, setUpdating] = useState(false)
  const set = (patch) => setDraft((current) => ({ ...current, ...patch }))
  const type = channelFromOrderCode(cart.orderType)
  const searchTerm = query.trim()

  useEffect(() => {
    if (searchTerm.length < 2) {
      setHits([])
      setSearching(false)
      return undefined
    }
    let stop = false
    setSearching(true)
    const timer = window.setTimeout(async () => {
      try {
        const rows = await searchCustomers(searchTerm)
        if (!stop) setHits(rows)
      } catch {
        if (!stop) setHits([])
      } finally {
        if (!stop) setSearching(false)
      }
    }, 450)
    return () => {
      stop = true
      window.clearTimeout(timer)
    }
  }, [searchTerm])

  const pickCustomer = (row) => {
    const picked = {
      id: row.id,
      name: row.name || '',
      phone: row.phone || '',
      email: row.email || '',
      address: row.address || '',
    }
    setLinked(picked)
    set({
      customerId: picked.id,
      customer: picked.name,
      phone: picked.phone,
      email: picked.email,
      address: picked.address || draft.address,
    })
    setQuery('')
    setHits([])
  }

  const showAddress = ['delivery', 'foodpanda', 'bite'].includes(type)
  const customerFields = () => {
    const name = draft.customer.trim()
    const phone = draft.phone.trim()
    const email = String(draft.email || '').trim()
    const address = draft.address.trim()
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast('Enter a valid email', 'warn')
      return null
    }
    return { name, phone, email, address }
  }

  const updateFound = async () => {
    if (!draft.customerId) {
      toast('Choose a customer from the search results', 'warn')
      return
    }
    const fields = customerFields()
    if (!fields) return
    if (!fields.name) {
      toast('Add a customer name', 'warn')
      return
    }
    const body = {
      name: fields.name,
      phone: fields.phone,
      email: fields.email,
      ...(showAddress ? { address: fields.address } : {}),
    }
    setUpdating(true)
    try {
      const updated = await editCustomer(draft.customerId, body)
      const next = {
        id: updated.id || draft.customerId,
        name: updated.name || fields.name,
        phone: updated.phone ?? fields.phone,
        email: updated.email ?? fields.email,
        address: updated.address || fields.address,
      }
      setLinked(next)
      set({
        customerId: next.id,
        customer: next.name,
        phone: next.phone,
        email: next.email,
        address: showAddress ? next.address : draft.address,
      })
      updateCart({
        customerId: next.id,
        customer: next.name,
        phone: next.phone,
        email: next.email,
        ...(showAddress ? { address: next.address } : {}),
      })
      toast('Customer updated')
    } catch (error) {
      toast(error.message || 'Could not update customer', 'bad')
    } finally {
      setUpdating(false)
    }
  }

  const save = async () => {
    const fields = customerFields()
    if (!fields) return
    let next = { ...draft, customer: fields.name, phone: fields.phone, email: fields.email, address: fields.address }
    setSaving(true)
    try {
      if (!next.customerId && fields.name) {
        const created = await addCustomer({
          name: fields.name,
          phone: fields.phone || undefined,
          email: fields.email || undefined,
          address: fields.address || undefined,
        })
        next = {
          ...next,
          customerId: created.id,
          customer: created.name,
          phone: created.phone || fields.phone,
          email: created.email || fields.email,
          address: created.address || fields.address,
        }
      }
      updateCart(next)
      close()
    } catch (error) {
      toast(error.message || 'Could not save customer', 'bad')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title="Customer"
      onClose={close}
      footer={(
        <>
          <Button onClick={close}>Cancel</Button>
          {(draft.customerId || hits.length > 0) && (
            <Button onClick={updateFound} disabled={saving || updating}>
              {updating ? <><BusySpinner tone="slate" /> Update</> : 'Update'}
            </Button>
          )}
          <Button variant="primary" onClick={save} disabled={saving || updating}>{saving ? <><BusySpinner /> Save</> : 'Save'}</Button>
        </>
      )}
    >
      <div className="space-y-3">
        {type === 'dine-in' && (
          <Picker label="Waiter" options={waiters} value={draft.waiterId} onChange={(waiterId) => set({ waiterId })} />
        )}
        <label className="block text-xs font-medium text-[var(--pos-muted)]">
          Search customers
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Name or phone"
            className="mt-2 h-12 w-full rounded-[var(--pos-radius)] border border-[var(--pos-border)] px-3 text-sm text-[var(--pos-text)] outline-none focus:border-[var(--pos-accent)]"
          />
        </label>
        {(searching || hits.length > 0 || searchTerm.length >= 2) && (
          <div className="max-h-40 overflow-y-auto rounded-[var(--pos-radius)] border border-[var(--pos-border)]">
            {searching && <ModuleLoader variant="inline" className="px-3 py-2" label="Searching customers" />}
            {!searching && hits.length === 0 && <EmptyNote emoji="👤" title="No customers" className="py-4" />}
            {hits.map((row) => (
              <button
                key={row.id}
                type="button"
                onClick={() => pickCustomer(row)}
                className="flex w-full flex-col items-start gap-0.5 border-b border-[var(--pos-border)] px-3 py-2 text-left last:border-b-0 hover:bg-[#f5f8fc]"
              >
                <span className="text-sm font-semibold text-[var(--pos-text)]">{row.name}</span>
                <span className="text-xs text-[var(--pos-muted)]">{[row.phone, row.address].filter(Boolean).join(' · ') || 'No contact details'}</span>
              </button>
            ))}
          </div>
        )}
        <Field label="Name" value={draft.customer} onChange={(customer) => set({ customer })} />
        {draft.customerId && (
          <p className="-mt-1 text-[11px] text-[var(--pos-muted)]">Update saves these details on the customer. Save only puts them on this order.</p>
        )}
        <Field label="Phone" value={draft.phone} onChange={(phone) => set({ phone })} />
        <Field label="Email" value={draft.email || ''} onChange={(email) => set({ email })} />
        {['delivery', 'foodpanda', 'bite'].includes(type) && (
          <>
            <Field label="Address" value={draft.address} onChange={(address) => set({ address })} />
            <div className="grid grid-cols-2 gap-2">
              <Field label="Latitude" value={draft.addressLat} onChange={(addressLat) => set({ addressLat })} />
              <Field label="Longitude" value={draft.addressLng} onChange={(addressLng) => set({ addressLng })} />
            </div>
          </>
        )}
        {type === 'delivery' && (
          <Picker label="Zone" options={zones} value={draft.zoneId} onChange={(zoneId) => set({ zoneId })} />
        )}
        {(type === 'foodpanda' || type === 'bite') && (
          <Field label="Platform order no." value={draft.externalRef} onChange={(externalRef) => set({ externalRef })} />
        )}
      </div>
    </Modal>
  )
}

function RiderDialog({ close }) {
  const { cart, updateCart, riders } = usePos()

  const pick = (rider) => {
    updateCart({ riderId: rider.id, rider: rider.name })
    close()
  }

  return (
    <Modal
      title="Choose a rider"
      onClose={close}
      footer={(
        <>
          {cart.riderId ? (
            <Button onClick={() => { updateCart({ riderId: '', rider: '' }); close() }}>Clear rider</Button>
          ) : null}
          <Button variant="primary" onClick={close}>Done</Button>
        </>
      )}
    >
      {riders.length === 0 ? (
        <EmptyNote emoji="🛵" title="No riders" />
      ) : (
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {riders.map((rider) => {
            const selected = cart.riderId === rider.id
            const free = rider.status !== 'out'
            return (
              <button
                key={rider.id}
                type="button"
                onClick={() => pick(rider)}
                className={`relative flex items-center gap-2.5 rounded-[10px] border px-2.5 py-2 text-left transition ${
                  selected
                    ? 'border-[var(--pos-accent)] bg-[#f1f5f9] shadow-[0_0_0_1px_var(--pos-accent)]'
                    : 'border-[var(--pos-border)] bg-white active:scale-[0.99] active:bg-[#f8fbff]'
                }`}
              >
                {selected && (
                  <span className="absolute right-1.5 top-1.5 grid h-4 w-4 place-items-center rounded-full bg-[var(--pos-accent)] text-white">
                    <Check size={10} strokeWidth={3} />
                  </span>
                )}
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${selected ? 'bg-[var(--pos-accent)] text-white' : 'bg-[#eef3fb] text-[var(--pos-accent)]'}`}>
                  <Bike size={16} />
                </span>
                <span className="min-w-0 flex-1 pr-4">
                  <span className="block truncate text-sm font-bold text-[var(--pos-text)]">{rider.name}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span className={`rounded-full px-1.5 py-px font-bold uppercase ${free ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                      {free ? 'Free' : 'Out'}
                    </span>
                    {rider.phone ? <span className="truncate text-[var(--pos-muted)]">{rider.phone}</span> : null}
                    {rider.vehicle ? <span className="truncate text-[var(--pos-muted)]">· {rider.vehicle}</span> : null}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      )}
    </Modal>
  )
}

function WaiterDialog({ close }) {
  const { cart, updateCart, waiters } = usePos()

  const pick = (waiter) => {
    updateCart({ waiterId: waiter.id, waiter: waiter.label })
    close()
  }

  return (
    <Modal
      title="Choose a waiter"
      onClose={close}
      footer={(
        <>
          {cart.waiterId ? (
            <Button onClick={() => { updateCart({ waiterId: '', waiter: '' }); close() }}>Clear waiter</Button>
          ) : null}
          <Button variant="primary" onClick={close}>Done</Button>
        </>
      )}
    >
      <p className="mb-3 text-sm text-[var(--pos-muted)]">Optional. The order taker can assign a waiter to this dine-in table.</p>
      {waiters.length === 0 ? (
        <EmptyNote emoji="🧑‍🍳" title="No waiters" />
      ) : (
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {waiters.map((waiter) => {
            const selected = cart.waiterId === waiter.id
            return (
              <button
                key={waiter.id}
                type="button"
                onClick={() => pick(waiter)}
                className={`relative flex items-center gap-2.5 rounded-[10px] border px-2.5 py-2 text-left transition ${
                  selected
                    ? 'border-[var(--pos-accent)] bg-[#f1f5f9] shadow-[0_0_0_1px_var(--pos-accent)]'
                    : 'border-[var(--pos-border)] bg-white active:scale-[0.99] active:bg-[#f8fbff]'
                }`}
              >
                {selected && (
                  <span className="absolute right-1.5 top-1.5 grid h-4 w-4 place-items-center rounded-full bg-[var(--pos-accent)] text-white">
                    <Check size={10} strokeWidth={3} />
                  </span>
                )}
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${selected ? 'bg-[var(--pos-accent)] text-white' : 'bg-[#eef3fb] text-[var(--pos-accent)]'}`}>
                  <Users size={16} />
                </span>
                <span className="min-w-0 flex-1 pr-4">
                  <span className="block truncate text-sm font-bold text-[var(--pos-text)]">{waiter.label}</span>
                  {waiter.phone ? <span className="block truncate text-[11px] text-[var(--pos-muted)]">{waiter.phone}</span> : null}
                </span>
              </button>
            )
          })}
        </div>
      )}
    </Modal>
  )
}

function TableDialog({ close }) {
  const { cart, updateCart, tables, orders, editingOrder, refreshTables } = usePos()
  const allowTableId = editingOrder?.tableId || ''
  const floors = useMemo(() => groupTablesByFloor(tables), [tables])
  const initialFloor = floors.find((group) => group.tables.some((table) => table.id === cart.tableId))?.floor
    || floors[0]?.floor
    || ''
  const [floor, setFloor] = useState(initialFloor)
  const [loading, setLoading] = useState(true)
  const activeFloor = floors.find((group) => group.floor === floor) || floors[0]
  const activeTables = activeFloor?.tables || []

  useEffect(() => {
    let stop = false
    setLoading(true)
    refreshTables()
      .catch(() => {})
      .finally(() => {
        if (!stop) setLoading(false)
      })
    return () => {
      stop = true
    }
  }, [])

  useEffect(() => {
    if (!floor && floors[0]?.floor) setFloor(floors[0].floor)
  }, [floors, floor])

  const pick = (table) => {
    if (isTableLocked(table, { orders, allowTableId })) return
    updateCart({ tableId: table.id })
    close()
  }

  return (
    <Modal
      title="Choose a table"
      onClose={close}
      wide
      footer={(
        <>
          {cart.tableId ? (
            <Button onClick={() => { updateCart({ tableId: '' }); close() }}>Clear table</Button>
          ) : null}
          <Button variant="primary" onClick={close}>Done</Button>
        </>
      )}
    >
      {loading && tables.length === 0 ? (
        <ModuleLoader variant="panel" size="md" bordered label="Loading tables" />
      ) : tables.length === 0 ? (
        <EmptyNote emoji="🪑" title="No tables" />
      ) : (
        <div className="space-y-4">
          <div className="flex gap-2 overflow-x-auto pb-1">
            {floors.map((group) => {
              const selected = group.floor === (activeFloor?.floor || '')
              return (
                <button
                  key={group.floor}
                  type="button"
                  onClick={() => setFloor(group.floor)}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-xs font-semibold transition ${selected ? 'bg-[var(--pos-dark)] text-white' : 'border border-[var(--pos-border)] bg-white text-[var(--pos-text)] active:bg-[#eef3fb]'}`}
                >
                  {group.floor}
                  <span className={`inline-flex min-w-[1.35rem] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${selected ? 'bg-white/20 text-white' : 'bg-[#eef3fb] text-[var(--pos-muted)]'}`}>
                    {group.tables.length}
                  </span>
                </button>
              )
            })}
          </div>

          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
            {activeTables.map((table) => {
              const locked = isTableLocked(table, { orders, allowTableId })
              const shownStatus = locked && table.status === 'AVAILABLE' ? 'OCCUPIED' : table.status
              const meta = tableStatusMeta[shownStatus] || tableStatusMeta.AVAILABLE
              const selected = cart.tableId === table.id
              const closed = locked
              return (
                <button
                  key={table.id}
                  type="button"
                  disabled={closed}
                  onClick={() => pick(table)}
                  className={`relative flex min-h-[64px] flex-col items-start justify-between rounded-[10px] border px-2 py-1.5 text-left transition ${
                    selected
                      ? 'border-[var(--pos-accent)] bg-[#f1f5f9] shadow-[0_0_0_1px_var(--pos-accent)]'
                      : closed
                        ? 'cursor-not-allowed border-[var(--pos-border)] bg-[#f8fafc] opacity-55'
                        : meta.tone === 'busy'
                          ? 'border-amber-200 bg-amber-50 active:scale-[0.98]'
                          : meta.tone === 'held'
                            ? 'border-sky-200 bg-sky-50 active:scale-[0.98]'
                            : 'border-[var(--pos-border)] bg-white active:scale-[0.98] active:bg-[#f8fbff]'
                  }`}
                >
                  {selected && (
                    <span className="absolute right-1 top-1 grid h-4 w-4 place-items-center rounded-full bg-[var(--pos-accent)] text-white">
                      <Check size={10} strokeWidth={3} />
                    </span>
                  )}
                  <div className="flex w-full min-w-0 items-center gap-1.5 pr-3">
                    <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-md ${selected ? 'bg-[var(--pos-accent)] text-white' : 'bg-[#eef3fb] text-[var(--pos-accent)]'}`}>
                      <Armchair size={13} />
                    </span>
                    <p className="truncate text-xs font-bold text-[var(--pos-text)]">{table.label}</p>
                  </div>
                  <div className="mt-1 flex w-full items-center justify-between gap-1">
                    <span className={`rounded-full px-1.5 py-px text-[9px] font-bold uppercase tracking-wide ${
                      meta.tone === 'busy' ? 'bg-amber-100 text-amber-800'
                        : meta.tone === 'held' ? 'bg-sky-100 text-sky-800'
                          : meta.tone === 'closed' ? 'bg-slate-200 text-slate-600'
                            : 'bg-emerald-100 text-emerald-800'
                    }`}
                    >
                      {meta.label}
                    </span>
                    {table.capacity ? (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-[var(--pos-muted)]">
                        <Users size={10} />
                        {table.capacity}
                      </span>
                    ) : null}
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </Modal>
  )
}

function TypeDialog({ close }) {
  const { cart, setOrderType, orderTypes } = usePos()
  return (
    <Modal title="Order type" onClose={close}>
      <div className="flex flex-wrap gap-2">
        {orderTypes.map((type) => (
          <Chip key={type.code} className="uppercase" active={cart.orderType === type.code} onClick={() => { setOrderType(type); close() }}>
            {type.label}
          </Chip>
        ))}
      </div>
    </Modal>
  )
}

function ItemDialog({ editor, close, onAdd, onUpdate }) {
  const { product, line } = editor
  const initialVariationId = line?.variationId || null
  const [variationId, setVariationId] = useState(initialVariationId)
  const [choiceMap, setChoiceMap] = useState(() => hydrateChoiceMap(
    lineGroups(product, product.variations.find((item) => item.id === initialVariationId) || null),
    line?.choiceMap || {},
  ))
  const [addonIds, setAddonIds] = useState(line?.addonIds || [])
  const [qty, setQty] = useState(line?.qty || 1)
  const [instructions, setInstructions] = useState(line?.instructions || '')
  const variation = product.variations.find((item) => item.id === variationId) || null
  const groups = lineGroups(product, variation)
  const draft = { variationId, choiceMap, addonIds, qty, instructions }
  const preview = buildLine(product, draft)
  const blocked = requiredFieldsOpen(product, variationId, groups, choiceMap)

  const save = () => {
    if (blocked || choiceGroupError(groups, choiceMap)) return
    if (line) onUpdate(line.id, preview)
    else onAdd(preview)
    close()
  }

  return (
    <Modal
      title={line ? 'Edit item' : product.name}
      onClose={close}
      wide
      footer={(
        <>
          {blocked && (
            <p className="mr-auto self-center text-xs font-semibold text-[#b45309]">Please fill all required fields</p>
          )}
          <Button onClick={close}>Cancel</Button>
          <Button variant="primary" disabled={blocked} onClick={save}>{line ? 'Update' : 'Add'} · {money(preview.unitPrice * qty)}</Button>
        </>
      )}
    >
      <div className="space-y-4">
        <DealLines source={product} className="space-y-0.5 text-sm text-[var(--pos-muted)]" />
        {product.variations.length > 0 && (
          <div>
            <p className="mb-2 flex items-center gap-2 text-xs font-medium text-[#64748b]">
              Size
              {!variationId && <span className="font-semibold text-[#b45309]">Required</span>}
            </p>
            <div className={`flex flex-wrap gap-2 rounded-xl p-1.5 ${variationId ? '' : 'bg-[#fffbeb]'}`}>
              {product.variations.map((option) => (
                <Chip key={option.id} active={variationId === option.id} onClick={() => setVariationId(option.id)}>
                  {option.name}
                  <span className={variationId === option.id ? 'text-white/80' : 'text-[var(--pos-muted)]'}>
                    PKR {money(product.price + (option.price || 0))}
                  </span>
                </Chip>
              ))}
            </div>
          </div>
        )}
        {groups.map((group) => {
          const limits = groupLimits(group)
          const picked = choiceIds(choiceMap[stateKey(group)])
          return (
            <ChoicePicker
              key={stateKey(group)}
              title={group.name}
              hint={group.owner ? `${group.owner}. ${choiceHint(group)}` : choiceHint(group)}
              required={limits.min > 0}
              pending={limits.min > 0 && picked.length < limits.min}
              options={group.options}
              selected={picked}
              onToggle={(optionId) => setChoiceMap((current) => toggleGroupChoice(current, group, optionId))}
            />
          )
        })}
        {product.addons.length > 0 && (
          <ChoicePicker
            title="Add-ons"
            hint="Optional."
            options={product.addons}
            selected={addonIds.map(String)}
            onToggle={(optionId) => setAddonIds((current) => (
              current.includes(optionId) ? current.filter((id) => id !== optionId) : [...current, optionId]
            ))}
          />
        )}
        <label className="block text-xs font-medium text-[var(--pos-muted)]">
          Item note
          <textarea
            value={instructions}
            onChange={(event) => setInstructions(event.target.value)}
            rows={2}
            placeholder="No onion, less spicy…"
            className="mt-2 w-full rounded-[var(--pos-radius)] border border-[var(--pos-border)] px-3 py-2 text-sm text-[var(--pos-text)] outline-none"
          />
        </label>
        <div className="flex items-center gap-3">
          <Button onClick={() => setQty((value) => Math.max(1, value - 1))}>−</Button>
          <span className="w-8 text-center text-base font-semibold">{qty}</span>
          <Button onClick={() => setQty((value) => value + 1)}>+</Button>
        </div>
      </div>
    </Modal>
  )
}

function OrderCalc({ totals, lines = [] }) {
  const { cart } = usePos()
  const deliveryLike = ['delivery', 'foodpanda', 'bite'].includes(channelFromOrderCode(cart.orderType))
  return (
    <div className="space-y-2 text-sm">
      {lines.length > 0 && (
        <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
          {lines.map((line, index) => (
            <div key={line.id || `${line.productId || 'line'}-${index}`} className="flex justify-between gap-3">
              <div className="min-w-0">
                <p>{line.qty} × {line.name}{lineMeta(line) ? ` · ${lineMeta(line)}` : ''}</p>
                <DealLines source={line} className="space-y-0.5 text-xs text-[var(--pos-muted)]" />
              </div>
              <span className="font-semibold tabular-nums">{money(line.unitPrice * line.qty)}</span>
            </div>
          ))}
        </div>
      )}
      <div className={`space-y-1.5 text-[var(--pos-muted)] ${lines.length ? 'border-t border-[var(--pos-border)] pt-2' : ''}`}>
        <CalcRow label="Subtotal" value={money(totals.subtotal)} />
        <CalcRow label="Discount" value={money(totals.discount)} />
        <CalcRow label="Taxable" value={money(totals.taxable)} />
        <CalcRow
          label={`${totals.taxInclusive ? 'Tax incl.' : 'Tax'} (${totals.taxPercent}%)`}
          value={money(totals.tax)}
        />
        <CalcRow label="Service" value={money(totals.service || 0)} />
        {deliveryLike && <CalcRow label="Delivery" value={`RS ${money(totals.delivery)}`} />}
        <div className="flex justify-between border-t border-[var(--pos-border)] pt-2 text-base font-bold text-[var(--pos-text)]">
          <span>Total</span>
          <span className="tabular-nums">{money(totals.total)}</span>
        </div>
      </div>
    </div>
  )
}

function CalcRow({ label, value }) {
  return (
    <div className="flex justify-between gap-3">
      <span>{label}</span>
      <span className="tabular-nums text-[var(--pos-text)]">{value}</span>
    </div>
  )
}

function PayDialog({ close, openDialog, payMethod, setPayMethod, take }) {
  const navigate = useNavigate()
  const { cart, placeOrder, toast, paymentTypes, updateCart, taxInclusive, cashTaxPercent, cardTaxPercent, serviceFee, deliveryFee, deliveryCharges, user, branchLabel, editingOrder, productById } = usePos()
  const editing = Boolean(editingOrder?.id)
  const payNowMethods = paymentTypes.filter((item) => item.kind !== 'later')
  const [method, setMethod] = useState(payMethod === 'later' && take ? 'later' : (payMethod && payMethod !== 'later' ? payMethod : payNowMethods[0]?.kind || 'cash'))
  const [paymentTypeId, setPaymentTypeId] = useState(() => {
    const match = paymentTypes.find((item) => item.id === cart.paymentTypeId)
      || payNowMethods.find((item) => item.kind === method)
      || payNowMethods[0]
    return match?.id || ''
  })
  const [busy, setBusy] = useState(false)
  const selectedPayment = method === 'later'
    ? paymentTypes.find((item) => item.kind === 'later')
    : (paymentTypes.find((item) => item.id === paymentTypeId)
      || payNowMethods.find((item) => item.kind === method))
  const totals = summarize(cart, resolveTaxPercent(selectedPayment, { cashTaxPercent, cardTaxPercent, method }), taxInclusive, { serviceFee, deliveryFee, hasTiers: deliveryCharges.length > 0 })
  const [received, setReceived] = useState(String(totals.total))
  const [cashPart, setCashPart] = useState('')
  const [cardPart, setCardPart] = useState('')
  const [wallet, setWallet] = useState('')
  const [txn, setTxn] = useState('')
  const [creditName, setCreditName] = useState(cart.customer)
  const [error, setError] = useState('')
  const [done, setDone] = useState(null)
  const receivedNum = Number(received) || 0
  const cashNum = Number(cashPart) || 0
  const cardNum = Number(cardPart) || 0
  const change = method === 'cash' ? Math.max(0, receivedNum - totals.total) : 0
  const suggestions = useMemo(() => cashSuggestions(totals.total), [totals.total])

  useEffect(() => {
    setReceived(String(totals.total))
  }, [totals.total, method, paymentTypeId])

  const choose = (item) => {
    const kind = item.kind || item.id
    setMethod(kind)
    setPaymentTypeId(item.id)
    setPayMethod(kind)
    updateCart({ paymentTypeId: item.id })
    setError('')
  }

  const charge = async () => {
    if (busy) return
    if (!cart.lines.length) {
      toast('Add a dish to start the order', 'warn')
      return
    }
    const channel = channelFromOrderCode(cart.orderType)
    if (channel === 'dine-in' && !cart.tableId) {
      if (typeof openDialog === 'function') openDialog('table')
      else toast('Choose a table', 'warn')
      return
    }
    if (['delivery', 'foodpanda', 'bite'].includes(channel) && !String(cart.address || '').trim()) {
      if (typeof openDialog === 'function') openDialog('customer')
      else toast('Add a delivery address', 'warn')
      return
    }
    if ((channel === 'foodpanda' || channel === 'bite') && !String(cart.externalRef || '').trim()) {
      toast('Add the platform order number', 'warn')
      return
    }
    if (method === 'cash' && receivedNum < totals.total) {
      setError('Amount received is less than the total')
      return
    }
    if ((method === 'easypaisa' || method === 'jazzcash') && (!wallet.trim() || !txn.trim())) {
      setError('Add the wallet number and transaction id')
      return
    }
    if (method === 'mixed' && cashNum + cardNum !== totals.total) {
      setError('Cash and card must add up to the total')
      return
    }
    if (method === 'credit' && !creditName.trim()) {
      setError('Add the account name for credit')
      return
    }
    const payment = {
      method,
      paymentTypeId: selectedPayment?.id || paymentTypeId,
      taxPercent: totals.taxPercent,
      tax: totals.tax,
      status: method === 'later'
        ? 'unpaid'
        : method === 'credit'
          ? (receivedNum > 0 && receivedNum < totals.total ? 'partial' : receivedNum >= totals.total ? 'paid' : 'credit')
          : 'paid',
      received: method === 'later' ? 0 : method === 'mixed' ? totals.total : method === 'cash' || method === 'credit' ? receivedNum : totals.total,
      change: method === 'cash' ? Math.max(0, receivedNum - totals.total) : 0,
      cashAmount: method === 'cash' ? totals.total : method === 'mixed' ? cashNum : method === 'credit' ? Math.min(receivedNum, totals.total) : 0,
      cardAmount: method === 'card' ? totals.total : method === 'mixed' ? cardNum : 0,
      balance: method === 'later' ? totals.total : method === 'credit' ? Math.max(0, totals.total - receivedNum) : 0,
    }
    const wasEditing = editing
    const printCtx = {
      user,
      branchLabel,
      restaurant: user?.restaurant || {},
      productById,
    }
    let invoiceWindow = null
    if (!usesQzTray(user)) {
      try {
        invoiceWindow = preparePrintWindow()
        armCustomerPrintWindow(invoiceWindow)
      } catch (error) {
        toast(error.message || 'Allow pop-ups to print the invoice', 'bad')
        return
      }
    }
    setBusy(true)
    try {
      const order = await placeOrder({ ...payment, wallet, txn })
      if (order?.offline) {
        const win = consumeArmedPrintWindow() || invoiceWindow
        if (win) printInvoice('customer', { ...order, change, amountReturn: change, received: payment.received }, printCtx, win)
      }
      setPayMethod('cash')
      if (wasEditing) {
        close()
        navigate('/orders')
        return
      }
      setDone({
        ...order,
        change,
        amountReturn: Number(order?.amountReturn) || change,
        received: Number(order?.received) || payment.received,
      })
    } catch (err) {
      consumeArmedPrintWindow()
      invoiceWindow?.close()
      setError(err.message || 'Payment did not go through')
    } finally {
      setBusy(false)
    }
  }

  if (!take) {
    return (
      <Modal title="Payment method" onClose={close} footer={<Button variant="primary" onClick={close}>Done</Button>}>
        <div className="space-y-4">
          <OrderCalc totals={totals} />
          <div className="grid grid-cols-2 gap-2">
            {payNowMethods.map((item) => (
              <Button key={item.id} variant={paymentTypeId === item.id || method === item.kind ? 'dark' : 'secondary'} onClick={() => choose(item)}>
                <span className="flex flex-col items-center leading-tight">
                  <span>{item.label}</span>
                  <span className="text-[10px] font-medium opacity-80">Tax {item.tax}%</span>
                </span>
              </Button>
            ))}
          </div>
        </div>
      </Modal>
    )
  }

  if (done) {
    const printCtx = { user, branchLabel, restaurant: user?.restaurant || {}, productById }
    return (
      <Modal
        title="Ticket sent"
        onClose={close}
        footer={(
          <>
            <Button onClick={close}>New order</Button>
            {!usesQzTray(user) && (
              <Button
                variant="primary"
                onClick={() => {
                  try {
                    const win = preparePrintWindow()
                    printInvoice('customer', done, printCtx, win)
                  } catch (error) {
                    toast(error.message || 'Could not print', 'bad')
                  }
                }}
              >
                Print customer
              </Button>
            )}
          </>
        )}
      >
        <div className="space-y-3 text-sm">
          <p className="font-semibold">{orderLabel(done)} is on the kitchen pass</p>
          <p>Total {money(done.amount)}</p>
          <p className="capitalize">Method {done.paymentMethod}</p>
          {(done.change > 0 || done.amountReturn > 0) && <p>Change {money(done.change || done.amountReturn)}</p>}
          {done.paymentStatus === 'unpaid' && <p>Place order · due {money(done.balance)}</p>}
          {!usesQzTray(user) && (
            <div className="grid gap-2 pt-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--pos-muted)]">Print invoice</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {INVOICE_TYPES.map((item) => (
                  <Button
                    key={item.id}
                    variant="secondary"
                    onClick={() => {
                      try {
                        const win = preparePrintWindow()
                        printInvoice(item.id, done, printCtx, win)
                      } catch (error) {
                        toast(error.message || 'Could not print', 'bad')
                      }
                    }}
                  >
                    {item.label}
                  </Button>
                ))}
              </div>
            </div>
          )}
        </div>
      </Modal>
    )
  }

  if (method === 'later') {
    return (
      <Modal
        title="Place order"
        onClose={close}
        footer={(
          <>
            <Button onClick={close}>Cancel</Button>
            <Button variant="dark" onClick={charge} disabled={busy}>{busy ? <><BusySpinner /> Place order</> : <>Place order · {money(totals.total)}</>}</Button>
          </>
        )}
      >
        <div className="space-y-4">
          <OrderCalc totals={totals} lines={cart.lines} />
          <p className="text-sm text-[var(--pos-muted)]">
            The ticket goes to the kitchen unpaid. The full amount stays due until payment is collected.
          </p>
          {error && <p className="text-sm font-semibold text-[var(--pos-danger)]">{error}</p>}
        </div>
      </Modal>
    )
  }

  return (
    <Modal
      title="Complete order"
      onClose={close}
      wide
      footer={(
        <>
          <Button onClick={close}>Cancel</Button>
          <Button variant="success" onClick={charge} disabled={busy}>{busy ? <><BusySpinner /> Complete</> : <>Complete {money(totals.total)}</>}</Button>
        </>
      )}
    >
      <div className="grid gap-4 md:grid-cols-2">
        <OrderCalc totals={totals} lines={cart.lines} />
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {payNowMethods.map((item) => (
              <Button key={item.id} variant={paymentTypeId === item.id || method === item.kind ? 'dark' : 'secondary'} onClick={() => choose(item)}>
                <span className="flex flex-col items-center leading-tight">
                  <span>{item.label}</span>
                  <span className="text-[10px] font-medium opacity-80">Tax {item.tax}%</span>
                </span>
              </Button>
            ))}
          </div>
          {(method === 'cash' || method === 'credit') && (
            <>
              <Field label="Received" value={received} onChange={(next) => setReceived(numericText(next))} />
              {method === 'cash' && (
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => setReceived(String(totals.total))}>Exact</Button>
                  {suggestions.map((amount) => (
                    <Button key={amount} onClick={() => setReceived(String(amount))}>{money(amount)}</Button>
                  ))}
                </div>
              )}
              {method === 'cash' && <p className="text-sm text-[var(--pos-muted)]">Change {money(change)}</p>}
            </>
          )}
          {method === 'mixed' && (
            <div className="grid grid-cols-2 gap-2">
              <Field label="Cash" value={cashPart} onChange={(next) => setCashPart(numericText(next))} />
              <Field label="Card" value={cardPart} onChange={(next) => setCardPart(numericText(next))} />
            </div>
          )}
          {(method === 'easypaisa' || method === 'jazzcash') && (
            <>
              <Field label="Wallet number" value={wallet} onChange={setWallet} />
              <Field label="Transaction id" value={txn} onChange={setTxn} />
            </>
          )}
          {method === 'card' && <Field label="Approval code" value={txn} onChange={setTxn} />}
          {method === 'credit' && <Field label="Account name" value={creditName} onChange={setCreditName} />}
          {error && <p className="text-sm font-semibold text-[var(--pos-danger)]">{error}</p>}
        </div>
      </div>
    </Modal>
  )
}

function SaveDialog({ close }) {
  const { cart, paymentTypes, taxInclusive, cashTaxPercent, cardTaxPercent, serviceFee, deliveryFee, deliveryCharges } = usePos()
  const selectedPayment = paymentTypes.find((item) => item.id === cart.paymentTypeId)
  const totals = summarize(cart, resolveTaxPercent(selectedPayment, { cashTaxPercent, cardTaxPercent, method: selectedPayment?.kind }), taxInclusive, { serviceFee, deliveryFee, hasTiers: deliveryCharges.length > 0 })
  return (
    <Modal title="Ticket kept" onClose={close} footer={<Button variant="primary" onClick={close}>Keep open</Button>}>
      <p className="text-sm text-[var(--pos-muted)]">
        {cart.lines.length
          ? `${cart.lines.length} item${cart.lines.length === 1 ? '' : 's'} stay on this counter until you take payment or clear the ticket. Total ${money(totals.total)}.`
          : 'Add a dish first. An empty ticket has nothing to keep.'}
      </p>
    </Modal>
  )
}

function OrderNoteDialog({ close }) {
  const { cart, updateCart } = usePos()
  const [notes, setNotes] = useState(cart.notes || '')
  return (
    <Modal
      title="Order note"
      onClose={close}
      footer={(
        <>
          <Button onClick={close}>Cancel</Button>
          <Button
            variant="primary"
            onClick={() => {
              updateCart({ notes: notes.trim() })
              close()
            }}
          >
            Save note
          </Button>
        </>
      )}
    >
      <label className="block text-xs font-medium text-[var(--pos-muted)]">
        Note for this order
        <textarea
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          rows={4}
          placeholder="Pack separately, call on arrival…"
          className="mt-2 w-full rounded-[var(--pos-radius)] border border-[var(--pos-border)] px-3 py-2 text-sm text-[var(--pos-text)] outline-none"
        />
      </label>
    </Modal>
  )
}

function PrintDialog({ close }) {
  const { cart, user, branchLabel, productById, paymentTypes, taxInclusive, cashTaxPercent, cardTaxPercent, serviceFee, deliveryFee, deliveryCharges, toast, tables, editingOrder } = usePos()
  const selectedPayment = paymentTypes.find((item) => item.id === cart.paymentTypeId)
  const totals = summarize(cart, resolveTaxPercent(selectedPayment, { cashTaxPercent, cardTaxPercent, method: selectedPayment?.kind }), taxInclusive, { serviceFee, deliveryFee, hasTiers: deliveryCharges.length > 0 })
  const selectedTable = tables.find((table) => table.id === cart.tableId)
  const draftOrder = {
    orderNumber: editingOrder?.orderNumber || 'DRAFT',
    createdAt: Date.now(),
    type: cart.orderType,
    customer: cart.customer,
    phone: cart.phone,
    address: cart.address,
    table: selectedTable?.label || '',
    waiter: cart.waiter,
    rider: cart.rider,
    notes: cart.notes,
    taxInclusive,
    taxPercent: resolveTaxPercent(selectedPayment, { cashTaxPercent, cardTaxPercent, method: selectedPayment?.kind }),
    amount: totals.total,
    subtotal: totals.subtotal,
    taxAmount: totals.tax,
    discountAmount: Number(cart.discount) || 0,
    serviceCharge: totals.service,
    deliveryCharge: totals.delivery,
    paymentStatus: 'unpaid',
    items: cart.lines.map((line) => ({
      ...line,
      instructions: line.instructions || '',
    })),
    kitchenItems: kitchenAdditions(cart.lines),
  }

  const runPrint = (type) => {
    if (!cart.lines.length) return
    try {
      const win = preparePrintWindow()
      printInvoice(type, draftOrder, {
        user,
        branchLabel,
        restaurant: user?.restaurant || {},
        productById,
      }, win)
      close()
    } catch (error) {
      toast(error.message || 'Could not print', 'bad')
    }
  }

  return (
    <Modal title="Open order" onClose={close} footer={<Button onClick={close}>Close</Button>}>
      <div className="space-y-3">
        {cart.lines.length === 0 ? (
          <EmptyNote emoji="🧾" title="No items" className="py-6" />
        ) : (
          <>
            <div className="space-y-1 text-sm">
              {cart.lines.map((line) => (
                <div key={line.id} className="flex justify-between gap-3">
                  <div className="min-w-0">
                    <p>{line.qty} × {line.name}</p>
                    <DealLines source={line} className="space-y-0.5 text-xs text-[var(--pos-muted)]" />
                    {line.instructions ? <p className="text-[11px] text-[var(--pos-muted)]">Note: {line.instructions}</p> : null}
                  </div>
                  <span>{money(line.unitPrice * line.qty)}</span>
                </div>
              ))}
              <p className="pt-2 font-bold">Total {money(totals.total)}</p>
            </div>
            <div className="grid gap-2">
              {INVOICE_TYPES.map((item) => (
                <Button key={item.id} variant={item.id === 'kitchen' ? 'primary' : 'secondary'} onClick={() => runPrint(item.id)}>
                  Print {item.label}
                </Button>
              ))}
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}

function TicketList({ close, mode }) {
  const { orders, history, offline } = usePos()
  const navigate = useNavigate()
  const rows = useMemo(() => {
    if (mode === 'history') return history
    // Today board: unpaid stay after day close; no calendar-date filter.
    const open = orders.filter((order) => !isClosedOnToday(order))
    if (!offline) return open
    const seen = new Set(open.map((order) => order.id))
    const packed = history.filter((order) => (
      !seen.has(order.id) && isPackedOrder(order) && sameDay(order.createdAt, Date.now())
    ))
    return [...open, ...packed].sort((a, b) => b.createdAt - a.createdAt)
  }, [history, mode, orders, offline])

  return (
    <Modal
      title={mode === 'history' ? 'History' : 'Today’s orders'}
      onClose={close}
      footer={(
        <Button variant="primary" onClick={() => { close(); navigate(mode === 'history' ? '/history' : '/orders') }}>
          Open full list
        </Button>
      )}
    >
      {rows.length === 0 && <EmptyNote emoji="🧾" title="No orders" className="py-6" />}
      <ul className="space-y-2">
        {rows.map((order) => (
          <li key={order.id} className="rounded-[var(--pos-radius)] border border-[var(--pos-border)] px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold">{orderLabel(order)}</p>
              <p className="font-semibold tabular-nums">{money(order.amount)}</p>
            </div>
            <p className="mt-1 text-xs text-[var(--pos-text)]">{itemsLabel(order)}</p>
            <p className="text-xs text-[var(--pos-muted)]">{order.customer || 'Walk-in'} · {formatTime(order.createdAt)} · {prepLabel(order.prepStatus)} · {order.paymentStatus}</p>
          </li>
        ))}
      </ul>
    </Modal>
  )
}

function BellDialog({ close }) {
  const pending = usePendingOrders()
  const title = pending.count > 0 ? `Notifications · ${pending.count} pending` : 'Notifications'
  return (
    <Modal title={title} onClose={close} footer={<Button onClick={close}>Close</Button>}>
      <PendingOrdersPanel />
    </Modal>
  )
}

function NavDialog({ close }) {
  const navigate = useNavigate()
  const { signOut, can } = usePos()
  const go = (path) => {
    close()
    navigate(path)
  }
  return (
    <Modal title="Menu" onClose={close}>
      <div className="grid gap-2">
        {can('order:read') && <Button onClick={() => go('/orders')}>Today’s orders</Button>}
        {can('kitchen:read') && <Button onClick={() => go('/kitchen')}>Kitchen</Button>}
        <Button onClick={() => go('/more')}>More tools</Button>
        <Button onClick={() => go('/settings')}>Layout settings</Button>
        <Button variant="danger" onClick={async () => { close(); await signOut() }}>Log out</Button>
      </div>
    </Modal>
  )
}

function Field({ label, value, onChange }) {
  return (
    <label className="block text-xs font-medium text-[var(--pos-muted)]">
      {label}
      <input value={value} onChange={(event) => onChange(event.target.value)} className="mt-2 h-12 w-full rounded-[var(--pos-radius)] border border-[var(--pos-border)] px-3 text-sm font-medium normal-case tracking-normal text-[var(--pos-text)] outline-none focus:border-[var(--pos-accent)]" />
    </label>
  )
}

function ChoiceRow({ label, children }) {
  return (
    <div>
      <p className="mb-2 text-xs font-medium text-[var(--pos-muted)]">{label}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  )
}

function Picker({ label, options, value, onChange }) {
  return (
    <div>
      <p className="mb-2 text-xs font-medium text-[var(--pos-muted)]">{label}</p>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const id = option.id ?? option
          const text = option.label ?? option
          return <Chip key={id} active={value === id} onClick={() => onChange(id)}>{text}</Chip>
        })}
      </div>
    </div>
  )
}

