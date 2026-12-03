import { customerInvoiceDocument } from '../utils/printInvoice'

export function customerReceiptHtml(order, ctx) {
  return customerInvoiceDocument(order, ctx)
}
