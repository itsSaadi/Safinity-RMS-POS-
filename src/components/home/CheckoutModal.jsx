import { useMemo, useState } from 'react'
import { Banknote, Check, CreditCard, Smartphone, Wallet, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { resolveTaxPercent, summarize, usePos } from '../../context/PosContext'
import { cashSuggestions, lineMeta, numericText, orderLabel, pkr } from '../../utils/format'
import { INVOICE_TYPES, preparePrintWindow, printInvoice } from '../../utils/printInvoice'
import { armCustomerPrintWindow, consumeArmedPrintWindow } from '../../printing/printOrder'
import { usesQzTray } from '../../printing/printSettings'
import Overlay from '../ui/Overlay'
import DealLines from '../ui/DealLines'
import { BusySpinner } from '../ui/ModuleLoader'

export default function CheckoutModal({ onClose }) {
  const navigate = useNavigate()
  const { cart, placeOrder, paymentTypes, updateCart, taxInclusive, cashTaxPercent, cardTaxPercent, serviceFee, deliveryFee, deliveryCharges, orderChannel, user, branchLabel, toast, editingOrder, productById } = usePos()
  const editing = Boolean(editingOrder?.id)
  const selectedPayment = paymentTypes.find((item) => item.id === cart.paymentTypeId)
    || paymentTypes.find((item) => item.kind === (paymentTypes[0]?.kind))
    || paymentTypes[0]
  const [method, setMethod] = useState(() => paymentTypes.find((item) => item.id === cart.paymentTypeId)?.kind || paymentTypes[0]?.kind || 'cash')
  const [paymentTypeId, setPaymentTypeId] = useState(() => selectedPayment?.id || '')
  const activePayment = paymentTypes.find((item) => item.id === paymentTypeId)
    || paymentTypes.find((item) => item.kind === method)
    || selectedPayment
  const totals = summarize(
    cart,
    resolveTaxPercent(activePayment, { cashTaxPercent, cardTaxPercent, method: activePayment?.kind || method }),
    taxInclusive,
    { serviceFee, deliveryFee, hasTiers: deliveryCharges.length > 0 },
  )
  const [received, setReceived] = useState(String(totals.total))
  const [cashPart, setCashPart] = useState('')
  const [cardPart, setCardPart] = useState('')
  const [wallet, setWallet] = useState('')
  const [txn, setTxn] = useState('')
  const [creditName, setCreditName] = useState(cart.customer)
  const [error, setError] = useState('')
  const [done, setDone] = useState(null)
  const [busy, setBusy] = useState(false)

  const receivedNum = Number(received) || 0
  const cashNum = Number(cashPart) || 0
  const cardNum = Number(cardPart) || 0

  const change = method === 'cash' ? Math.max(0, receivedNum - totals.total) : 0
  const suggestions = useMemo(() => cashSuggestions(totals.total), [totals.total])
  const balance = useMemo(() => {
    if (method === 'credit') return Math.max(0, totals.total - receivedNum)
    if (method === 'cash') return Math.max(0, totals.total - receivedNum)
    return 0
  }, [method, receivedNum, totals.total])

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
    const activePayment = paymentTypes.find((item) => item.id === paymentTypeId)
      || paymentTypes.find((item) => item.kind === method)
      || selectedPayment
    const payment = {
      method,
      paymentTypeId: activePayment?.id || paymentTypeId,
      taxPercent: totals.taxPercent,
      status: method === 'credit' ? (receivedNum > 0 && receivedNum < totals.total ? 'partial' : receivedNum >= totals.total ? 'paid' : 'credit') : 'paid',
      received: method === 'mixed' ? totals.total : method === 'cash' || method === 'credit' ? receivedNum : totals.total,
      change,
      cashAmount: method === 'cash' ? totals.total : method === 'mixed' ? cashNum : method === 'credit' ? Math.min(receivedNum, totals.total) : 0,
      cardAmount: method === 'card' ? totals.total : method === 'mixed' ? cardNum : 0,
      balance: method === 'credit' ? Math.max(0, totals.total - receivedNum) : 0,
    }
    const wasEditing = editing
    const printCtx = {
      user,
      branchLabel,
      restaurant: user?.restaurant || {},
      productById,
    }
    let invoiceWindow = null
    if (wasEditing || !usesQzTray(user)) {
      try {
        invoiceWindow = preparePrintWindow()
        if (!wasEditing) armCustomerPrintWindow(invoiceWindow)
      } catch (error) {
        toast(error.message || 'Allow pop-ups to print the invoice', 'bad')
        return
      }
    }
    setBusy(true)
    try {
      const order = await placeOrder({ ...payment, wallet, txn })
      if (wasEditing) {
        try {
          printInvoice('customer', order, printCtx, invoiceWindow)
        } catch (error) {
          invoiceWindow?.close()
          toast(error.message || 'Could not print the invoice', 'bad')
        }
      } else if (order?.offline) {
        const win = consumeArmedPrintWindow() || invoiceWindow
        if (win) printInvoice('customer', order, printCtx, win)
      }
      if (wasEditing) {
        onClose?.()
        navigate('/orders')
        return
      }
      setDone({ ...order, change, wallet, txn, creditName })
    } catch (error) {
      consumeArmedPrintWindow()
      invoiceWindow?.close()
      setError(error.message || 'The order did not go through')
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    const printCtx = { user, branchLabel, restaurant: user?.restaurant || {}, productById }
    return (
      <Overlay onClose={onClose} className="max-w-lg rounded-[32px]">
        <div className="p-6">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-good/15 text-good">
            <Check size={28} />
          </div>
          <h2 className="mt-3 text-center font-display text-2xl">Ticket sent</h2>
          <p className="text-center text-sm text-muted">{orderLabel(done)} is on the kitchen pass</p>
          <div className="mt-5 space-y-2 rounded-3xl bg-soft p-4 text-sm">
            <div className="flex justify-between"><span>Total</span><strong>{pkr(done.amount)}</strong></div>
            <div className="flex justify-between"><span>Method</span><strong className="capitalize">{done.paymentMethod}</strong></div>
            {done.paymentMethod === 'cash' && <div className="flex justify-between"><span>Change</span><strong>{pkr(done.change)}</strong></div>}
            {done.balance > 0 && <div className="flex justify-between"><span>Balance</span><strong>{pkr(done.balance)}</strong></div>}
          </div>
          {!usesQzTray(user) && (
            <div className="mt-4 grid gap-2">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted">Print invoice</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {INVOICE_TYPES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      try {
                        printInvoice(item.id, done, printCtx)
                      } catch (error) {
                        toast(error.message || 'Could not print', 'bad')
                      }
                    }}
                    className="h-11 rounded-2xl bg-soft text-xs font-bold"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="mt-4 flex gap-2">
            {!usesQzTray(user) && (
              <button
                type="button"
                onClick={() => {
                  try {
                    printInvoice('customer', done, printCtx)
                  } catch (error) {
                    toast(error.message || 'Could not print', 'bad')
                  }
                }}
                className="h-12 flex-1 rounded-2xl bg-soft font-bold"
              >
                Print customer
              </button>
            )}
            <button type="button" onClick={onClose} className="h-12 flex-1 rounded-2xl bg-brand font-bold text-white">New order</button>
          </div>
        </div>
      </Overlay>
    )
  }

  return (
    <Overlay onClose={onClose} className="max-w-5xl rounded-t-[32px] sm:rounded-[32px]">
      <div className="grid max-h-[94vh] lg:grid-cols-[0.85fr_1.15fr]">
        <div className="border-b border-line p-5 lg:border-b-0 lg:border-r">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted">Order summary</p>
          <div className="mt-3 max-h-64 space-y-3 overflow-y-auto">
            {cart.lines.map((line) => (
              <div key={line.id} className="flex justify-between gap-3 text-sm">
                <div>
                  <p className="font-bold">{line.qty} × {line.name}</p>
                  {lineMeta(line) && <p className="text-xs text-muted">{lineMeta(line)}</p>}
                  <DealLines source={line} className="mt-0.5 space-y-0.5 text-xs text-muted" />
                </div>
                <p className="font-bold">{pkr(line.unitPrice * line.qty)}</p>
              </div>
            ))}
          </div>
          <div className="mt-4 space-y-1 border-t border-line pt-3 text-sm">
            <Mini label="Subtotal" value={pkr(totals.subtotal)} />
            <Mini label="Discount" value={pkr(totals.discount)} />
            <Mini label={totals.taxInclusive ? `Tax incl. (${totals.taxPercent}%)` : `Tax (${totals.taxPercent}%)`} value={pkr(totals.tax)} />
            <Mini label="Service" value={pkr(totals.service || 0)} />
            {['delivery', 'foodpanda', 'bite'].includes(orderChannel) && (
              <Mini label="Delivery" value={`RS ${Math.round(Number(totals.delivery) || 0).toLocaleString('en-PK')}`} />
            )}
          </div>
          <p className="mt-3 font-display text-3xl leading-none text-orange-500">{pkr(totals.total)}</p>
        </div>
        <div className="flex max-h-[94vh] flex-col p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-2xl">Payment</h2>
            <button type="button" aria-label="Close" onClick={onClose} className="grid h-11 w-11 place-items-center rounded-full bg-soft"><X /></button>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {paymentTypes.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setMethod(item.kind)
                  setPaymentTypeId(item.id)
                  updateCart({ paymentTypeId: item.id })
                  setError('')
                }}
                className={`flex h-20 flex-col items-start justify-between rounded-3xl border px-3 py-3 text-left ${paymentTypeId === item.id || method === item.kind ? 'border-[#16a34a] bg-[#16a34a] text-white' : 'border-line'}`}
              >
                <PayIcon id={item.kind} />
                <span className="text-sm font-extrabold">{item.label}</span>
              </button>
            ))}
          </div>
          <div className="mt-4 space-y-3">
            {(method === 'cash' || method === 'credit') && (
              <>
                <Field label={method === 'cash' ? 'Amount received' : 'Amount received now'} value={received} onChange={(next) => setReceived(numericText(next))} />
                {method === 'cash' && (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => setReceived(String(totals.total))} className="rounded-full bg-soft px-3 py-2 text-xs font-bold">Exact</button>
                    {suggestions.map((amount) => (
                      <button key={amount} type="button" onClick={() => setReceived(String(amount))} className="rounded-full bg-soft px-3 py-2 text-xs font-bold">{pkr(amount)}</button>
                    ))}
                  </div>
                )}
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
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 rounded-3xl bg-soft p-3 text-center">
            <Stat label="Received" value={pkr(method === 'mixed' ? cashNum + cardNum : method === 'card' || method === 'easypaisa' || method === 'jazzcash' ? totals.total : receivedNum)} />
            <Stat label="Balance" value={pkr(method === 'credit' ? balance : method === 'cash' ? Math.max(0, totals.total - receivedNum) : 0)} />
            <Stat label="Change" value={pkr(change)} />
          </div>
          {error && <p className="mt-3 text-sm font-bold text-red-500">{error}</p>}
          <button type="button" onClick={charge} disabled={busy} className="mt-4 inline-flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#16a34a] text-base font-extrabold text-white disabled:opacity-60">
            {busy ? <BusySpinner /> : null}
            {method === 'later' ? `Place order · ${pkr(totals.total)} due` : `Complete · ${pkr(totals.total)}`}
          </button>
        </div>
      </div>
    </Overlay>
  )
}

function PayIcon({ id }) {
  const map = { cash: Banknote, card: CreditCard, easypaisa: Smartphone, jazzcash: Smartphone, mixed: Wallet, credit: Wallet }
  const Icon = map[id] || Banknote
  return <Icon size={18} />
}

function Field({ label, value, onChange }) {
  return (
    <label className="block text-[11px] font-bold uppercase tracking-[0.14em] text-muted">
      {label}
      <input value={value} onChange={(event) => onChange(event.target.value)} className="mt-1 h-12 w-full rounded-2xl border border-line bg-bg px-3 text-sm font-semibold normal-case tracking-normal text-ink outline-none focus:border-orange-400" />
    </label>
  )
}

function Mini({ label, value }) {
  return <div className="flex justify-between text-muted"><span>{label}</span><span className="font-semibold text-ink">{value}</span></div>
}

function Stat({ label, value }) {
  return (
    <div>
      <p className="text-[10px] font-bold uppercase tracking-wide text-muted">{label}</p>
      <p className="text-sm font-extrabold">{value}</p>
    </div>
  )
}
