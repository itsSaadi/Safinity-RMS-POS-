import { Printer } from 'lucide-react'
import { usePos } from '../../context/PosContext'
import { preparePrintWindow, printInvoice } from '../../utils/printInvoice'

export default function PrintInvoiceMenu({
  order,
  className = '',
  buttonClassName = '',
  label,
}) {
  const { user, branchLabel, toast, productById } = usePos()

  const run = () => {
    const ctx = {
      user,
      branchLabel,
      restaurant: user?.restaurant || {},
      productById,
    }
    let customerWindow
    let provisionWindow
    try {
      customerWindow = preparePrintWindow()
      provisionWindow = preparePrintWindow()
      printInvoice('customer', order, ctx, customerWindow)
      printInvoice('provision', order, ctx, provisionWindow)
    } catch (error) {
      customerWindow?.close()
      provisionWindow?.close()
      toast(error.message || 'Could not print', 'bad')
    }
  }

  return (
    <div className={`relative inline-flex ${className}`}>
      <button
        type="button"
        aria-label={label || 'Print customer and provision invoices'}
        onClick={run}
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
    </div>
  )
}
