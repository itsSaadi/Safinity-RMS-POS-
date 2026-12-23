function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function lineHtml(item, large) {
  const qty = Math.max(1, Number(item.qty ?? item.quantity) || 1)
  const base = item.name || 'Item'
  const variation = typeof item.variation === 'object'
    ? String(item.variation?.name || '').trim()
    : String(item.variation || item.variationName || '').trim()
  const clean = variation && String(base).includes(`(${variation})`)
    ? String(base).replace(`(${variation})`, '').trim()
    : base
  const name = `${variation ? `<span class="var">(${esc(variation)})</span> ` : ''}${esc(clean)}`
  const detail = (item.choices || []).filter(Boolean).join(', ')
  const note = item.instructions || item.notes || ''
  return `
    <div class="item ${large ? 'large' : 'small'}">
      <div class="name">${esc(qty)} x ${name}</div>
      ${detail ? `<div class="detail">${esc(detail)}</div>` : ''}
      ${note ? `<div class="note">Note: ${esc(note)}</div>` : ''}
    </div>
  `
}

export function kotTicketHtml({
  shopName = 'Safinity RMS',
  orderNumber = '',
  orderType = '',
  table = '',
  waiter = '',
  notes = '',
  groups = [],
  fontSize = 'small',
  when = '',
}) {
  const large = fontSize === 'large'
  const sections = (groups.length ? groups : [{ categoryName: '', items: [] }]).map((group) => {
    const lines = (group.items || []).map((item) => lineHtml(item, large)).join('')
    return lines
  }).join('')
  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>KOT ${esc(orderNumber)}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #111; }
    .ticket { width: 80mm; margin: 0 auto; padding: 8px 10px 14px; }
    .center { text-align: center; }
    .shop { font-size: 16px; font-weight: 800; }
    .kicker { font-size: 12px; font-weight: 800; letter-spacing: 0.08em; margin-top: 4px; }
    .order { font-size: 18px; font-weight: 900; margin: 6px 0; }
    .meta { font-size: 12px; font-weight: 700; }
    .dash {
      border: 0;
      height: 3px;
      margin: 8px 0;
      background: repeating-linear-gradient(to right, #000 0 8px, #fff 8px 12px);
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .item { margin-top: 6px; }
    .item.small .name { font-size: 13px; }
    .item.large .name { font-size: 20px; }
    .name { font-weight: 800; text-transform: uppercase; }
    .var { font-size: 0.78em; font-weight: 700; text-transform: none; }
    .detail, .note { font-size: 12px; }
    .item.large .detail, .item.large .note { font-size: 16px; font-weight: 700; }
    .note { font-style: italic; }
  </style>
</head>
<body>
  <div class="ticket">
    <div class="center">
      <div class="shop">${esc(shopName)}</div>
      <div class="kicker">KITCHEN</div>
      <div class="order">${esc(orderNumber || 'Order')}</div>
    </div>
    <div class="meta">
      ${orderType ? `<div>${esc(orderType)}</div>` : ''}
      ${table ? `<div>Table ${esc(table)}</div>` : ''}
      ${waiter ? `<div>Waiter ${esc(waiter)}</div>` : ''}
      ${when ? `<div>${esc(when)}</div>` : ''}
    </div>
    <div class="dash"></div>
    ${sections || '<div class="name">No items</div>'}
    ${notes ? `<div class="dash"></div><div class="note">Order note: ${esc(notes)}</div>` : ''}
  </div>
</body>
</html>`
}
