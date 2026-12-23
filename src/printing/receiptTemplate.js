import { customerInvoiceDocument, kitchenInvoiceDocument, provisionInvoiceDocument } from '../utils/printInvoice'

export function customerReceiptHtml(order, ctx) {
  return customerInvoiceDocument(order, ctx)
}

export function kitchenReceiptHtml(order, ctx) {
  return kitchenInvoiceDocument(order, ctx)
}

export function provisionReceiptHtml(order, ctx) {
  return provisionInvoiceDocument(order, ctx)
}
