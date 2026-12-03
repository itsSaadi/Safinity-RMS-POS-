function groupByCategory(items) {
  const grouped = new Map()
  for (const item of items) {
    const categoryId = String(item?.categoryId || '').trim()
    const key = categoryId || '__unmapped__'
    if (!grouped.has(key)) {
      grouped.set(key, {
        categoryId,
        categoryName: item?.categoryName || '',
        items: [],
      })
    }
    const group = grouped.get(key)
    if (!group.categoryName && item?.categoryName) group.categoryName = item.categoryName
    group.items.push(item)
  }
  return [...grouped.values()]
}

function printerForCategory(printers, categoryId) {
  if (!categoryId) return null
  return printers.find((printer) => (printer.categoryIds || []).some((id) => String(id) === categoryId)) || null
}

/**
 * Kitchen tickets for one terminal.
 * Category maps are used when kot printers are configured.
 * Item selection falls back to the master printer until item maps exist.
 * separateKotsOnSinglePrinter keeps one ticket per category even on the same printer.
 */
export function planKotJobs(order, device, settings = {}) {
  const items = Array.isArray(order?.items) ? order.items : []
  const master = String(device?.masterKotPrinter || '').trim()
  const printers = Array.isArray(device?.kotPrinters) ? device.kotPrinters : []
  const selection = settings.kotSelectionType === 'item' ? 'item' : 'category'
  const separate = Boolean(settings.separateKotsOnSinglePrinter)
  if (!items.length) return { jobs: [], skipped: [] }

  if (selection === 'item' || printers.length === 0) {
    if (!master) return { jobs: [], skipped: [{ reason: 'No master kitchen printer' }] }
    return {
      jobs: [{ printer: master, groups: [{ categoryId: '', categoryName: '', items }] }],
      skipped: [],
    }
  }

  const routed = []
  const skipped = []
  for (const group of groupByCategory(items)) {
    const mapped = printerForCategory(printers, group.categoryId)
    const printer = String(mapped?.name || master || '').trim()
    if (!printer) {
      skipped.push({ reason: `No printer for ${group.categoryName || 'unmapped items'}` })
      continue
    }
    routed.push({ printer, group })
  }

  if (separate) {
    return {
      jobs: routed.map(({ printer, group }) => ({ printer, groups: [group] })),
      skipped,
    }
  }

  const merged = new Map()
  for (const row of routed) {
    if (!merged.has(row.printer)) merged.set(row.printer, { printer: row.printer, groups: [] })
    merged.get(row.printer).groups.push(row.group)
  }
  return { jobs: [...merged.values()], skipped }
}
