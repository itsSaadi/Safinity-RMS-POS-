import { mainLogoUrl } from '../components/BranchLogo'
import { dealContents, formatDateTime, formatShortDate, formatTime, lineMeta, orderLabel, typeLabel } from './format'

function orderChannel(type = '') {
  const key = String(type || '').toUpperCase().replace(/[\s-]+/g, '_')
  if (key === 'TAKE_AWAY' || key === 'TAKEAWAY') return 'takeaway'
  if (key === 'DELIVERY') return 'delivery'
  if (key === 'FOOD_PANDA' || key === 'FOODPANDA') return 'foodpanda'
  if (key === 'BITES' || key === 'BITE') return 'bite'
  if (key === 'DINE_IN' || key === 'DINEIN') return 'dine-in'
  const raw = String(type || '').toLowerCase()
  if (['dine-in', 'takeaway', 'delivery', 'foodpanda', 'bite'].includes(raw)) return raw
  return 'dine-in'
}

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
  const phones = (Array.isArray(branch.contacts) ? branch.contacts : [])
    .map((item) => String(item || '').trim())
    .filter((item) => item && !/^0+$/.test(item))
  if (!phones.length && restaurant.phone) phones.push(String(restaurant.phone).trim())
  return {
    name: branchName || 'Safinity RMS',
    address: branch.address || restaurant.address || [branchName, restaurant.city].filter(Boolean).join(', '),
    phones,
    strn: String(branch.strn || '').trim(),
    ntn: String(branch.ntn || '').trim(),
    logo: String(branch.logoUrl || restaurant.logoUrl || mainLogoUrl() || '').trim(),
  }
}

function logoHtml(url) {
  const src = String(url || '').trim() || mainLogoUrl()
  if (!src) return ''
  return `<img class="logo" src="${esc(src)}" alt="" />`
}

const FONT_LINK = `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700&display=swap" />`

const PRINT_SCRIPT = `
  <script>
    function goPrint() {
      if (window.__printed) return;
      window.__printed = true;
      try { window.focus(); window.print(); } catch (e) {}
    }
    function afterFonts(run) {
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(run).catch(run);
        return;
      }
      run();
    }
    function arm() {
      var pending = Array.prototype.filter.call(document.images || [], function (img) { return !img.complete; });
      if (!pending.length) { afterFonts(function () { setTimeout(goPrint, 80); }); return; }
      var left = pending.length;
      function done() { left -= 1; if (left <= 0) afterFonts(function () { setTimeout(goPrint, 40); }); }
      Array.prototype.forEach.call(pending, function (img) {
        img.addEventListener('load', done);
        img.addEventListener('error', done);
      });
      setTimeout(function () { afterFonts(goPrint); }, 1800);
    }
    if (document.readyState === 'complete') arm();
    else window.addEventListener('load', arm);
  </script>`

