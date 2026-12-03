import { dealContents, formatDateTime, formatShortDate, formatTime, lineMeta, orderLabel, typeLabel } from './format'

function money(value) {
  const amount = Math.round(Number(value) || 0)
  return `PKR. ${amount.toLocaleString('en-PK')}`
}

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function shopInfo(ctx = {}) {
  const restaurant = ctx.restaurant || {}
  const branch = ctx.user?.branch || {}
  const branchName = ctx.branchLabel || branch.name || restaurant.branch || ''
  return {
    name: branchName || 'Safinity RMS',
    address: branch.address || restaurant.address || [branchName, restaurant.city].filter(Boolean).join(', '),
    phone: restaurant.phone || '',
    logo: String(branch.logoUrl || restaurant.logoUrl || '').trim(),
  }
}

function logoHtml(url) {
  if (!url) return ''
  return `<img class="logo" src="${esc(url)}" alt="" />`
}

const PRINT_SCRIPT = `
  <script>
    function goPrint() {
      if (window.__printed) return;
      window.__printed = true;
      try { window.focus(); window.print(); } catch (e) {}
    }
    function arm() {
      var pending = Array.prototype.filter.call(document.images || [], function (img) { return !img.complete; });
      if (!pending.length) { setTimeout(goPrint, 200); return; }
      var left = pending.length;
      function done() { left -= 1; if (left <= 0) setTimeout(goPrint, 80); }
      Array.prototype.forEach.call(pending, function (img) {
        img.addEventListener('load', done);
        img.addEventListener('error', done);
      });
      setTimeout(goPrint, 1800);
    }
    if (document.readyState === 'complete') arm();
    else window.addEventListener('load', arm);
  </script>`

function metaRows(order, user) {
  const created = order.createdAt ? new Date(order.createdAt) : new Date()
  const date = formatShortDate(created)
  const time = formatTime(created)
  return {
    left: [
      ['Name', order.customer || 'Walk-in'],
      ['Order Type', typeLabel(order.type)],
      order.table ? ['Table No', order.table] : null,
      ['Order Date', date],
      ['Contact No', order.phone || '—'],
      ['Payment Type', order.paymentTypeName || order.paymentMethod || '—'],
    ].filter(Boolean),
    right: [
      ['Order Taker', user?.name || 'Cashier'],
      ['Order Time', time],
      ['Order Channel', order.source || 'POS'],
      ['Waiter', order.waiter || '—'],
      order.rider ? ['Rider', order.rider] : null,
    ].filter(Boolean),
  }
}

function itemLinesHtml(order, { showPrice }) {
  const items = order.items || []
  return items.map((item) => {
    const meta = lineMeta(item)
    const note = item.instructions ? `<div class="note">Note: ${esc(item.instructions)}</div>` : ''
    const sub = meta ? `<div class="sub">${esc(meta)}</div>` : ''
    const inside = (item.dealLines || []).map((line) => `<div class="sub">${esc(line.qty)} x ${esc(line.label)}</div>`).join('')
    const qtyPrice = showPrice
      ? `<div class="qty">(${esc(item.qty)}x) ${money(item.unitPrice * item.qty)}</div>`
      : `<div class="qty">${esc(item.qty)} ×</div>`
    return `
      <div class="item">
        <div class="row">
          <div class="name">${esc(item.name)}</div>
          ${showPrice ? '' : qtyPrice}
        </div>
        ${sub}
        ${inside}
        ${showPrice ? qtyPrice : ''}
        ${note}
      </div>
    `
  }).join('')
}

function totalsHtml(order) {
  const count = (order.items || []).reduce((sum, item) => sum + (Number(item.qty) || 0), 0)
  const discount = Number(order.discountAmount) || 0
  const tax = Number(order.taxAmount) || 0
  const service = Number(order.serviceCharge) || 0
  const delivery = Number(order.deliveryCharge) || 0
  const subtotal = Number(order.subtotal) || Math.max(0, Number(order.amount) - tax - delivery - service + discount)
  const rows = [
    ['Items', String(count)],
    ['Subtotal', money(subtotal)],
    discount > 0 ? ['Discount', money(discount)] : null,
    tax > 0 ? [`Tax${order.taxInclusive ? ' incl.' : ''}${order.taxPercent ? ` (${order.taxPercent}%)` : ''}`, money(tax)] : null,
    service > 0 ? ['Service', money(service)] : null,
    delivery > 0 ? [`Delivery${order.deliveryRadiusKm ? ` (up to ${order.deliveryRadiusKm} km)` : ''}`, money(delivery)] : null,
    ['Total', money(order.amount)],
  ].filter(Boolean)

  return rows.map(([label, value], index) => {
    const strong = index === rows.length - 1 ? ' class="total"' : ''
    return `<div class="trow"${strong}><span>${esc(label)}</span><span>${esc(value)}</span></div>`
  }).join('')
}

