import { motion } from 'framer-motion'
import { Pencil, X } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { usePos } from '../../context/PosContext'
import { formatTime, lineMeta, lineName, orderLabel, pkr, prepLabel, typeLabel } from '../../utils/format'
import EmptyNote from '../EmptyNote'
import DealLines from '../ui/DealLines'
import PrintInvoiceMenu from './PrintInvoiceMenu'

export default function OrderDrawer({ order, onClose, readOnly = false, deskActions = false, allowPay = false, kitchenEnabled = true, onStatus }) {
  const { startCollect, cancelOrder, can, startEditOrder, canEditOrder, productById } = usePos()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const canCancel = !readOnly && can('order:cancel') && order.apiStatus !== 'CANCELLED' && order.prepStatus !== 'cancelled'
  const showEdit = !readOnly && canEditOrder(order)
  const waitingAdds = Boolean(order.hasPendingItems)
  const showPay = (!readOnly || allowPay || deskActions)
    && order.paymentStatus !== 'paid'
    && order.prepStatus !== 'cancelled'
    && !waitingAdds

  const onCancel = async () => {
    if (busy) return
    const reason = window.prompt('Cancel reason (optional)')
    if (reason === null) return
    setBusy(true)
    try {
      await cancelOrder(order.id, reason)
      onClose()
    } catch {
      // toast handled in context
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50">
      <button type="button" className="absolute inset-0 bg-ink/40" aria-label="Close details" onClick={onClose} />
      <motion.aside
        initial={{ x: 40, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        exit={{ x: 40, opacity: 0 }}
        className="absolute inset-y-0 right-0 flex w-[min(100%,360px)] flex-col bg-white shadow-dock"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#e8eef6] px-3.5 py-2.5">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#64748b]">{typeLabel(order.type)} · {order.source}</p>
            <h2 className="truncate text-base font-extrabold leading-tight text-[#0f172a]">{orderLabel(order)}</h2>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-[#e2e8f0] text-[#475569]"><X size={15} /></button>
        </div>
        <div className="flex flex-wrap gap-1 px-3.5 pt-2">
          <span className="rounded-full bg-[#f1f5f9] px-2 py-0.5 text-[10px] font-bold uppercase text-[#475569]">{prepLabel(order.prepStatus)}</span>
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${order.paymentStatus === 'paid' ? 'bg-[#16a34a] text-white' : 'bg-[#fff7ed] text-[#c2410c]'}`}>{order.paymentStatus}</span>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-1.5 px-3.5">
          <Meta label="Time" value={formatTime(order.createdAt)} />
          {order.table && <Meta label="Table" value={order.table} strong />}
          {order.waiter && <Meta label="Waiter" value={order.waiter} strong />}
          {order.rider && <Meta label="Rider" value={order.rider} />}
          {order.address && <Meta label="Address" value={order.address} />}
          {order.externalRef && <Meta label="Platform ref" value={order.externalRef} />}
          {(order.discountName || order.discountAmount > 0) && (
            <Meta
              label="Discount"
              value={[order.discountName, order.discountAmount ? pkr(order.discountAmount) : ''].filter(Boolean).join(' · ')}
            />
          )}
          {(order.voucherCode || order.voucherName) && (
            <Meta label="Voucher" value={[order.voucherCode, order.voucherName].filter(Boolean).join(' — ')} />
          )}
          {orderNote(order.notes) && <Meta label="Order note" value={orderNote(order.notes)} />}
        </div>
        <div className="mt-2 min-h-0 flex-1 space-y-1 overflow-y-auto px-3.5 pb-2">
          {!order.items?.length && <EmptyNote emoji="🍽️" title="No items" className="py-6" />}
          {waitingAdds ? (
            <p className="rounded-xl bg-[#fff7ed] px-2.5 py-2 text-[11px] font-bold text-[#c2410c]">
              Accept or reject added items first
            </p>
          ) : null}
          {(order.pendingItems || []).length ? (
            <div className="space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-wide text-[#c2410c]">Items added</p>
              {(order.pendingItems || []).map((item) => (
                <div key={item.id} className="rounded-xl border border-[#fed7aa] bg-[#fff7ed] px-2.5 py-1.5">
                  <div className="flex items-baseline justify-between gap-2 text-sm font-bold leading-tight text-[#0f172a]">
                    <span className="min-w-0 truncate">{item.qty} × {lineName(item)}</span>
                    <span className="shrink-0 text-xs">{pkr(item.unitPrice * item.qty)}</span>
                  </div>
                  {lineMeta(item) && <p className="mt-0.5 text-[11px] leading-4 text-[#64748b]">{lineMeta(item)}</p>}
                  {item.instructions && <p className="text-[11px] italic text-[#b45309]">“{item.instructions}”</p>}
                </div>
              ))}
            </div>
          ) : null}
          {(order.items || []).map((item) => (
            <div key={item.id} className="rounded-xl bg-[#f8fafc] px-2.5 py-1.5">
              <div className="flex items-baseline justify-between gap-2 text-sm font-bold leading-tight text-[#0f172a]">
                <span className="min-w-0 truncate">{item.qty} × {lineName(item)}</span>
                <span className="shrink-0 text-xs">{pkr(item.unitPrice * item.qty)}</span>
              </div>
              {lineMeta(item) && <p className="mt-0.5 text-[11px] leading-4 text-[#64748b]">{lineMeta(item)}</p>}
              <DealLines source={productById(item.productId) || item} className="mt-0.5 space-y-0 text-[11px] leading-4 text-[#64748b]" />
              {item.instructions && <p className="text-[11px] italic text-[#b45309]">“{item.instructions}”</p>}
              {item.station && <p className="text-[10px] font-bold uppercase tracking-wide text-[#94a3b8]">{item.station}</p>}
            </div>
          ))}
        </div>
        <div className="space-y-2 border-t border-[#e8eef6] px-3.5 py-2.5">
          <div className="flex items-baseline justify-between">
            <span className="text-xs text-[#64748b]">Total</span>
            <span className="text-lg font-extrabold leading-none text-[#0f172a]">{pkr(order.amount)}</span>
          </div>
          {order.balance > 0 && <p className="text-xs font-bold text-[#b45309]">Balance {pkr(order.balance)}</p>}
          {kitchenEnabled && deskActions && order.prepStatus !== 'cancelled' && (
            <label className="block text-[10px] font-bold uppercase tracking-wide text-[#64748b]">
              Status
              <select
                value={historyStatus(order.prepStatus)}
                onChange={(event) => onStatus?.(event.target.value)}
                aria-label="Change status"
                className="mt-1 h-9 w-full rounded-xl border border-[#e2e8f0] bg-white px-2 text-xs font-semibold normal-case tracking-normal text-[#0f172a] outline-none"
              >
                <option value="received">Received</option>
                <option value="preparing">Preparing</option>
                <option value="dispatched">Dispatched</option>
              </select>
            </label>
          )}
          <div className="grid grid-cols-2 gap-1.5">
            <PrintInvoiceMenu
              order={order}
              label="Print"
              className="w-full"
              buttonClassName="inline-flex h-9 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#bae6fd] bg-[#f0f9ff] text-xs font-bold text-[#0369a1]"
            />
            {!readOnly && showEdit && (
              <button
                type="button"
                onClick={() => {
                  if (startEditOrder(order)) {
                    onClose()
                    navigate('/')
                  }
                }}
                className="inline-flex h-9 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#fde68a] bg-[#fffbeb] px-2 text-xs font-bold text-[#b45309]"
              >
                <Pencil size={13} className="shrink-0" />
                Edit order
              </button>
            )}
            {showPay && (
              <button
                type="button"
                onClick={() => {
                  startCollect(order.id, order)
                  onClose()
                  navigate('/')
                }}
                className="inline-flex h-9 w-full items-center justify-center whitespace-nowrap rounded-xl bg-[#16a34a] px-2 text-xs font-bold text-white"
              >
                Take payment
              </button>
            )}
            {!readOnly && canCancel && (
              <button
                type="button"
                disabled={busy}
                onClick={onCancel}
                className="col-span-2 inline-flex h-9 w-full items-center justify-center rounded-xl bg-[#fef2f2] text-xs font-bold text-[#dc2626] disabled:opacity-60"
              >
                Cancel order
              </button>
            )}
          </div>
        </div>
      </motion.aside>
    </div>
  )
}

function orderNote(notes = '') {
  return String(notes || '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !/^Guest:\s+/i.test(line) && !/^Ref:\s+/i.test(line) && !/^\[payment\]/i.test(line))
    .join('\n')
    .trim()
}

function historyStatus(status) {
  const key = String(status || '').toLowerCase()
  if (key === 'preparing' || key === 'ready') return 'preparing'
  if (key === 'dispatched') return 'dispatched'
  return 'received'
}

function Meta({ label, value, strong = false }) {
  return (
    <div className="rounded-xl bg-[#f8fafc] px-2.5 py-1.5">
      <p className="text-[9px] font-bold uppercase tracking-wide text-[#94a3b8]">{label}</p>
      <p className={`text-xs leading-4 text-[#0f172a] ${strong ? 'font-extrabold' : 'font-semibold'}`}>{value}</p>
    </div>
  )
}
