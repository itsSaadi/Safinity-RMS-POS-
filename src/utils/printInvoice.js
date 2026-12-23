import { mainLogoUrl } from '../components/BranchLogo'
import { dealContents, formatDateTime, formatShortDate, formatTime, lineMeta, lineName, lineVariation, orderLabel, typeLabel } from './format'
import { normalizeSalesSummary } from './salesSummary'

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
    logo: String(branch.logoUrl || branch.logo || '').trim() || mainLogoUrl(),
  }
}

function logoHtml(url) {
  const fallback = mainLogoUrl()
  const src = String(url || '').trim() || fallback
  if (!src) return ''
  return `<img class="logo" src="${esc(src)}" alt="" onerror="this.onerror=null;this.src='${esc(fallback)}'" />`
}

const FONT_LINK = `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700&display=swap" />`

const PRINT_SCRIPT = `
  <script>
    function closeTicket() {
      try { window.close(); } catch (e) {}
    }
    function goPrint() {
      if (window.__printed) return;
      window.__printed = true;
      var done = false;
      function finish() {
        if (done) return;
        done = true;
        // Close the prep/invoice tab after print OR cancel — avoid a second manual close.
        setTimeout(closeTicket, 120);
      }
      window.addEventListener('afterprint', finish);
      try {
        if (window.matchMedia) {
          var media = window.matchMedia('print');
          if (media && media.addEventListener) {
            media.addEventListener('change', function (event) {
              if (!event.matches) finish();
            });
          }
        }
      } catch (e) {}
      try { window.focus(); window.print(); } catch (e) {}
      // Chromium: print() blocks until dialog closes, then this runs.
      // Async browsers rely on afterprint / matchMedia above.
      finish();
      // Safety if afterprint never fires and print() returned early.
      setTimeout(finish, 2500);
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

function orderNoteText(notes = '') {
  return String(notes || '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !/^Guest:\s+/i.test(line) && !/^Ref:\s+/i.test(line) && !/^\[payment\]/i.test(line))
    .join('\n')
    .trim()
}

function customerNameOf(order) {
  if (!order) return ''
  const nested = order.customer && typeof order.customer === 'object' ? order.customer : null
  const fromNotes = String(order.notes || '')
    .split('\n')
    .map((line) => line.trim())
    .find((line) => /^Guest:\s+\S/i.test(line))
  return filled(
    typeof order.customer === 'string' ? order.customer : '',
  )
    || filled(order.customerName)
    || filled(nested?.name)
    || filled(nested?.fullName)
    || (fromNotes ? fromNotes.replace(/^Guest:\s+/i, '').trim() : '')
    || ''
}

function metaRows(order, user, { runningOrder = true } = {}) {
  const created = order.createdAt ? new Date(order.createdAt) : new Date()
  const channel = orderChannel(order.type)
  const dineIn = channel === 'dine-in'
  const address = deliveryAddress(order)
  const customerName = customerNameOf(order)
  const when = [formatShortDate(created), formatTime(created)].filter(Boolean).join(' · ')
  return [
    runningOrder && order.isEdited ? ['Ticket', 'Running Order'] : null,
    customerName ? ['Customer Name', customerName] : null,
    filled(order.phone) ? ['Customer Number', filled(order.phone)] : null,
    address ? ['Address', address, true] : null,
    ['Order Type', filled(typeLabel(order.type))],
    dineIn ? ['Table Number', filled(order.table)] : null,
    when ? ['Date / Time', when] : null,
    ['Order Taker', filled(user?.name)],
    ['Channel', filled(order.source)],
    ['Waiter', filled(order.waiter)],
    ['Rider', filled(order.rider)],
    ['Payment Type', filled(order.paymentTypeName) || prettyMethod(order.paymentMethod) || 'Cash'],
    ['Order Note', filled(orderNoteText(order.notes)), true],
  ].filter((row) => row && row[1])
}

function metaHtml(order, user, options) {
  return `<div class="facts">${metaRows(order, user, options).map(([label, value, wrap]) => `<div class="fact"><span class="label">${esc(label)}</span><span class="val${wrap ? ' wrap' : ''}">${esc(value)}</span></div>`).join('')}</div>`
}

function phonesHtml(phones) {
  if (!phones?.length) return ''
  // Stack numbers vertically — side-by-side wraps badly on 80mm printers.
  return `<div class="phones">${phones.map((phone) => `<div>${esc(phone)}</div>`).join('')}</div>`
}

function taxHtml(shop) {
  const rows = [
    shop.strn ? ['STN', shop.strn] : null,
    shop.ntn ? ['NTN', shop.ntn] : null,
  ].filter(Boolean)
  if (!rows.length) return ''
  return `<div class="tax">${rows.map(([label, value]) => `<div>${esc(label)}: ${esc(value)}</div>`).join('')}</div>`
}

function invoiceItemName(item) {
  const base = String(item?.name || lineName(item) || '').trim()
  const variation = lineVariation(item) || String(item?.variationName || '').trim()
  const clean = variation && base.includes(`(${variation})`)
    ? base.replace(`(${variation})`, '').trim()
    : base
  const bracket = variation ? ` <span class="var">(${esc(variation)})</span>` : ''
  return `${esc(clean)}${bracket}`
}

function itemLinesHtml(order, { showPrice }) {
  const items = order.items || []
  const rows = items.map((item) => {
    const meta = lineMeta(item)
    const note = item.instructions ? `<div class="note">Note: ${esc(item.instructions)}</div>` : ''
    const sub = meta ? `<div class="sub">${esc(meta)}</div>` : ''
    const inside = (item.dealLines || []).map((line) => `<div class="sub">${esc(line.qty)} <span class="times">x</span> ${esc(line.label)}</div>`).join('')
    const lineTotal = money(item.unitPrice * item.qty)
    return `
      <tr>
        <td>
          <div class="name">${invoiceItemName(item)}</div>
          ${sub}
          ${inside}
          ${note}
        </td>
        <td class="amt">
          <span class="qty">${esc(item.qty)}</span>
          ${showPrice ? `<span class="price">${esc(lineTotal)}</span>` : ''}
        </td>
      </tr>
    `
  }).join('')
  return `
    <table class="lines">
      <colgroup>
        <col />
        <col class="amt-col" />
      </colgroup>
      <thead>
        <tr>
          <th>Items</th>
          <th class="amt"><span class="qty">Qty</span>${showPrice ? '<span class="price">Price</span>' : ''}</th>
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
    discount > 0
      ? [
        (() => {
          const bits = [order.discountName, order.voucherCode || order.voucherName].filter(Boolean)
          return bits.length ? `Discount · ${bits.join(' · ')}` : 'Discount'
        })(),
        money(discount),
      ]
      : null,
    tax > 0 ? [`${order.taxInclusive ? 'Tax incl.' : 'Tax'}${order.taxPercent ? ` (${order.taxPercent}%)` : ''}`, money(tax)] : null,
    service > 0 ? ['Service charges', money(service)] : null,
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