function shell(title, body, options = {}) {
  const autoPrint = options.autoPrint !== false
  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${esc(title)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: Arial, Helvetica, sans-serif;
      color: #111;
      background: #fff;
    }
    .ticket {
      width: 80mm;
      max-width: 100%;
      margin: 0 auto;
      padding: 10px 12px 16px;
      font-size: 12px;
      line-height: 1.35;
    }
    .center { text-align: center; }
    .muted { color: #555; }
    .title { font-size: 16px; font-weight: 800; margin: 8px 0 10px; }
    .shop-name { font-size: 18px; font-weight: 800; margin: 4px 0; }
    .dash {
      border: 0;
      border-top: 1px dashed #333;
      margin: 10px 0;
    }
    .grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px 10px;
    }
    .meta div { margin-bottom: 2px; }
    .label { color: #444; }
    .order-no { text-align: center; font-weight: 800; font-size: 14px; margin: 4px 0 8px; }
    .heads {
      display: flex;
      justify-content: space-between;
      font-weight: 700;
      margin-bottom: 6px;
    }
    .item { margin-bottom: 8px; }
    .row { display: flex; justify-content: space-between; gap: 8px; }
    .name { font-weight: 700; text-transform: uppercase; }
    .sub, .note { color: #555; font-size: 11px; }
    .qty { margin-top: 2px; }
    .trow {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      margin: 3px 0;
    }
    .trow.total { font-weight: 800; font-size: 14px; margin-top: 6px; }
    .status {
      text-align: center;
      font-size: 22px;
      font-weight: 900;
      letter-spacing: 0.04em;
      margin: 12px 0 8px;
      text-transform: uppercase;
    }
    .logo {
      display: block;
      height: 64px;
      width: auto;
      max-width: 70%;
      object-fit: contain;
      margin: 0 auto 8px;
    }
    .footer { text-align: center; color: #666; font-size: 11px; }
    @media print {
      body { margin: 0; }
      .ticket { width: 80mm; }
    }
  </style>
</head>
<body>
  <div class="ticket">${body}</div>
  ${autoPrint ? PRINT_SCRIPT : ''}
</body>
</html>`
}

function buildCustomerHtml(order, ctx, options) {
  const shop = shopInfo(ctx)
  const meta = metaRows(order, ctx.user)
  const paid = String(order.paymentStatus || '').toLowerCase() === 'paid'
  return shell(`Customer Invoice ${orderLabel(order)}`, `
    <div class="center">
      ${logoHtml(shop.logo)}
      <div class="shop-name">${esc(shop.name)}</div>
      ${shop.address ? `<div class="muted">${esc(shop.address)}</div>` : ''}
      ${shop.phone ? `<div class="muted">${esc(shop.phone)}</div>` : ''}
      <div class="title">Customer Invoice</div>
    </div>
    <div class="grid meta">
      <div>${meta.left.map(([k, v]) => `<div><span class="label">${esc(k)}:</span> ${esc(v)}</div>`).join('')}</div>
      <div>${meta.right.map(([k, v]) => `<div><span class="label">${esc(k)}:</span> ${esc(v)}</div>`).join('')}</div>
    </div>
    <hr class="dash" />
    <div class="order-no">Order No ${esc(orderLabel(order))}</div>
    <div class="heads"><span>Items</span><span>Price</span></div>
    ${itemLinesHtml(order, { showPrice: true })}
    <hr class="dash" />
    ${totalsHtml(order)}
    <hr class="dash" />
    <div class="status">${paid ? 'PAID' : 'UNPAID'}</div>
    <div class="footer">
      <div>Powered By Safinity RMS</div>
      <div>${esc(formatDateTime(new Date()))}</div>
    </div>
  `, options)
}

export function customerInvoiceDocument(order, ctx = {}) {
  return buildCustomerHtml(attachDealLines(order, ctx), ctx, { autoPrint: false })
}

function buildProvisionHtml(order, ctx) {
  const shop = shopInfo(ctx)
  const meta = metaRows(order, ctx.user)
  const paid = String(order.paymentStatus || '').toLowerCase() === 'paid'
  return shell(`Provision Invoice ${orderLabel(order)}`, `
    <div class="center">
      ${logoHtml(shop.logo)}
      <div class="shop-name">${esc(shop.name)}</div>
      <div class="title">Provision Invoice</div>
    </div>
    <div class="grid meta">
      <div>${meta.left.map(([k, v]) => `<div><span class="label">${esc(k)}:</span> ${esc(v)}</div>`).join('')}</div>
      <div>${meta.right.map(([k, v]) => `<div><span class="label">${esc(k)}:</span> ${esc(v)}</div>`).join('')}</div>
    </div>
    <hr class="dash" />
    <div class="order-no">Order No ${esc(orderLabel(order))}</div>
    <div class="heads"><span>Items</span><span>Price</span></div>
    ${itemLinesHtml(order, { showPrice: true })}
    <hr class="dash" />
    ${totalsHtml(order)}
    <hr class="dash" />
    <div class="status">${paid ? 'PAID' : 'UNPAID'}</div>
    <div class="footer">
      <div>Powered By Safinity RMS</div>
      <div>${esc(formatDateTime(new Date()))}</div>
    </div>
  `)
}

export function itemSignature(line) {
  const names = [...(line?.choices || []), ...(line?.addons || [])]
    .map((name) => String(name).trim().toLowerCase())
    .filter(Boolean)
    .sort()
  return [
    String(line?.productId || line?.name || ''),
    String(line?.variationId || line?.variation || ''),
    names.join(','),
  ].join('|')
}

/** Lines the kitchen has not already received: new rows, changed rows, and extra quantity. */
export function kitchenAdditions(lines = []) {
  return lines.flatMap((line) => {
    const qty = Math.max(1, Number(line.qty) || 1)
    if (!line.fromOrder) return [{ ...line, qty }]
    const same = itemSignature(line) === line.originalKey
    if (!same) return [{ ...line, qty }]
    const extra = qty - (Number(line.originalQty) || 0)
    if (extra <= 0) return []
    return [{ ...line, qty: extra }]
  })
}

function buildKitchenHtml(order, ctx) {
  const shop = shopInfo(ctx)
  const items = (order.items || []).map((item) => {
    const qty = Math.max(1, Number(item.qty) || 1)
    return `<div class="name">${esc(qty)} x ${esc(item.name)}</div>`
  }).join('')
  return shell('Kitchen', `
    <div class="center">
      ${logoHtml(shop.logo)}
      <div class="shop-name">${esc(shop.name)}</div>
    </div>
    ${items || '<div class="name">No items</div>'}
  `)
}

function attachDealLines(order, ctx) {
  if (typeof ctx.productById !== 'function') return order
  return {
    ...order,
    items: (order.items || []).map((item) => {
      const own = dealContents(item)
      return {
        ...item,
        dealLines: own.length ? own : dealContents(ctx.productById(item.productId)),
      }
    }),
  }
}

export const INVOICE_TYPES = [
  { id: 'customer', label: 'Customer invoice' },
  { id: 'provision', label: 'Provision invoice' },
]

/** Open during the click, before any await, so the invoice is not blocked. */
export function preparePrintWindow(features = 'width=480,height=760') {
  const win = window.open('about:blank', '_blank', features)
  if (!win) throw new Error('Allow pop-ups to print invoices')
  return win
}

export function printInvoice(type, order, ctx = {}, target) {
  if (!order) throw new Error('No order to print')
  const detailed = attachDealLines(order, ctx)

  let html = ''
  if (type === 'kitchen') html = buildKitchenHtml(detailed, ctx)
  else if (type === 'provision') html = buildProvisionHtml(detailed, ctx)
  else html = buildCustomerHtml(detailed, ctx)

  // Blob URL avoids blank about:blank windows (document.write + noopener issues).
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const ready = target && !target.closed ? target : null
  const win = ready || window.open(url, '_blank', 'width=480,height=760')
  if (!win) {
    URL.revokeObjectURL(url)
    throw new Error('Allow pop-ups to print invoices')
  }
  if (ready) ready.location.href = url
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

function rs(value) {
  const amount = Math.round(Number(value) || 0)
  return `RS ${amount.toLocaleString('en-PK')}`
}

function reportDate(from, to) {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const label = (value) => {
    const [year, month, day] = String(value || '').split('-')
    const index = Number(month) - 1
    if (!year || !months[index] || !day) return String(value || '')
    return `${day} ${months[index]} ${year}`
  }
  if (!from || from === to) return label(from || to)
  return `${label(from)} – ${label(to)}`
}

function reportRows(rows) {
  return rows.map(([label, value, strong]) => `
    <tr class="${strong ? 'strong' : ''}">
      <td>${esc(label)}</td>
      <td class="num">${esc(value)}</td>
    </tr>
  `).join('')
}

function buildSalesReportHtml(report) {
  const summary = report.summary || {}
  const expenses = report.expenses || []
  const items = report.items || []
  const payments = report.payments || []
  const expenseTotal = expenses.reduce((sum, row) => sum + (Number(row.amount) || 0), 0)
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Sales report</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #111; background: #fff; }
    .sheet { width: 720px; max-width: 100%; margin: 0 auto; padding: 28px 32px 40px; }
    h1 { margin: 0; font-size: 22px; font-weight: 700; letter-spacing: 0.04em; text-align: center; }
    .logo { display: block; height: 72px; width: auto; max-width: 180px; object-fit: contain; margin: 0 auto 12px; }
    .meta, .grid, .items { width: 100%; border-collapse: collapse; }
    .meta td { padding: 3px 0; font-size: 13px; }
    .meta td:first-child { width: 120px; color: #444; }
    h2 { margin: 22px 0 6px; font-size: 12px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; }
    .grid td, .items th, .items td { padding: 6px 0; font-size: 13px; vertical-align: top; }
    .grid td:first-child, .items th:first-child, .items td:first-child { text-align: left; }
    .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .items th { font-size: 11px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: #444; border-bottom: 1px solid #111; }
    .items td { border-bottom: 1px solid #e5e5e5; }
    .strong td { font-weight: 700; border-top: 1px solid #111; border-bottom: 0; }
    .empty { margin: 0; font-size: 13px; color: #555; }
    @media print {
      body { margin: 0; }
      .sheet { width: auto; padding: 0; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    ${report.logoUrl ? `<img class="logo" src="${esc(report.logoUrl)}" alt="" />` : ''}
    <h1>SALES REPORT</h1>
    <table class="meta">
      <tr><td>Cashier</td><td>${esc(report.cashier || 'Cashier')}</td></tr>
      <tr><td>Date</td><td>${esc(reportDate(report.from, report.to))}</td></tr>
      ${report.branch ? `<tr><td>Branch</td><td>${esc(report.branch)}</td></tr>` : ''}
    </table>

    <h2>Sales</h2>
    <table class="grid">
      ${reportRows([
        ['Orders', String(summary.orderCount || 0)],
        ['Gross sales', rs(summary.grossSales)],
        ['Collected', rs(summary.collected)],
        ['Discount', rs(summary.discountAmount)],
        ['Tax', rs(summary.taxAmount)],
        ['Service', rs(summary.serviceCharge)],
        ['Delivery', rs(summary.deliveryCharge)],
        ['Expenses', rs(summary.expenses)],
        ['Net sales', rs(summary.netSales), true],
      ])}
    </table>

    ${payments.length ? `
      <h2>Payments</h2>
      <table class="items">
        <thead><tr><th>Type</th><th class="num">Orders</th><th class="num">Collected</th></tr></thead>
        <tbody>
          ${payments.map((row) => `<tr><td>${esc(row.paymentTypeName || 'Payment')}</td><td class="num">${esc(row.orderCount || 0)}</td><td class="num">${esc(rs(row.collected ?? row.sales))}</td></tr>`).join('')}
        </tbody>
      </table>
    ` : ''}

    <h2>Expenses</h2>
    ${expenses.length ? `
      <table class="items">
        <thead><tr><th>Date</th><th>Expense</th><th class="num">Amount</th></tr></thead>
        <tbody>
          ${expenses.map((row) => `<tr><td>${esc(row.expenseDate || '')}</td><td>${esc([row.title, row.category].filter(Boolean).join(' · '))}</td><td class="num">${esc(rs(row.amount))}</td></tr>`).join('')}
          <tr class="strong"><td colspan="2">Total</td><td class="num">${esc(rs(expenseTotal))}</td></tr>
        </tbody>
      </table>
    ` : `<p class="empty">No expenses. Total ${esc(rs(summary.expenses))}</p>`}

    <h2>Items sold</h2>
    ${items.length ? `
      <table class="items">
        <thead><tr><th>Item</th><th class="num">Qty</th><th class="num">Amount</th></tr></thead>
        <tbody>
          ${items.map((row) => `<tr><td>${esc(row.name || 'Item')}</td><td class="num">${esc(row.quantity || 0)}</td><td class="num">${esc(rs(row.revenue))}</td></tr>`).join('')}
          <tr class="strong"><td>Total</td><td class="num">${esc(items.reduce((sum, row) => sum + (Number(row.quantity) || 0), 0))}</td><td class="num">${esc(rs(items.reduce((sum, row) => sum + (Number(row.revenue) || 0), 0)))}</td></tr>
        </tbody>
      </table>
    ` : '<p class="empty">No items sold.</p>'}
  </div>
  ${PRINT_SCRIPT}
</body>
</html>`
}

export function printSalesReport(report, target) {
  const blob = new Blob([buildSalesReportHtml(report)], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const ready = target && !target.closed ? target : null
  const win = ready || window.open(url, '_blank', 'width=760,height=900')
  if (!win) {
    URL.revokeObjectURL(url)
    throw new Error('Allow pop-ups to print the report')
  }
  if (ready) ready.location.href = url
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Kitchen slip for an edited order: new lines only, not the dishes already fired. */
export function printKitchenAdditions(order, lines, ctx = {}, target) {
  const items = kitchenAdditions(lines)
  if (!items.length) {
    if (target && !target.closed) target.close()
    return false
  }
  printInvoice('kitchen', { ...order, items, notes: '' }, { ...ctx, addedOnly: true }, target)
  return true
}
