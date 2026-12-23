import { Bike, NotebookPen, Percent, Printer, Table2, Trash2, UserRound, Users, X } from 'lucide-react'
import { channelFromOrderCode, needsItemReduceApproval } from '../api'
import { resolveTaxPercent, summarize, usePos } from '../context/PosContext'
import { useBranchGate } from '../components/BranchHours'
import EmptyBasket from '../components/EmptyBasket'
import Button from './Button'
import CartItem from './CartItem'
import Chip from './Chip'
import OrderSummary from './OrderSummary'
import TotalBar from './TotalBar'

export default function OrderPanel({ payMethod, onEdit, onCustomer, onTable, onWaiter, onRider, onPrint, onNote, onDiscount, onClear, onPayNow, onPayLater, onCancelEdit, onReduce }) {
  const { cart, updateCart, setOrderType, setQty, removeLine, paymentTypes, tables, waiters, riders, orderTypes, orderChannel, taxInclusive, cashTaxPercent, cardTaxPercent, serviceFee, deliveryFee, deliveryCharges, editingOrder, user } = usePos()
  const selectedPayment = paymentTypes.find((item) => item.id === cart.paymentTypeId)
    || paymentTypes.find((item) => item.kind === payMethod || item.id === payMethod)
  const totals = summarize(
    cart,
    resolveTaxPercent(selectedPayment, { cashTaxPercent, cardTaxPercent, method: selectedPayment?.kind || payMethod }),
    taxInclusive,
    { serviceFee, deliveryFee, hasTiers: deliveryCharges.length > 0 },
  )
  const countLabel = `${totals.count} item${totals.count === 1 ? '' : 's'}`
  const selectedTable = tables.find((table) => table.id === cart.tableId)
  const selectedWaiter = waiters.find((waiter) => waiter.id === cart.waiterId)
  const selectedRider = riders.find((rider) => rider.id === cart.riderId)
  const waiterLabel = selectedWaiter?.label || cart.waiter || 'Waiter'
  const tableLabel = selectedTable
    ? `${selectedTable.label} · ${selectedTable.floor || 'Main floor'}`
    : 'Table'
  const riderLabel = selectedRider?.name || cart.rider || 'Rider'
  const customerLabel = [cart.customer, cart.phone].filter(Boolean).join(' · ')
  const editing = Boolean(editingOrder?.id)
  const needsApproval = needsItemReduceApproval(user)
  const branchGate = useBranchGate()

  const askApproval = (line, qty) => {
    onReduce?.({ line, qty, removing: qty <= 0 })
  }

  const dropLine = (line) => {
    if (editing && needsApproval && line.fromOrder) {
      askApproval(line, 0)
      return
    }
    removeLine(line.id)
  }

  const changeQty = (line, next) => {
    const qty = Math.floor(Number(next) || 0)
    if (qty <= 0) {
      dropLine(line)
      return
    }
    if (editing && needsApproval && line.fromOrder && qty < (Number(line.originalQty) || line.qty)) {
      askApproval(line, qty)
      return
    }
    setQty(line.id, qty)
  }

  return (
    <section className="flex h-full min-h-0 w-full shrink-0 flex-col rounded-[var(--pos-radius)] border border-[var(--pos-border)] bg-white shadow-[var(--pos-shadow)] lg:w-[32%] lg:max-w-[400px]">
      <div className="flex items-center justify-between gap-2 px-3 pb-0.5 pt-2">
        <h2 className="text-base font-semibold">{editing ? `Edit ${editingOrder.orderNumber}` : 'New order'}</h2>
        <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5 text-xs text-[var(--pos-muted)]">
          <span className="shrink-0">{countLabel}</span>
          <button
            type="button"
            onClick={onClear}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-[var(--pos-border)] bg-white px-2.5 text-[11px] font-semibold text-[var(--pos-text)] active:bg-[#eef3fb]"
          >
            <Trash2 size={13} />
            Clear
          </button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1 px-3 pb-1.5">
        {orderChannel === 'dine-in' && (
          <button
            type="button"
            onClick={onTable}
            className={`inline-flex h-7 max-w-full items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold ${selectedTable ? 'border-[var(--pos-accent)] bg-[#f1f5f9] text-[var(--pos-text)]' : 'border-[var(--pos-border)] text-[var(--pos-text)] active:bg-[#eef3fb]'}`}
          >
            <Table2 size={15} className="shrink-0" />
            <span className="max-w-[10rem] truncate sm:max-w-[14rem]">{tableLabel}</span>
          </button>
        )}
        {orderChannel === 'dine-in' && (
          <div className={`inline-flex h-7 max-w-full items-center gap-1 rounded-full border py-0 pl-2.5 ${selectedWaiter || cart.waiter ? 'border-[var(--pos-accent)] bg-[#f1f5f9] pr-1' : 'border-[var(--pos-border)] pr-2.5'}`}>
            <button
              type="button"
              onClick={onWaiter}
              className="inline-flex min-w-0 items-center gap-1.5 text-[11px] font-semibold text-[var(--pos-text)]"
            >
              <Users size={15} className="shrink-0" />
              <span className="max-w-[10rem] truncate sm:max-w-[14rem]">{waiterLabel}</span>
            </button>
            {(selectedWaiter || cart.waiter) ? (
              <button
                type="button"
                aria-label="Clear waiter"
                onClick={() => updateCart({ waiterId: '', waiter: '' })}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-[var(--pos-muted)] active:bg-white/70"
              >
                <X size={12} />
              </button>
            ) : null}
          </div>
        )}
        {orderChannel === 'delivery' && (
          <div className={`inline-flex h-7 max-w-full items-center gap-1 rounded-full border py-0 pl-2.5 ${selectedRider || cart.rider ? 'border-[var(--pos-accent)] bg-[#f1f5f9] pr-1' : 'border-[var(--pos-border)] pr-2.5'}`}>
            <button
              type="button"
              onClick={onRider}
              className="inline-flex min-w-0 items-center gap-1.5 text-[11px] font-semibold text-[var(--pos-text)]"
            >
              <Bike size={15} className="shrink-0" />
              <span className="max-w-[10rem] truncate sm:max-w-[14rem]">{riderLabel}</span>
            </button>
            {(selectedRider || cart.rider) ? (
              <button
                type="button"
                aria-label="Clear rider"
                onClick={() => updateCart({ riderId: '', rider: '' })}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-[var(--pos-muted)] active:bg-white/70"
              >
                <X size={12} />
              </button>
            ) : null}
          </div>
        )}
        <div className={`inline-flex h-7 max-w-full items-center gap-1 rounded-full border py-0 pl-2.5 ${customerLabel ? 'border-[var(--pos-accent)] bg-[#f1f5f9] pr-1' : 'border-[var(--pos-border)] pr-2.5'}`}>
          <button
            type="button"
            onClick={onCustomer}
            className="inline-flex min-w-0 items-center gap-1.5 text-[11px] font-semibold text-[var(--pos-text)]"
          >
            <UserRound size={15} className="shrink-0" />
            <span className="max-w-[10rem] truncate sm:max-w-[14rem]">{customerLabel || 'Customer'}</span>
          </button>
          {customerLabel ? (
            <button
              type="button"
              aria-label="Clear customer"
              onClick={() => updateCart({ customerId: '', customer: '', phone: '', email: '', address: '' })}
              className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-[var(--pos-muted)] active:bg-white/70"
            >
              <X size={12} />
            </button>
          ) : null}
        </div>
      </div>
      <div className="flex flex-wrap gap-1 px-3 pb-1.5">
        {orderTypes.map((type) => (
          <Chip
            key={type.code}
            compact
            className="!h-7 uppercase"
            active={cart.orderType === type.code}
            onClick={() => {
              setOrderType(type)
              if (channelFromOrderCode(type.code) === 'dine-in') onTable?.()
            }}
          >
            {type.label}
          </Chip>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {cart.lines.length === 0 && (
          <div className="grid place-items-center px-4 py-4 text-center">
            <EmptyBasket className="h-24 w-24" />
            <p className="mt-1 text-sm font-semibold text-[#0f172a]">🧺 No items</p>
            <p className="mt-1 text-sm text-[var(--pos-muted)]">{branchGate.closed ? 'The branch is closed.' : 'Tap a product to start this order.'}</p>
          </div>
        )}
        {cart.lines.map((line) => (
          <CartItem
            key={line.id}
            line={line}
            onEdit={() => onEdit(line)}
            onQty={(qty) => changeQty(line, qty)}
            onRemove={() => dropLine(line)}
          />
        ))}
      </div>
      <OrderSummary totals={totals} />
      {cart.notes ? (
        <button type="button" onClick={onNote} className="mx-3 mb-1 rounded-xl bg-[#f8fafc] px-2.5 py-1.5 text-left text-[11px] text-[#475569]">
          Note: {cart.notes}
        </button>
      ) : null}
      {!editing ? (
        <div className="grid grid-cols-3 gap-1 px-3 pb-1.5">
          <Button className="h-8 min-h-0 gap-0.5 !border-transparent !bg-[#e0f2fe] px-1 text-[10px] !text-[#0369a1] whitespace-nowrap" onClick={onPrint}><Printer size={12} className="shrink-0" /> Open order</Button>
          <Button className="h-8 min-h-0 gap-0.5 !border-transparent !bg-[#f1f5f9] px-1 text-[10px] !text-[#334155] whitespace-nowrap" onClick={onNote}><NotebookPen size={12} className="shrink-0" /> Note</Button>
          <Button className="h-8 min-h-0 gap-0.5 !border-transparent !bg-[#f1f5f9] px-1 text-[10px] !text-[#334155] whitespace-nowrap" onClick={onDiscount}><Percent size={12} className="shrink-0" /> Discount</Button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-1 px-3 pb-1.5">
          <Button className="h-8 min-h-0 gap-1 !border-transparent !bg-[#f1f5f9] px-2 text-[11px] !text-[#334155]" onClick={onNote}><NotebookPen size={13} /> Note</Button>
          <Button className="h-8 min-h-0 gap-1 !border-transparent !bg-[#f1f5f9] px-2 text-[11px] !text-[#334155]" onClick={onDiscount}><Percent size={13} /> Discount</Button>
        </div>
      )}
      <TotalBar
        total={totals.total}
        editing={editing}
        onPrint={onPrint}
        onPayNow={onPayNow}
        onPayLater={onPayLater}
        onCancelEdit={onCancelEdit}
      />
    </section>
  )
}