function prettyMethod(value) {
  const text = filled(value)
  if (!text || text.toLowerCase() === 'later') return ''
  return text.replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function filled(value) {
  const text = String(value ?? '').trim()
  if (!text || text === '—' || text === '-' || /^n\/?a$/i.test(text) || /^walk[-\s]?in$/i.test(text)) return ''
  return text
}

function deliveryAddress(order) {
  const nested = order?.deliveryAddress || {}
  return filled(order?.address)
    || filled(nested.line1)
    || filled(nested.address)
    || filled(nested.fullAddress)
    || filled(nested.street)
    || filled(nested.area)
    || [filled(nested.line1), filled(nested.line2), filled(nested.city)].filter(Boolean).join(', ')
    || ''
}

function customerLabel(order) {
  return [filled(order?.customer), filled(order?.phone)].filter(Boolean).join(' · ')
}

function orderNoteText(notes = '') {
  return String(notes || '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !/^Guest:\s+/i.test(line) && !/^Ref:\s+/i.test(line) && !/^\[payment\]/i.test(line))
    .join('\n')
    .trim()
}

function metaRows(order, user) {
  const created = order.createdAt ? new Date(order.createdAt) : new Date()
  const channel = orderChannel(order.type)
  const dineIn = channel === 'dine-in'
  const delivery = channel === 'delivery' || channel === 'foodpanda' || channel === 'bite'
  return [
    ['Customer', customerLabel(order)],
    ['Order Type', filled(typeLabel(order.type))],
    dineIn ? ['Table Number', filled(order.table)] : null,
    delivery ? ['Address', deliveryAddress(order), true] : null,
    ['Order Date', formatShortDate(created)],
    ['Order Time', formatTime(created)],
    ['Order Taker', filled(user?.name)],
    ['Channel', filled(order.source)],
    ['Waiter', filled(order.waiter)],
    ['Rider', filled(order.rider)],
    ['Payment Type', filled(order.paymentTypeName) || prettyMethod(order.paymentMethod) || 'Cash'],
    ['Order Note', filled(orderNoteText(order.notes)), true],
  ].filter((row) => row && row[1])
}

function metaHtml(order, user) {
  return `<div class="facts">${metaRows(order, user).map(([label, value, wrap]) => `<div class="fact"><span class="label">${esc(label)}</span><span class="val${wrap ? ' wrap' : ''}">${esc(value)}</span></div>`).join('')}</div>`
}

function phonesHtml(phones) {
  if (!phones?.length) return ''
  return `<div class="phones">${phones.map((phone) => `<span>${esc(phone)}</span>`).join('')}</div>`
}

function taxHtml(shop) {
  const rows = [
    shop.strn ? ['STN', shop.strn] : null,
    shop.ntn ? ['NTN', shop.ntn] : null,
  ].filter(Boolean)
  if (!rows.length) return ''
  return `<div class="tax">${rows.map(([label, value]) => `<div>${esc(label)}: ${esc(value)}</div>`).join('')}</div>`
}

function itemLinesHtml(order, { showPrice }) {
  const items = order.items || []
  const rows = items.map((item) => {
    const meta = lineMeta(item)
    const note = item.instructions ? `<div class="note">Note: ${esc(item.instructions)}</div>` : ''
    const sub = meta ? `<div class="sub">${esc(meta)}</div>` : ''
    const inside = (item.dealLines || []).map((line) => `<div class="sub">${esc(line.qty)} x ${esc(line.label)}</div>`).join('')
    const lineTotal = money(item.unitPrice * item.qty)
    return `
      <tr>
        <td>
          <div class="name">${esc(item.name)}</div>
          ${sub}
          ${inside}
          ${note}
        </td>
        <td class="qty">${esc(item.qty)}</td>
        ${showPrice ? `<td class="price">${esc(lineTotal)}</td>` : ''}
      </tr>
    `
  }).join('')
  return `
    <table class="lines">
      <colgroup>
        <col />
        <col class="qty-col" />
        ${showPrice ? '<col class="price-col" />' : ''}
      </colgroup>
      <thead>
        <tr>
          <th>Items</th>
          <th class="qty">Qty</th>
          ${showPrice ? '<th class="price">Price</th>' : ''}
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `
}

function totalsHtml(order) {
  const count = (order.items || []).reduce((sum, item) => sum + (Number(item.qty) || 0), 0)
  const discount = Number(order.discountAmount) || 0
  const tax = Number(order.taxAmount) || 0
  const service = Number(order.serviceCharge) || 0
  const delivery = Number(order.deliveryCharge) || 0
  const subtotal = Number(order.subtotal) || Math.max(0, Number(order.amount) - tax - delivery - service + discount)
  const paid = String(order.paymentStatus || '').toLowerCase() === 'paid'
  const collected = Number(order.received != null ? order.received : order.amountPaid) || (paid ? Number(order.amount) || 0 : 0)
  const change = Number(order.amountReturn != null ? order.amountReturn : order.change) || 0
  const rows = [
    ['Items', String(count)],
    ['Subtotal', money(subtotal)],
    discount > 0 ? ['Discount', money(discount)] : null,
    tax > 0 && !order.taxInclusive ? [`Tax${order.taxPercent ? ` (${order.taxPercent}%)` : ''}`, money(tax)] : null,
    service > 0 ? ['Service', money(service)] : null,
    delivery > 0 ? [`Delivery${order.deliveryRadiusKm ? ` (up to ${order.deliveryRadiusKm} km)` : ''}`, money(delivery)] : null,
    ['Total', money(order.amount)],
    paid ? ['Collected', money(collected)] : null,
    paid ? ['Change', money(change)] : null,
  ].filter(Boolean)

  return rows.map(([label, value], index) => {
    const strong = label === 'Total' ? ' class="total"' : ''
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
  ${FONT_LINK}
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: Montserrat, "Segoe UI", system-ui, sans-serif;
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
    .facts { margin-top: 2px; }
    .fact {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 12px;
      margin: 1px 0;
    }
    .label { color: #444; white-space: nowrap; }
    .val { font-weight: 600; text-align: right; white-space: nowrap; }
    .val.wrap { white-space: normal; max-width: 62%; }
    .phones {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 2px 10px;
      margin-top: 2px;
      font-weight: 600;
    }
    .tax { margin-top: 2px; font-size: 11px; font-weight: 600; line-height: 1.35; }
    .order-no { text-align: center; font-weight: 800; font-size: 14px; margin: 4px 0 0; }
    table.lines { width: 100%; border-collapse: collapse; table-layout: fixed; }
    table.lines col.qty-col { width: 44px; }
    table.lines col.price-col { width: 84px; }
    table.lines th, table.lines td { vertical-align: top; padding: 0; }
    table.lines th { font-weight: 600; font-size: 11px; text-align: left; padding-bottom: 6px; }
    table.lines td { padding-bottom: 6px; }
    table.lines th.qty, table.lines td.qty { text-align: center; font-weight: 500; font-size: 11px; }
    table.lines th.price, table.lines td.price { text-align: right; font-weight: 500; font-size: 11px; white-space: nowrap; }
    .name { font-weight: 500; font-size: 11px; text-transform: uppercase; }
    .sub, .note { color: #555; font-size: 11px; }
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
  const paid = String(order.paymentStatus || '').toLowerCase() === 'paid'
  return shell(`Customer Invoice ${orderLabel(order)}`, `
    <div class="center">
      ${logoHtml(shop.logo)}
      <div class="shop-name">${esc(shop.name)}</div>
      ${shop.address ? `<div class="muted">${esc(shop.address)}</div>` : ''}
      ${phonesHtml(shop.phones)}
      ${taxHtml(shop)}
      <div class="title">Customer Invoice</div>
    </div>
    ${metaHtml(order, ctx.user)}
    <hr class="dash" />
    <div class="order-no">Order No ${esc(orderLabel(order))}</div>
    <hr class="dash" />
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
  const paid = String(order.paymentStatus || '').toLowerCase() === 'paid'
  return shell(`Provision Invoice ${orderLabel(order)}`, `
    <div class="center">
      ${logoHtml(shop.logo)}
      <div class="shop-name">${esc(shop.name)}</div>
      ${shop.address ? `<div class="muted">${esc(shop.address)}</div>` : ''}
      ${phonesHtml(shop.phones)}
      ${taxHtml(shop)}
      <div class="title">Provision Invoice</div>
    </div>
    ${metaHtml(order, ctx.user)}
    <hr class="dash" />
    <div class="order-no">Order No ${esc(orderLabel(order))}</div>
    <hr class="dash" />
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
  const note = orderNoteText(order.notes)
  const created = order.createdAt ? new Date(order.createdAt) : new Date()
  const sourceItems = Array.isArray(order.kitchenItems)
    ? order.kitchenItems
    : (order.items || [])
  const items = sourceItems.map((item) => {
    const qty = Math.max(1, Number(item.qty) || 1)
    const meta = lineMeta(item)
    const tip = item.instructions ? `<div class="note">Note: ${esc(item.instructions)}</div>` : ''
    const sub = meta ? `<div class="sub">${esc(meta)}</div>` : ''
    const inside = (item.dealLines || []).map((line) => `<div class="sub">${esc(line.qty)} x ${esc(line.label)}</div>`).join('')
    return `<div class="item"><div class="name">${esc(qty)} x ${esc(item.name)}</div>${sub}${inside}${tip}</div>`
  }).join('')
  const orderType = filled(typeLabel(order.type)) || '—'
  const detailRows = [
    filled(order.customer) ? ['Customer', filled(order.customer)] : null,
    order.table ? ['Table', filled(order.table)] : null,
    order.waiter ? ['Waiter', filled(order.waiter)] : null,
    ['Date', formatShortDate(created)],
    ['Time', formatTime(created)],
    note ? ['Note', note, true] : null,
  ].filter((row) => row && row[1])

  return shell('Kitchen KOT', `
    <div class="center">
      <div class="title" style="margin:0 0 6px;letter-spacing:0.06em;">Kitchen KOT</div>
      <div class="shop-name" style="font-size:16px;margin:0;">${esc(orderType)}</div>
      <div class="order-no" style="margin-top:6px;">${esc(orderLabel(order))}</div>
    </div>
    <hr class="dash" />
    <div class="facts">
      ${detailRows.map(([label, value, wrap]) => `<div class="fact"><span class="label">${esc(label)}</span><span class="val${wrap ? ' wrap' : ''}">${esc(value)}</span></div>`).join('')}
    </div>
    <hr class="dash" />
    ${items || '<div class="name">No items</div>'}
  `)
}

function attachDealLines(order, ctx) {
  if (typeof ctx.productById !== 'function') return order
  const enrich = (item) => {
    const own = dealContents(item)
    return {
      ...item,
      dealLines: own.length ? own : dealContents(ctx.productById(item.productId)),
    }
  }
  return {
    ...order,
    items: (order.items || []).map(enrich),
    kitchenItems: Array.isArray(order.kitchenItems) ? order.kitchenItems.map(enrich) : order.kitchenItems,
  }
}

export const INVOICE_TYPES = [
  { id: 'customer', label: 'Customer invoice' },
  { id: 'kitchen', label: 'Kitchen slip' },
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
  return rows
    .filter((row) => row && row[1] != null && row[1] !== '')
    .map(([label, value, strong]) => `
    <tr class="${strong ? 'strong' : ''}">
      <td>${esc(label)}</td>
      <td class="num">${esc(value)}</td>
    </tr>
  `).join('')
}

function pickValue(source, keys = []) {
  if (!source || typeof source !== 'object') return undefined
  for (const key of keys) {
    if (source[key] != null && source[key] !== '') return source[key]
  }
  return undefined
}

function hasValue(value) {
  return value != null && value !== ''
}

function moneyOrCount(value, kind = 'money') {
  if (!hasValue(value)) return undefined
  if (kind === 'count') return String(Number(value) || 0)
  if (kind === 'text') return String(value)
  return rs(value)
}

function workingHoursLabel(start, end) {
  const from = start ? new Date(start) : null
  const to = end ? new Date(end) : null
  if (!from || Number.isNaN(from.getTime()) || !to || Number.isNaN(to.getTime()) || to <= from) return ''
  const minutes = Math.round((to.getTime() - from.getTime()) / 60000)
  const hours = Math.floor(minutes / 60)
  const mins = minutes % 60
  if (!hours) return `${mins} minute${mins === 1 ? '' : 's'}`
  if (!mins) return `${hours} hour${hours === 1 ? '' : 's'}`
  return `${hours} hour${hours === 1 ? '' : 's'} ${mins} minute${mins === 1 ? '' : 's'}`
}

function sectionHtml(title, body) {
  if (!body) return ''
  return `<h2>${esc(title)}</h2>${body}`
}

function gridSection(title, rows) {
  const html = reportRows(rows)
  if (!html) return ''
  return sectionHtml(title, `<table class="grid">${html}</table>`)
}

function buildSalesReportHtml(report) {
  const summary = report.summary || {}
  const expenses = report.expenses || []
  const items = report.items || []
  const payments = report.payments || report.byPaymentType || []
  const orderTypes = report.byOrderType || []
  const channels = (report.bySource?.length && report.bySource)
    || (report.channelSales?.length && report.channelSales)
    || report.channels
    || []
  const wasted = report.wastedItems || report.wasted || []
  const returned = report.returnedItems || report.returned || []
  const tips = report.tips || report.waiterTips || summary.tips || null
  const drawer = report.drawer || report.cashDrawer || report.cashClosing || summary.drawer || null
  const shift = report.shiftDetails || report.shift || null
  const cashOrders = (report.cashOrders?.length && report.cashOrders)
    || payments.filter((row) => /cash/i.test(row.paymentTypeName || row.name || ''))
  const creditOrders = (report.creditOrders?.length && report.creditOrders)
    || payments.filter((row) => /credit|account/i.test(row.paymentTypeName || row.name || ''))
  const expenseTotal = expenses.reduce((sum, row) => sum + (Number(row.amount) || 0), 0)

  const orderCount = Number(pickValue(summary, ['orderCount', 'totalOrders', 'orders']) || 0)
  const paidOrders = Number(pickValue(summary, ['paidOrders', 'completedOrders']) || 0)
  const grossSales = Number(pickValue(summary, ['grossSales', 'gross']) || 0)
  const totalSale = Number(pickValue(summary, ['totalSale', 'ttv', 'totalTransactionValue', 'collected']) || 0)
  const avgPerOrder = pickValue(summary, ['avgPerOrder', 'averageOrder', 'averagePerOrder'])
  const avg = hasValue(avgPerOrder)
    ? Number(avgPerOrder)
    : (paidOrders > 0 ? totalSale / paidOrders : (orderCount > 0 ? grossSales / orderCount : 0))
  const charges = pickValue(summary, ['charges'])
  const chargesValue = hasValue(charges)
    ? Number(charges)
    : (Number(summary.serviceCharge) || 0) + (Number(summary.deliveryCharge) || 0)

  const shiftId = pickValue(shift, ['id', '_id', 'shiftId'])
  const shiftUser = pickValue(shift, ['openedByName', 'userName', 'cashier', 'name']) || report.cashier
  const shiftStart = pickValue(shift, ['openedAt', 'startTime', 'startedAt'])
  const shiftEnd = pickValue(shift, ['closedAt', 'endTime', 'endedAt'])
  const hours = pickValue(shift, ['workingHours', 'duration']) || workingHoursLabel(shiftStart, shiftEnd)

  const shiftSection = (shiftId || shiftStart || shiftEnd || hours)
    ? gridSection('Shift Details', [
      ['Shift Id', moneyOrCount(shiftId, 'text')],
      ['User Name', moneyOrCount(shiftUser, 'text')],
      ['Start Time', moneyOrCount(shiftStart ? formatDateTime(shiftStart) : '', 'text')],
      ['End Time', moneyOrCount(shiftEnd ? formatDateTime(shiftEnd) : '', 'text')],
      ['Working Hours', moneyOrCount(hours, 'text')],
    ])
    : ''

  const orderDetails = gridSection('Total Order Details', [
    ['Total Orders', moneyOrCount(orderCount, 'count')],
    ['Cancelled Orders', moneyOrCount(pickValue(summary, ['cancelledOrders']), 'count')],
    ['Cancelled Orders Amount', moneyOrCount(pickValue(summary, ['cancelledOrdersAmount', 'cancelledAmount', 'cancelledSales']))],
    ['Completed Orders', moneyOrCount(paidOrders || pickValue(summary, ['completedOrders']), 'count')],
    ['Avg per Order', moneyOrCount(avg)],
    ['Net Sales', moneyOrCount(pickValue(summary, ['netSales']))],
    ['Charges', moneyOrCount(chargesValue)],
    ['Pos Fee', moneyOrCount(pickValue(summary, ['posFee', 'pos_fee']))],
    ['Tax', moneyOrCount(pickValue(summary, ['taxAmount', 'tax']))],
    ['Discount', moneyOrCount(pickValue(summary, ['discountAmount', 'discount']))],
    ['Bank Discount', moneyOrCount(pickValue(summary, ['bankDiscount', 'bank_discount']))],
    ['Additional Discount', moneyOrCount(pickValue(summary, ['additionalDiscount', 'additional_discount']))],
    ['Promo Discount', moneyOrCount(pickValue(summary, ['promoDiscount', 'promo_discount']))],
    ['Gross Sales', moneyOrCount(grossSales)],
    ['Total Transaction Value (TTV)', moneyOrCount(totalSale), true],
    ['Collected', moneyOrCount(pickValue(summary, ['collected']))],
    ['Subtotal', moneyOrCount(pickValue(summary, ['subtotal']))],
    ['Service', moneyOrCount(pickValue(summary, ['serviceCharge', 'service']))],
    ['Delivery', moneyOrCount(pickValue(summary, ['deliveryCharge', 'delivery']))],
    ['Expenses', moneyOrCount(pickValue(summary, ['expenses']))],
  ])

  const orderTypeRows = orderTypes.map((row) => {
    const count = row.orderCount ?? row.count ?? 0
    const amount = row.paidSales ?? row.sales ?? row.ttv ?? row.total ?? 0
    return `<tr><td>${esc(typeLabel(row.orderType || row.name || 'Order'))}</td><td class="qty">${esc(count)}</td><td class="num">${esc(rs(amount))}</td></tr>`
  }).join('')
  const orderTypeTotalCount = orderTypes.reduce((sum, row) => sum + (Number(row.orderCount ?? row.count) || 0), 0)
  const orderTypeTotalSales = orderTypes.reduce((sum, row) => sum + (Number(row.paidSales ?? row.sales ?? row.ttv ?? row.total) || 0), 0)
  const orderTypeSection = orderTypes.length
    ? sectionHtml('Order Type Breakdown', `
      <table class="items">
        <thead><tr><th>Order Type</th><th class="qty">Orders</th><th class="num">TTV</th></tr></thead>
        <tbody>
          ${orderTypeRows}
          <tr class="strong"><td>Total</td><td class="qty">${esc(orderTypeTotalCount)}</td><td class="num">${esc(rs(orderTypeTotalSales))}</td></tr>
        </tbody>
      </table>`)
    : ''

  const cashCount = cashOrders.reduce((sum, row) => sum + (Number(row.orderCount ?? row.count) || 0), 0)
  const cashTtv = cashOrders.reduce((sum, row) => sum + (Number(row.collected ?? row.sales ?? row.ttv) || 0), 0)
  const cashSection = cashOrders.length
    ? gridSection('Cash Order Details', [
      ['Orders Count', moneyOrCount(pickValue(report.cashOrdersSummary, ['orderCount', 'ordersCount']) ?? cashCount, 'count')],
      ['Total Transaction Value (TTV)', moneyOrCount(pickValue(report.cashOrdersSummary, ['ttv', 'sales', 'collected']) ?? cashTtv), true],
    ])
    : ''

  const creditSection = creditOrders.length
    ? sectionHtml('Credit Order Details', `
      <table class="items">
        <thead><tr><th>Credit Name</th><th class="qty">Orders</th><th class="num">TTV</th></tr></thead>
        <tbody>
          ${creditOrders.map((row) => `<tr><td>${esc(row.creditName || row.paymentTypeName || row.name || 'Credit')}</td><td class="qty">${esc(row.orderCount ?? row.count ?? 0)}</td><td class="num">${esc(rs(row.collected ?? row.sales ?? row.ttv ?? row.totalCreditSales))}</td></tr>`).join('')}
          <tr class="strong"><td>Total Credit Sales</td><td class="qty">${esc(creditOrders.reduce((sum, row) => sum + (Number(row.orderCount ?? row.count) || 0), 0))}</td><td class="num">${esc(rs(creditOrders.reduce((sum, row) => sum + (Number(row.collected ?? row.sales ?? row.ttv ?? row.totalCreditSales) || 0), 0)))}</td></tr>
        </tbody>
      </table>`)
    : ''

  const channelSection = channels.length
    ? sectionHtml('Channel Sales', `
      <table class="items">
        <thead><tr><th>Channel Name</th><th class="qty">Orders</th><th class="num">TTV</th></tr></thead>
        <tbody>
          ${channels.map((row) => `<tr><td>${esc(row.source || row.channelName || row.name || 'Channel')}</td><td class="qty">${esc(row.orderCount ?? row.count ?? 0)}</td><td class="num">${esc(rs(row.paidSales ?? row.sales ?? row.ttv))}</td></tr>`).join('')}
          <tr class="strong"><td>Total</td><td class="qty">${esc(channels.reduce((sum, row) => sum + (Number(row.orderCount ?? row.count) || 0), 0))}</td><td class="num">${esc(rs(channels.reduce((sum, row) => sum + (Number(row.paidSales ?? row.sales ?? row.ttv) || 0), 0)))}</td></tr>
        </tbody>
      </table>`)
    : ''

  const paymentsSection = payments.length
    ? sectionHtml('Payments', `
      <table class="items">
        <thead><tr><th>Type</th><th class="qty">Orders</th><th class="num">Collected</th></tr></thead>
        <tbody>
          ${payments.map((row) => `<tr><td>${esc(row.paymentTypeName || row.name || 'Payment')}</td><td class="qty">${esc(row.orderCount || 0)}</td><td class="num">${esc(rs(row.collected ?? row.sales))}</td></tr>`).join('')}
        </tbody>
      </table>`)
    : ''

  const tipsSection = tips
    ? gridSection('Waiter Tips', [
      ['Cash Tips', moneyOrCount(pickValue(tips, ['cashTips', 'cash']))],
      ['Card Tips', moneyOrCount(pickValue(tips, ['cardTips', 'card']))],
      ['Total Waiter Tips', moneyOrCount(pickValue(tips, ['total', 'totalTips', 'totalWaiterTips'])), true],
      ['Orders with Tip', moneyOrCount(pickValue(tips, ['ordersWithTip', 'orderCount']), 'count')],
    ])
    : ''

  const itemsSection = sectionHtml('Items Sold Summary', items.length ? `
      <table class="items">
        <thead><tr><th>Item Name</th><th class="qty">Qty</th><th class="num">Amount</th></tr></thead>
        <tbody>
          ${items.map((row) => `<tr><td>${esc(row.name || 'Item')}</td><td class="qty">${esc(row.quantity || 0)}</td><td class="num">${esc(rs(row.revenue))}</td></tr>`).join('')}
          <tr class="strong"><td>Total</td><td class="qty">${esc(items.reduce((sum, row) => sum + (Number(row.quantity) || 0), 0))}</td><td class="num">${esc(rs(items.reduce((sum, row) => sum + (Number(row.revenue) || 0), 0)))}</td></tr>
        </tbody>
      </table>` : '<p class="empty">No items sold.</p>')

  const wastedSection = sectionHtml('Wasted Items Summary', wasted.length ? `
      <table class="items">
        <thead><tr><th>Item Name</th><th class="qty">Qty</th><th class="num">Amount</th></tr></thead>
        <tbody>
          ${wasted.map((row) => `<tr><td>${esc(row.name || 'Item')}</td><td class="qty">${esc(row.quantity || 0)}</td><td class="num">${esc(rs(row.amount ?? row.revenue))}</td></tr>`).join('')}
        </tbody>
      </table>` : (hasValue(report.wastedItems) || hasValue(report.wasted) ? '<p class="empty">No wasted items during this shift.</p>' : ''))

  const returnedSection = sectionHtml('Returned Items Summary', returned.length ? `
      <table class="items">
        <thead><tr><th>Item Name</th><th class="qty">Qty</th><th class="num">Amount</th></tr></thead>
        <tbody>
          ${returned.map((row) => `<tr><td>${esc(row.name || 'Item')}</td><td class="qty">${esc(row.quantity || 0)}</td><td class="num">${esc(rs(row.amount ?? row.revenue))}</td></tr>`).join('')}
        </tbody>
      </table>` : (hasValue(report.returnedItems) || hasValue(report.returned) ? '<p class="empty">No returned items during this shift.</p>' : ''))

  const drawerSection = drawer
    ? gridSection('Drawer Cash Details', [
      ['Starting Balance', moneyOrCount(pickValue(drawer, ['startingBalance', 'openingFloat', 'openingBalance']))],
      ['System Cash (Starting Balance + Cash Orders)', moneyOrCount(pickValue(drawer, ['systemCash', 'expectedBeforeTips']))],
      ['Cash Tips', moneyOrCount(pickValue(drawer, ['cashTips']))],
      ['Cash In', moneyOrCount(pickValue(drawer, ['cashIn']))],
      ['Cash Pull', moneyOrCount(pickValue(drawer, ['cashPull', 'cashOut']))],
      ['Expected Closing Cash', moneyOrCount(pickValue(drawer, ['expectedClosingCash', 'expected']))],
      ['Ending Balance', moneyOrCount(pickValue(drawer, ['endingBalance', 'counted', 'closingBalance']))],
      ['Cash Difference', moneyOrCount(pickValue(drawer, ['cashDifference', 'variance', 'difference'])), true],
      ['Cash Sales', moneyOrCount(pickValue(drawer, ['cashSales']))],
      ['Cash Expenses', moneyOrCount(pickValue(drawer, ['cashExpenses']))],
    ])
    : ''

  const expensesSection = sectionHtml('Expenses', expenses.length ? `
      <table class="items">
        <thead><tr><th>Date</th><th>Expense</th><th class="num">Amount</th></tr></thead>
        <tbody>
          ${expenses.map((row) => `<tr><td>${esc(row.expenseDate || '')}</td><td>${esc([row.title, row.category].filter(Boolean).join(' · '))}</td><td class="num">${esc(rs(row.amount))}</td></tr>`).join('')}
          <tr class="strong"><td colspan="2">Total</td><td class="num">${esc(rs(expenseTotal))}</td></tr>
        </tbody>
      </table>` : `<p class="empty">No expenses. Total ${esc(rs(summary.expenses))}</p>`)

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Sales report</title>
  ${FONT_LINK}
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: Montserrat, "Segoe UI", system-ui, sans-serif; color: #111; background: #fff; }
    .sheet { width: 420px; max-width: 100%; margin: 0 auto; padding: 12px 8px 20px; }
    h1 { margin: 0 0 8px; font-size: 18px; font-weight: 700; letter-spacing: 0.06em; text-align: center; }
    .logo { display: block; height: 52px; width: auto; max-width: 140px; object-fit: contain; margin: 0 auto 6px; }
    .meta, .grid, .items { width: 100%; border-collapse: collapse; }
    .meta td { padding: 1px 0; font-size: 12px; line-height: 1.35; }
    .meta td:first-child { width: 118px; color: #333; }
    .meta td.num { font-weight: 700; }
    h2 { margin: 10px 0 2px; font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; }
    .grid td, .items th, .items td { padding: 1px 0; font-size: 12px; line-height: 1.35; vertical-align: baseline; }
    .grid td:first-child, .items th:first-child, .items td:first-child { text-align: left; }
    .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; font-weight: 700; }
    .items th { padding-bottom: 2px; font-size: 10px; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; color: #333; border-bottom: 1px solid #111; }
    .items td { border-bottom: 1px solid #ececec; }
    .qty { width: 52px; text-align: right; font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .items td.num, .items th.num { width: 96px; }
    .strong td { font-weight: 700; border-top: 1px solid #111; border-bottom: 0; padding-top: 3px; }
    .empty { margin: 0; font-size: 12px; color: #444; }
    .note { margin: 2px 0 0; font-size: 10px; color: #555; }
    @page { margin: 10mm; }
    @media print {
      body { margin: 0; }
      .sheet { width: 420px; padding: 0; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <img class="logo" src="${esc(report.logoUrl || mainLogoUrl())}" alt="" />
    <h1>SALES REPORT</h1>
    <table class="meta">
      <tr><td>Cashier</td><td class="num">${esc(report.cashier || 'Cashier')}</td></tr>
      <tr><td>Date</td><td class="num">${esc(reportDate(report.from, report.to))}</td></tr>
      ${report.branch ? `<tr><td>Branch</td><td class="num">${esc(report.branch)}</td></tr>` : ''}
    </table>
    ${shiftSection}
    ${orderDetails}
    ${report.foodpandaNote || summary.foodpandaNote ? `<p class="note">${esc(report.foodpandaNote || summary.foodpandaNote)}</p>` : ''}
    ${orderTypeSection}
    ${cashSection}
    ${creditSection}
    ${channelSection}
    ${paymentsSection}
    ${tipsSection}
    ${itemsSection}
    ${wastedSection}
    ${returnedSection}
    ${drawerSection}
    ${expensesSection}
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
  const kitchenItems = kitchenAdditions(lines)
  if (!kitchenItems.length) {
    if (target && !target.closed) target.close()
    return false
  }
  printInvoice('kitchen', { ...order, kitchenItems }, { ...ctx, addedOnly: true }, target)
  return true
}
