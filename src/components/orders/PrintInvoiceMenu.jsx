import { useEffect, useRef, useState } from 'react'
import { Printer } from 'lucide-react'
import { usePos } from '../../context/PosContext'
import { armCustomerPrintWindow, printPlacedOrder } from '../../printing/printOrder'
import { usesQzTray } from '../../printing/printSettings'
import { INVOICE_TYPES, preparePrintWindow, printInvoice } from '../../utils/printInvoice'

export default function PrintInvoiceMenu({
  order,
  className = '',
  buttonClassName = '',
  label,
}) {
  const { user, branchLabel, toast, productById, branchId } = usePos()
  const [open, setOpen] = useState(false)
  const root = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const onPointer = (event) => {
      if (!root.current?.contains(event.target)) setOpen(false)
    }
    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  const ctx = {
    user,
    branchLabel,
    restaurant: user?.restaurant || {},
    productById,
  }

  const printCustomer = () => {
    setOpen(false)
    let customerWindow = null
    try {
      if (!usesQzTray(user)) {
        customerWindow = preparePrintWindow()
        armCustomerPrintWindow(customerWindow)
      }
      void printPlacedOrder(order, { ...ctx, toast, branchId: branchId || user?.branch?.id })
    } catch (error) {
      customerWindow?.close()
      toast(error.message || 'Could not print', 'bad')
    }
  }

  const printType = (type) => {
    setOpen(false)
    if (type === 'customer') {
      printCustomer()
      return
    }
    try {
      const win = preparePrintWindow()
      printInvoice(type, order, ctx, win)
    } catch (error) {
      toast(error.message || 'Could not print', 'bad')
    }
  }

  return (
    <div ref={root} className={`relative inline-flex ${className}`}>
      <button
        type="button"
        aria-label={label || 'Print'}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={buttonClassName || 'grid h-10 w-10 place-items-center rounded-xl border border-line bg-white text-ink shadow-sm'}
      >
        {label ? (
          <span className="inline-flex items-center justify-center gap-2">
            <Printer size={15} className="shrink-0" />
            <span className="truncate">{label}</span>
          </span>
        ) : (
          <Printer size={16} />
        )}
      </button>
      {open && (
        <div className="absolute bottom-full right-0 z-30 mb-1 min-w-[11rem] overflow-hidden rounded-xl border border-[#e2e8f0] bg-white py-1 shadow-[0_12px_30px_-18px_rgba(15,23,42,0.45)]">
          {INVOICE_TYPES.filter((item) => item.id !== 'kitchen').map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => printType(item.id)}
              className="flex w-full items-center px-3 py-2 text-left text-xs font-semibold text-[#0f172a] hover:bg-[#f8fafc]"
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
