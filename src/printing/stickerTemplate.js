function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** One 58mm × 37mm label for a single order line. */
export function stickerLabelHtml({ shopName = '', orderNumber = '', item }) {
  const qty = Math.max(1, Number(item?.qty ?? item?.quantity) || 1)
  const base = item?.name || 'Item'
  const variation = item?.variation || item?.variationName || ''
  const name = variation && !String(base).includes(`(${variation})`) ? `${base} (${variation})` : base
  const detail = (item?.choices || []).filter(Boolean).join(', ')
  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Sticker ${esc(orderNumber)}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #111; }
    .label {
      width: 58mm;
      height: 37mm;
      padding: 2mm 2.5mm;
      overflow: hidden;
    }
    .shop { font-size: 8px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; }
    .order { margin-top: 1mm; font-size: 9px; font-weight: 700; }
    .name { margin-top: 1.5mm; font-size: 13px; font-weight: 800; line-height: 1.15; text-transform: uppercase; }
    .detail { margin-top: 0.5mm; font-size: 9px; }
  </style>
</head>
<body>
  <div class="label">
    <div class="shop">${esc(shopName || 'Safinity RMS')}</div>
    <div class="order">${esc(orderNumber || 'Order')}</div>
    <div class="name">${esc(qty)} x ${esc(name)}</div>
    ${detail ? `<div class="detail">${esc(detail)}</div>` : ''}
  </div>
</body>
</html>`
}
