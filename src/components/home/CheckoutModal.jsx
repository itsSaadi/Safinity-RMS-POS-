import { useMemo, useState } from 'react'
import { Banknote, CreditCard, Smartphone, Wallet, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { resolveTaxPercent, summarize, usePos } from '../../context/PosContext'
import { cashSuggestions, numericText, pkr } from '../../utils/format'
import { kitchenAdditions, printInvoice } from '../../utils/printInvoice'
import { armPlacePrintWindows, consumeArmedKitchenWindow, consumeArmedPrintWindow } from '../../printing/printOrder'
import Overlay from '../ui/Overlay'
import { BusySpinner } from '../ui/ModuleLoader'

export default function CheckoutModal({ onClose }) {
  const navigate = useNavigate()
  const { cart, placeOrder, paymentTypes, updateCart, taxInclusive, cashTaxPercent, cardTaxPercent, serviceFee, deliveryFee, deliveryCharges, orderChannel, user, branchLabel, toast, editingOrder, productById, kitchenEnabled } = usePos()
  const editing = Boolean(editingOrder?.id)
  const payNowMethods = paymentTypes.filter((item) => item.kind !== 'later')
  const selectedPayment = payNowMethods.find((item) => item.id === cart.paymentTypeId)
    || payNowMethods.find((item) => item.kind === (payNowMethods[0]?.kind))
    || payNowMethods[0]
  const [method, setMethod] = useState(() => {
    const kind = paymentTypes.find((item) => item.id === cart.paymentTypeId)?.kind
    return kind && kind !== 'later' ? kind : (payNowMethods[0]?.kind || 'cash')
  })
  const [paymentTypeId, setPaymentTypeId] = useState(() => selectedPayment?.id || '')
  const activePayment = payNowMethods.find((item) => item.id === paymentTypeId)
    || payNowMethods.find((item) => item.kind === method)
    || selectedPayment
  const totals = summarize(
    cart,
    resolveTaxPercent(activePayment, { cashTaxPercent, cardTaxPercent, method: activePayment?.kind || method }),
    taxInclusive,
    { serviceFee, deliveryFee, hasTiers: deliveryCharges.length > 0 },
  )
  const [received, setReceived] = useState(String(totals.total))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const receivedNum = Number(received) || 0

  const change = method === 'cash' ? Math.max(0, receivedNum - totals.total) : 0
  const suggestions = useMemo(() => cashSuggestions(totals.total), [totals.total])
  const balance = method === 'cash' ? Math.max(0, totals.total - receivedNum) : 0

  const charge = async () => {
    if (busy) return
    if (orderChannel === 'dine-in' && !cart.tableId) {
      setError('Choose a table')
      return
    }
    if (['delivery', 'foodpanda', 'bite'].includes(orderChannel) && !String(cart.address || '').trim()) {
      setError('Add a delivery address')
      return
    }
    if (method === 'cash' && receivedNum < totals.total) {
      setError('Amount received is less than the total')
      return
    }
    const activePayment = paymentTypes.find((item) => item.id === paymentTypeId)
      || paymentTypes.find((item) => item.kind === method)
      || selectedPayment
    const payment = {
      method,
      paymentTypeId: activePayment?.id || paymentTypeId,
      taxPercent: totals.taxPercent,
      status: method === 'credit' ? 'credit' : 'paid',
      received: method === 'cash' ? receivedNum : method === 'credit' ? 0 : totals.total,
      change,
      cashAmount: method === 'cash' ? totals.total : 0,
      cardAmount: method === 'card' ? totals.total : 0,
      balance: method === 'credit' ? totals.total : 0,
    }
    const wasEditing = editing
    const skipKitchen = editing && !kitchenAdditions(cart.lines).length
    const printCtx = {
      user,
      branchLabel,
      restaurant: user?.restaurant || {},
      productById,
      kitchenEnabled,
    }
    let invoiceWindow = null
    let kitchenWindow = null
    try {
      // Arm once — placeOrder/printPlacedOrder reuses these (no second orphan popup).
      const armed = armPlacePrintWindows(user, { kitchen: !skipKitchen })
      invoiceWindow = armed.customer
      kitchenWindow = armed.kitchen
    } catch (error) {
      toast(error.message || 'Allow pop-ups to print the invoice', 'bad')
      return
    }
    setBusy(true)
    try {
      const order = await placeOrder({ ...payment, skipKitchen })
      if (order?.offline) {
        const win = consumeArmedPrintWindow() || invoiceWindow
        const kot = consumeArmedKitchenWindow() || kitchenWindow
        if (win) printInvoice('customer', order, printCtx, win)
        if (kot) printInvoice('kitchen', order, printCtx, kot)
      }
      onClose?.()
      if (wasEditing) navigate('/orders')
    } catch (error) {
      consumeArmedPrintWindow()
      consumeArmedKitchenWindow()
      invoiceWindow?.close()
      kitchenWindow?.close()
      setError(error.message || 'The order did not go through')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Overlay onClose={onClose} className="max-w-md rounded-t-2xl sm:rounded-2xl">
      <div className="flex max-h-[90vh] flex-col p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Payment</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="grid h-8 w-8 place-items-center rounded-full bg-soft"><X size={16} /></button>
        </div>
        <div className="mt-2 space-y-0.5 rounded-xl bg-soft px-3 py-2 text-xs">
          <Mini label="Subtotal" value={pkr(totals.subtotal)} />
          <Mini label="Discount" value={pkr(totals.discount)} />
          {totals.taxInclusive ? <Mini label="Taxable amount" value={pkr(totals.taxable)} /> : null}
          <Mini label={totals.taxInclusive ? `Tax incl. (${totals.taxPercent}%)` : `Tax (${totals.taxPercent}%)`} value={pkr(totals.tax)} />
          <Mini label="Service charges" value={pkr(totals.service || 0)} />
          {['delivery', 'foodpanda', 'bite'].includes(orderChannel) && (
            <Mini label="Delivery" value={`RS ${Math.round(Number(totals.delivery) || 0).toLocaleString('en-PK')}`} />
          )}
          <div className="flex justify-between border-t border-line pt-1.5 text-sm font-bold text-ink">
            <span>Total</span>
            <span className="text-orange-500">{pkr(totals.total)}</span>
          </div>
        </div>
        <div className="mt-2.5 grid grid-cols-3 gap-1.5">
          {payNowMethods.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setMethod(item.kind)
                setPaymentTypeId(item.id)
                updateCart({ paymentTypeId: item.id })
                setError('')
              }}
              className={`flex flex-col items-start justify-between gap-1 rounded-xl border px-2 py-2 text-left ${paymentTypeId === item.id || method === item.kind ? 'border-[#16a34a] bg-[#16a34a] text-white' : 'border-line'}`}
            >
              <PayIcon id={item.kind} />
              <span className="text-[11px] font-bold leading-tight">{item.label}</span>
            </button>
          ))}
        </div>
        <div className="mt-2.5 space-y-2">
          {method === 'cash' && (
            <>
              <Field label="Cash received" value={received} onChange={(next) => setReceived(numericText(next))} />
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => setReceived(String(totals.total))} className="rounded-lg bg-soft px-2 py-1 text-[11px] font-bold">Exact</button>
                {suggestions.map((amount) => (
                  <button key={amount} type="button" onClick={() => setReceived(String(amount))} className="rounded-lg bg-soft px-2 py-1 text-[11px] font-bold">{pkr(amount)}</button>
                ))}
              </div>
            </>
          )}
        </div>
        <div className="mt-2.5 grid grid-cols-3 gap-1.5 rounded-xl bg-soft px-2 py-2 text-center">
          <Stat label="Received" value={pkr(method === 'cash' ? receivedNum : method === 'credit' ? 0 : totals.total)} />
          <Stat label="Balance" value={pkr(method === 'credit' ? totals.total : balance)} />
          <Stat label="Change" value={pkr(change)} />
        </div>
        {error && <p className="mt-2 text-xs font-bold text-red-500">{error}</p>}
        <button type="button" onClick={charge} disabled={busy} className="mt-2.5 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#16a34a] text-sm font-bold text-white disabled:opacity-60">
          {busy ? <BusySpinner /> : null}
          {`Complete · ${pkr(totals.total)}`}
        </button>
      </div>
    </Overlay>
  )
}

function PayIcon({ id }) {
  const map = { cash: Banknote, card: CreditCard, easypaisa: Smartphone, jazzcash: Smartphone, mixed: Wallet, credit: Wallet }
  const Icon = map[id] || Banknote
  return <Icon size={14} />
}

function Field({ label, value, onChange }) {
  return (
    <label className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
      {label}
      <input value={value} onChange={(event) => onChange(event.target.value)} className="mt-1 h-9 w-full rounded-xl border border-line bg-bg px-2.5 text-xs font-semibold normal-case tracking-normal text-ink outline-none focus:border-orange-400" />
    </label>
  )
}

function Mini({ label, value }) {
  return <div className="flex justify-between text-muted"><span>{label}</span><span className="font-semibold text-ink">{value}</span></div>
}

function Stat({ label, value }) {
  return (
    <div>
      <p className="text-[9px] font-bold uppercase tracking-wide text-muted">{label}</p>
      <p className="text-xs font-bold">{value}</p>
    </div>
  )
}
