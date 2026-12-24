import { useEffect, useMemo, useState } from 'react'
import { X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { usePos } from '../../context/PosContext'
import { armCustomerPrintWindow, consumeArmedPrintWindow } from '../../printing/printOrder'
import { usesQzTray } from '../../printing/printSettings'
import { preparePrintWindow } from '../../utils/printInvoice'
import { cashSuggestions, numericText, orderLabel, pkr, typeLabel } from '../../utils/format'
import { BusySpinner } from '../ui/ModuleLoader'

export default function CollectPayment() {
  const { collectingId } = usePos()
  if (!collectingId) return null
  return <CollectForm key={collectingId} orderId={collectingId} />
}

function CollectForm({ orderId }) {
  const navigate = useNavigate()
  const { orders, history, cancelCollect, settleOrder, paymentTypes, user } = usePos()
  const methods = paymentTypes.filter((item) => item.kind !== 'later')
  const order = orders.find((item) => item.id === orderId) || history.find((item) => item.id === orderId)
  const due = order ? Math.max(0, Number(order.balance) || Number(order.amount) - Number(order.received || 0)) : 0
  const [method, setMethod] = useState(methods[0]?.kind || 'cash')
  const [paymentTypeId, setPaymentTypeId] = useState(methods[0]?.id || '')
  const [received, setReceived] = useState(String(due))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const suggestions = useMemo(() => cashSuggestions(due), [due])

  useEffect(() => {
    setReceived(String(due))
  }, [due])

  if (!order) return null

  if (order.hasPendingItems) {
    return (
      <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
        <button type="button" aria-label="Close" className="absolute inset-0 bg-ink/45 backdrop-blur-[2px]" onClick={cancelCollect} />
        <div role="dialog" aria-modal="true" className="relative w-full max-w-md rounded-3xl bg-surface p-5 text-ink shadow-dock">
          <p className="text-base font-extrabold">{orderLabel(order)}</p>
          <p className="mt-2 text-sm font-semibold text-[#c2410c]">Accept or reject added items first</p>
          <button type="button" onClick={cancelCollect} className="mt-4 h-10 w-full rounded-xl bg-[#1e293b] text-sm font-bold text-white">Close</button>
        </div>
      </div>
    )
  }

  const receivedNum = Number(received) || 0
  const change = method === 'cash' ? Math.max(0, receivedNum - due) : 0

  const charge = async () => {
    if (busy) return
    if (method === 'cash' && receivedNum < due) {
      setError('Amount received is less than the balance')
      return
    }
    let preview = null
    if (!usesQzTray(user)) {
      try {
        preview = preparePrintWindow()
        armCustomerPrintWindow(preview)
      } catch (err) {
        setError(err.message || 'Allow pop-ups to print the invoice')
        return
      }
    }
    setBusy(true)
    try {
      await settleOrder(order.id, {
        method,
        paymentTypeId,
        received: method === 'cash' ? receivedNum : method === 'credit' ? 0 : due,
        change: method === 'cash' ? change : 0,
        cashAmount: method === 'cash' ? due : 0,
        cardAmount: method === 'card' ? due : 0,
      })
      navigate('/orders')
    } catch (err) {
      consumeArmedPrintWindow()
      preview?.close()
      setError(err.message || 'Payment failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-ink/45 backdrop-blur-[2px]" onClick={cancelCollect} />
      <div role="dialog" aria-modal="true" aria-label={`Pay ${orderLabel(order)}`} className="relative flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl bg-surface text-ink shadow-dock">
        <div className="flex items-start justify-between gap-3 px-5 pb-2 pt-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-orange-500">{typeLabel(order.type)} · {order.customer || 'Walk-in'}</p>
            <h2 className="text-xl font-semibold">{orderLabel(order)}</h2>
            <p className="text-sm text-muted">{order.table || 'No table'} · due {pkr(due)}</p>
          </div>
          <button type="button" aria-label="Close payment" onClick={cancelCollect} className="grid h-11 w-11 place-items-center rounded-full bg-soft">
            <X size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-3">
          <p className="text-2xl font-extrabold">{pkr(due)}</p>
          <div className="grid grid-cols-2 gap-2">
            {methods.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setMethod(item.kind)
                  setPaymentTypeId(item.id)
                  setError('')
                }}
                className={`h-12 rounded-2xl text-sm font-bold ${method === item.kind ? 'bg-[#16a34a] text-white' : 'bg-soft'}`}
              >
                {item.label}
              </button>
            ))}
          </div>
          {method === 'cash' && (
            <>
              <Field label="Cash received" value={received} onChange={(next) => setReceived(numericText(next))} />
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setReceived(String(due))} className="h-10 rounded-full bg-soft px-3 text-xs font-bold">Exact</button>
                {suggestions.map((amount) => (
                  <button key={amount} type="button" onClick={() => setReceived(String(amount))} className="h-10 rounded-full bg-soft px-3 text-xs font-bold">{pkr(amount)}</button>
                ))}
              </div>
              <p className="text-sm text-muted">Change {pkr(change)}</p>
            </>
          )}
          {error && <p className="text-sm font-bold text-red-500">{error}</p>}
        </div>
        <div className="flex justify-end gap-2 border-t border-line px-5 py-4">
          <button type="button" onClick={cancelCollect} className="h-12 rounded-2xl bg-soft px-4 text-sm font-bold">Cancel</button>
          <button type="button" onClick={charge} disabled={busy} className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-[#16a34a] px-4 text-sm font-bold text-white disabled:opacity-60">
            {busy ? <><BusySpinner /> Take</> : <>Take {pkr(due)}</>}
          </button>
        </div>
      </div>
    </div>
  )
}

function Field({ label, value, onChange }) {
  return (
    <label className="block text-[11px] font-bold uppercase tracking-[0.14em] text-muted">
      {label}
      <input value={value} onChange={(event) => onChange(event.target.value)} className="mt-1 h-12 w-full rounded-2xl border border-line bg-bg px-3 text-sm font-semibold normal-case tracking-normal text-ink outline-none" />
    </label>
  )
}
