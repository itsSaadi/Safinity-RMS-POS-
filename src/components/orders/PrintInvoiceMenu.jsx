import { Printer } from 'lucide-react'
import { usePos } from '../../context/PosContext'
import { armCustomerPrintWindow, printPlacedOrder } from '../../printing/printOrder'
import { usesQzTray } from '../../printing/printSettings'
import { preparePrintWindow } from '../../utils/printInvoice'

export default function PrintInvoiceMenu({
  order,
  className = '',
  buttonClassName = '',
  label,
}) {
  const { user, branchLabel, toast, productById, branchId } = usePos()

  const printCustomer = () => {
    let customerWindow = null
    try {
      if (!usesQzTray(user)) {
        customerWindow = preparePrintWindow()
        armCustomerPrintWindow(customerWindow)
      }
      void printPlacedOrder(order, {
        user,
        branchLabel,
        restaurant: user?.restaurant || {},
        productById,
        toast,
        branchId: branchId || user?.branch?.id,
        printSlips: 'customer',
      })
    } catch (error) {
      customerWindow?.close()
      toast(error.message || 'Could not print', 'bad')
    }
  }

  return (
    <div className={`relative inline-flex ${className}`}>
      <button
        type="button"
        aria-label={label || 'Print customer invoice'}
        onClick={printCustomer}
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
