function money(value) {
  const amount = Math.round((Number(value) || 0) * 100) / 100
  return Number.isFinite(amount) ? amount : 0
}

/**
 * Normalize sales-report summary so Gross / Net / TTV are distinct.
 *
 * Uses stored order components from the API:
 * - Gross = item subtotal (before discounts)
 * - TTV   = paid order totals (final transaction value)
 * - Net   = TTV − tax − service − delivery
 *           (= Gross − discounts − waives, for both tax-inclusive and exclusive)
 *
 * Falls back safely when older APIs still send grossSales === totalSale.
 */
export function normalizeSalesSummary(raw = {}) {
  const subtotal = money(raw.subtotal)
  const discountAmount = money(raw.discountAmount ?? raw.discount)
  const taxAmount = money(raw.taxAmount ?? raw.tax)
  const serviceCharge = money(raw.serviceCharge ?? raw.service)
  const deliveryCharge = money(raw.deliveryCharge ?? raw.delivery)
  const complementaryAmount = money(raw.complementaryAmount)
  const expenses = money(raw.expenses)
  const collected = money(raw.collected)

  const reportedGross = money(raw.grossSales ?? raw.gross)
  const reportedNet = money(raw.netSales ?? raw.net)
  const reportedTtv = money(raw.ttv ?? raw.totalSale ?? raw.totalTransactionValue)

  // Prefer item subtotal for gross; ignore legacy gross that was just Σ total.
  const grossSales = subtotal > 0 ? subtotal : reportedGross

  const ttv = reportedTtv > 0
    ? reportedTtv
    : money(grossSales - discountAmount + taxAmount + serviceCharge + deliveryCharge - complementaryAmount)

  // Net = final ticket minus tax & add-on charges (works for tax-in and tax-ex).
  let netSales = money(ttv - taxAmount - serviceCharge - deliveryCharge)
  if (netSales < 0) netSales = 0

  // If component fields are missing, keep API values but avoid identical triple.
  if (!(subtotal > 0) && !(taxAmount || serviceCharge || deliveryCharge || discountAmount)) {
    return {
      ...raw,
      grossSales: reportedGross,
      netSales: reportedNet,
      totalSale: reportedTtv,
      ttv: reportedTtv,
      totalTransactionValue: reportedTtv,
      discountAmount,
      taxAmount,
      serviceCharge,
      deliveryCharge,
      complementaryAmount,
      charges: money(serviceCharge + deliveryCharge),
      expenses,
      collected,
      netAfterExpenses: money(reportedNet - expenses),
    }
  }

  return {
    ...raw,
    subtotal: grossSales,
    grossSales,
    discountAmount,
    taxAmount,
    serviceCharge,
    deliveryCharge,
    complementaryAmount,
    charges: money(serviceCharge + deliveryCharge),
    expenses,
    collected,
    netSales,
    totalSale: ttv,
    ttv,
    totalTransactionValue: ttv,
    netAfterExpenses: money(netSales - expenses),
  }
}