function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100
}

function methodBill(order, percent) {
  const discount = Number(order.discountAmount) || 0
  const storedTax = Number(order.taxAmount) || 0
  const service = Number(order.serviceCharge) || 0
  const delivery = Number(order.deliveryCharge) || 0
  const subtotal = Number(order.subtotal) || Math.max(0, Number(order.amount) - storedTax - delivery - service + discount)
  const afterDiscount = Math.max(0, subtotal - discount)
  const inclusive = Boolean(order.taxInclusive)
  const rate = Math.max(0, Number(percent) || 0)
  const tax = rate > 0
    ? (inclusive
      ? roundMoney((afterDiscount * rate) / (100 + rate))
      : roundMoney((afterDiscount * rate) / 100))
    : 0
  const total = inclusive
    ? roundMoney(afterDiscount + service + delivery)
    : roundMoney(afterDiscount + tax + service + delivery)
  return { tax, total }
}

function payColumn(label, rate, bill) {
  return `<div class="pay-col">
    <div class="pay-head">${esc(label)} (Tax ${Number(rate).toFixed(1)}%)</div>
    <div>Tax: ${bill.tax.toFixed(2)}</div>
    <div>Grand Total: ${esc(money(bill.total))}</div>
  </div>`
}

function unpaidPayHtml(order, ctx) {
  if (String(order.paymentStatus || '').toLowerCase() === 'paid') return ''
  const branch = ctx.user?.branch || {}
  const showBoth = ctx.showBothPaymentInvoices ?? branch.showBothPaymentInvoices
  if (showBoth !== true) return ''
  const cashRate = Math.max(0, Number(ctx.cashTaxPercent ?? branch.cashTaxPercent) || 0)
  const cardRate = Math.max(0, Number(ctx.cardTaxPercent ?? branch.cardTaxPercent) || 0)
  if (!cashRate && !cardRate) return ''
  return `<div class="dash"></div><div class="pay-split">${payColumn('CASH', cashRate, methodBill(order, cashRate))}<div class="pay-rule"></div>${payColumn('CARD', cardRate, methodBill(order, cardRate))}</div>`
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
      color: #000;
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
    .muted { color: #111; font-weight: 600; }
    .title { font-size: 16px; font-weight: 800; margin: 8px 0 10px; color: #000; }
    .shop-name { font-size: 18px; font-weight: 800; margin: 4px 0; }
    .dash {
      border: 0;
      height: 3px;
      margin: 10px 0;
      background: repeating-linear-gradient(to right, #000 0 8px, #fff 8px 12px);
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .facts { margin-top: 2px; }
    .fact {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 12px;
      margin: 1px 0;
    }
    .label { color: #000; font-weight: 700; white-space: nowrap; }
    .val { font-weight: 600; text-align: right; white-space: nowrap; }
    .val.wrap { white-space: normal; max-width: 62%; }
    .phones {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 1px;
      margin-top: 2px;
      font-weight: 600;
      line-height: 1.35;
    }
    .tax { margin-top: 2px; font-size: 11px; font-weight: 600; line-height: 1.35; }
    .order-no { text-align: center; font-weight: 800; font-size: 14px; margin: 4px 0 0; }
    table.lines { width: 100%; border-collapse: collapse; table-layout: fixed; }
    table.lines col.amt-col { width: 118px; }
    table.lines th, table.lines td { vertical-align: top; padding: 0; }
    table.lines th { font-weight: 800; font-size: 10px; text-align: left; padding-bottom: 6px; color: #000; }
    table.lines td { padding-bottom: 5px; }
    table.lines th.amt, table.lines td.amt { text-align: right; white-space: nowrap; }
    table.lines .qty { display: inline-block; width: 22px; text-align: right; font-weight: 600; font-size: 10px; }
    table.lines .price { display: inline-block; width: 78px; text-align: right; font-weight: 600; font-size: 10px; }
    table.lines .name { font-weight: 600; font-size: 10px; text-transform: uppercase; }
    table.lines .var { font-size: 8px; font-weight: 600; text-transform: none; }
    .name { font-weight: 500; font-size: 11px; text-transform: uppercase; }
    .var { font-size: 9px; font-weight: 600; text-transform: none; }
    .times { font-size: 8px; font-weight: 600; text-transform: none; }
    .sub, .note { color: #111; font-size: 9px; font-weight: 600; }
    table.lines .sub, table.lines .note { font-size: 9px; }
    .trow {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      margin: 3px 0;
      color: #000;
      font-size: 12px;
      font-weight: 800;
    }
    .trow span { color: #000; font-weight: 800; }
    .trow.total { font-weight: 900; font-size: 14px; margin-top: 6px; }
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
      height: 86px;
      width: auto;
      max-width: 88%;
      object-fit: contain;
      margin: 0 auto 8px;
      filter: grayscale(1) contrast(1.55) brightness(0.62);
    }
    .footer { text-align: center; color: #000; font-size: 11px; font-weight: 700; }
    .pay-split { display: flex; align-items: stretch; gap: 8px; margin: 4px 0; color: #000; font-weight: 700; }
    .pay-col { flex: 1; }
    .pay-rule {
      width: 3px;
      align-self: stretch;
      background: repeating-linear-gradient(to bottom, #000 0 8px, #fff 8px 12px);
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .pay-head { font-weight: 800; margin-bottom: 2px; }
    @media print {
      body { margin: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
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
    ${metaHtml(order, ctx.user, { runningOrder: false })}
    <div class="dash"></div>
    <div class="order-no">Order No ${esc(orderLabel(order))}</div>
    <div class="dash"></div>
    ${itemLinesHtml(order, { showPrice: true })}
    <div class="dash"></div>
    ${totalsHtml(order)}
    ${unpaidPayHtml(order, ctx)}
    <div class="dash"></div>
    <div class="status">${paid ? 'PAID' : 'UNPAID'}</div>
    <div class="footer">
      <div>Powered By Safinity Solutions 😉</div>
      <div>${esc(formatDateTime(new Date()))}</div>
    </div>
  `, options)
}

export function customerInvoiceDocument(order, ctx = {}) {
  return buildCustomerHtml(attachDealLines(order, ctx), ctx, { autoPrint: false })
}

export function kitchenInvoiceDocument(order, ctx = {}) {
  return buildKitchenHtml(attachDealLines(order, ctx), ctx, { autoPrint: false })
}

export function provisionInvoiceDocument(order, ctx = {}) {
  return buildProvisionHtml(attachDealLines(order, ctx), ctx, { autoPrint: false })
}

function buildProvisionHtml(order, ctx, options) {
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
    <div class="dash"></div>
    <div class="order-no">Order No ${esc(orderLabel(order))}</div>
    <div class="dash"></div>
    ${itemLinesHtml(order, { showPrice: true })}
    <div class="dash"></div>
    ${totalsHtml(order)}
    <div class="dash"></div>
    <div class="status">${paid ? 'PAID' : 'UNPAID'}</div>
    ${order.isEdited ? '<div class="status" style="font-size:16px;margin-top:0;">RUNNING ORDER</div>' : ''}
    <div class="footer">
      <div>Powered By Safinity Solutions 😉</div>
      <div>${esc(formatDateTime(new Date()))}</div>
    </div>
  `, options)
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

function buildKitchenHtml(order, ctx, options) {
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
    const inside = (item.dealLines || []).map((line) => `<div class="sub">${esc(line.qty)} <span class="times">x</span> ${esc(line.label)}</div>`).join('')
    return `<div class="item"><div class="name">${esc(qty)} <span class="times">x</span> ${invoiceItemName(item)}</div>${sub}${inside}${tip}</div>`
  }).join('')
  const orderType = filled(typeLabel(order.type)) || '—'
  const when = [formatShortDate(created), formatTime(created)].filter(Boolean).join(', ')
  const detailRows = [
    filled(order.customer) ? ['Customer', filled(order.customer)] : null,
    order.table ? ['Table', filled(order.table)] : null,
    order.waiter ? ['Waiter', filled(order.waiter)] : null,
    when ? ['Time', when] : null,
    note ? ['Order note', note, true] : null,
  ].filter((row) => row && row[1])

  return shell('Kitchen KOT', `
    <div class="center">
      <div class="title" style="margin:0 0 6px;letter-spacing:0.06em;">Kitchen KOT</div>
      <div class="shop-name" style="font-size:16px;margin:0;">${esc(orderType)}</div>
      <div class="order-no" style="margin-top:6px;">${esc(orderLabel(order))}</div>
      ${order.isEdited ? '<div class="status" style="font-size:14px;margin:6px 0 0;">RUNNING ORDER</div>' : ''}
    </div>
    <div class="dash"></div>
    <div class="facts">
      ${detailRows.map(([label, value, wrap]) => `<div class="fact"><span class="label">${esc(label)}</span><span class="val${wrap ? ' wrap' : ''}">${esc(value)}</span></div>`).join('')}
    </div>
    <div class="dash"></div>
    ${items || '<div class="name">No items</div>'}
  `, options)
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
  // Keep the popup alive across awaits — browsers may close a blank window.
  try {
    win.document.write('<!doctype html><title>Printing…</title><body style="font:14px sans-serif;padding:16px">Preparing print…</body>')
    win.document.close()
  } catch {
    // Cross-window write can fail; location.href still works after await.
  }
  return win
}

export function printInvoice(type, order, ctx = {}, target) {
  if (!order) throw new Error('No order to print')
  const detailed = attachDealLines(order, ctx)

  let html = ''
  if (type === 'kitchen') html = buildKitchenHtml(detailed, ctx)
  else if (type === 'provision') html = buildProvisionHtml(detailed, ctx)
  else html = buildCustomerHtml(detailed, ctx)

  const ready = target && !target.closed ? target : null
  // Prefer writing into the click-armed window so "Preparing…" is replaced (no orphan tab).
  if (ready) {
    try {
      ready.document.open()
      ready.document.write(html)
      ready.document.close()
      try { ready.focus() } catch { /* ignore */ }
      return ready
    } catch {
      // Fall through to blob navigation.
    }
  }

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  if (ready) {
    try {
      ready.location.href = url
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
      return ready
    } catch {
      // Open a fresh window below.
    }
  }
  const win = window.open(url, '_blank', 'width=480,height=760')
  if (!win) {
    URL.revokeObjectURL(url)
    // Armed prep window is useless if we could not print — close it.
    try { ready?.close() } catch { /* ignore */ }
    throw new Error('Allow pop-ups to print invoices')
  }
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  // If we had to open a second window, drop the empty prep tab.
  if (ready && ready !== win) {
    try { ready.close() } catch { /* ignore */ }
  }
  return win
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
  const summary = normalizeSalesSummary(report.summary || {})
  const expenses = report.expenses || []
  const payments = report.payments || report.byPaymentType || []
  const orderTypes = report.byOrderType || []
  const channels = (report.bySource?.length && report.bySource)
    || (report.channelSales?.length && report.channelSales)
    || report.channels
    || []
  const shift = report.shiftDetails || report.shift || null
  const expenseTotal = expenses.reduce((sum, row) => sum + (Number(row.amount) || 0), 0)

  const orderCount = Number(pickValue(summary, ['orderCount', 'totalOrders', 'orders']) || 0)
  const paidOrders = Number(pickValue(summary, ['paidOrders', 'completedOrders']) || 0)
  const grossSales = Number(pickValue(summary, ['grossSales', 'gross', 'subtotal']) || 0)
  const netSales = Number(pickValue(summary, ['netSales', 'net']) || 0)
  const ttv = Number(pickValue(summary, ['ttv', 'totalSale', 'totalTransactionValue']) || 0)
  const avgPerOrder = pickValue(summary, ['avgPerOrder', 'averageOrder', 'averagePerOrder'])
  const avg = hasValue(avgPerOrder)
    ? Number(avgPerOrder)
    : (paidOrders > 0 ? ttv / paidOrders : (orderCount > 0 ? ttv / orderCount : 0))
  const charges = pickValue(summary, ['charges'])
  const chargesValue = hasValue(charges)
    ? Number(charges)
    : (Number(summary.serviceCharge) || 0) + (Number(summary.deliveryCharge) || 0)

  const shiftUser = pickValue(shift, ['openedByName', 'userName', 'cashier', 'name']) || report.cashier
  const shiftStart = pickValue(shift, ['openedAt', 'startTime', 'startedAt'])
  const shiftEnd = pickValue(shift, ['closedAt', 'endTime', 'endedAt'])
  const hours = pickValue(shift, ['workingHours', 'duration']) || workingHoursLabel(shiftStart, shiftEnd)
  const shiftSection = (shiftStart || shiftEnd || hours)
    ? gridSection('Shift', [
      ['Cashier', moneyOrCount(shiftUser, 'text')],
      ['Start', moneyOrCount(shiftStart ? formatDateTime(shiftStart) : '', 'text')],
      ['End', moneyOrCount(shiftEnd ? formatDateTime(shiftEnd) : '', 'text')],
      ['Working Hours', moneyOrCount(hours, 'text')],
    ])
    : ''

  const salesSnapshot = gridSection('Sales', [
    ['Gross Sales', moneyOrCount(grossSales)],
    ['Net Sales', moneyOrCount(netSales)],
    ['Transactional (TTV)', moneyOrCount(ttv), true],
  ])

  const orderDetails = gridSection('Total Order Details', [
    ['Total Orders', moneyOrCount(orderCount, 'count')],
    ['Completed Orders', moneyOrCount(paidOrders || pickValue(summary, ['completedOrders']), 'count')],
    ['Cancelled Orders', moneyOrCount(pickValue(summary, ['cancelledOrders']), 'count')],
    ['Cancelled Amount', moneyOrCount(pickValue(summary, ['cancelledOrdersAmount', 'cancelledAmount', 'cancelledSales']))],
    ['Avg per Order', moneyOrCount(avg)],
    ['Tax', moneyOrCount(pickValue(summary, ['taxAmount', 'tax']))],
    ['Discount', moneyOrCount(pickValue(summary, ['discountAmount', 'discount']))],
    ['Charges', moneyOrCount(chargesValue)],
    ['Service charges', moneyOrCount(pickValue(summary, ['serviceCharge', 'service']))],
    ['Delivery Charges', moneyOrCount(pickValue(summary, ['deliveryCharge', 'delivery']))],
    ['Expenses', moneyOrCount(pickValue(summary, ['expenses']) ?? (expenses.length ? expenseTotal : undefined))],
  ])

  const orderTypeTotalCount = orderTypes.reduce((sum, row) => sum + (Number(row.orderCount ?? row.count) || 0), 0)
  const orderTypeTotalSales = orderTypes.reduce((sum, row) => sum + (Number(row.paidSales ?? row.sales ?? row.ttv ?? row.total) || 0), 0)
  const orderTypeSection = orderTypes.length
    ? sectionHtml('By Order Type', `
      <table class="items">
        <thead><tr><th>Type</th><th class="qty">Orders</th><th class="num">Amount</th></tr></thead>
        <tbody>
          ${orderTypes.map((row) => {
            const count = row.orderCount ?? row.count ?? 0
            const amount = row.paidSales ?? row.sales ?? row.ttv ?? row.total ?? 0
            return `<tr><td>${esc(typeLabel(row.orderType || row.name || 'Order'))}</td><td class="qty">${esc(count)}</td><td class="num">${esc(rs(amount))}</td></tr>`
          }).join('')}
          <tr class="strong"><td>Total</td><td class="qty">${esc(orderTypeTotalCount)}</td><td class="num">${esc(rs(orderTypeTotalSales))}</td></tr>
        </tbody>
      </table>`)
    : ''

  const channelSection = channels.length
    ? sectionHtml('By Channel', `
      <table class="items">
        <thead><tr><th>Channel</th><th class="qty">Orders</th><th class="num">Amount</th></tr></thead>
        <tbody>
          ${channels.map((row) => `<tr><td>${esc(row.source || row.channelName || row.name || 'Channel')}</td><td class="qty">${esc(row.orderCount ?? row.count ?? 0)}</td><td class="num">${esc(rs(row.paidSales ?? row.sales ?? row.ttv))}</td></tr>`).join('')}
          <tr class="strong"><td>Total</td><td class="qty">${esc(channels.reduce((sum, row) => sum + (Number(row.orderCount ?? row.count) || 0), 0))}</td><td class="num">${esc(rs(channels.reduce((sum, row) => sum + (Number(row.paidSales ?? row.sales ?? row.ttv) || 0), 0)))}</td></tr>
        </tbody>
      </table>`)
    : ''

  const paymentsSection = payments.length
    ? sectionHtml('By Payment', `
      <table class="items">
        <thead><tr><th>Type</th><th class="qty">Orders</th><th class="num">Amount</th></tr></thead>
        <tbody>
          ${payments.map((row) => `<tr><td>${esc(row.paymentTypeName || row.name || 'Payment')}</td><td class="qty">${esc(row.orderCount || 0)}</td><td class="num">${esc(rs(row.sales ?? row.ttv ?? row.collected))}</td></tr>`).join('')}
          <tr class="strong"><td>Total</td><td class="qty">${esc(payments.reduce((sum, row) => sum + (Number(row.orderCount) || 0), 0))}</td><td class="num">${esc(rs(payments.reduce((sum, row) => sum + (Number(row.sales ?? row.ttv ?? row.collected) || 0), 0)))}</td></tr>
        </tbody>
      </table>`)
    : ''

  const expensesSection = expenses.length
    ? sectionHtml('Expenses', `
      <table class="items">
        <thead><tr><th>Date</th><th>Expense</th><th class="num">Amount</th></tr></thead>
        <tbody>
          ${expenses.map((row) => `<tr><td>${esc(row.expenseDate || '')}</td><td>${esc([row.title, row.category].filter(Boolean).join(' · '))}</td><td class="num">${esc(rs(row.amount))}</td></tr>`).join('')}
          <tr class="strong"><td colspan="2">Total</td><td class="num">${esc(rs(expenseTotal))}</td></tr>
        </tbody>
      </table>`)
    : ''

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
    ${salesSnapshot}
    ${orderDetails}
    ${report.foodpandaNote || summary.foodpandaNote ? `<p class="note">${esc(report.foodpandaNote || summary.foodpandaNote)}</p>` : ''}
    ${orderTypeSection}
    ${channelSection}
    ${paymentsSection}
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
