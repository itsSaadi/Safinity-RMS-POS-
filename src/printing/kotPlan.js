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

function collapseToMaster(jobs, master, separate) {
  const names = new Set(jobs.map((job) => job.printer))
  if (names.size <= 1) return { jobs, skipped: [] }
  if (!master) return { jobs: [], skipped: [{ reason: 'Multiple printers is off' }] }
  const groups = jobs.flatMap((job) => job.groups)
  if (separate) {
    return { jobs: groups.map((group) => ({ printer: master, groups: [group] })), skipped: [] }
  }
  return { jobs: [{ printer: master, groups }], skipped: [] }
}

/**
 * Kitchen tickets for one terminal.
 * Each line follows the KOT printer that owns its category. Unmapped lines use the master printer.
 * Item-wise still routes by category. printMultiplePrinters false keeps every ticket on one printer.
 * separateKotsOnSinglePrinter keeps one ticket per category even on the same printer.
 */
export function planKotJobs(order, device, settings = {}) {
  const items = Array.isArray(order?.kitchenItems)
    ? order.kitchenItems
    : (Array.isArray(order?.items) ? order.items : [])
  const master = String(device?.masterKotPrinter || '').trim()
  const printers = Array.isArray(device?.kotPrinters) ? device.kotPrinters : []
  const separate = Boolean(settings.separateKotsOnSinglePrinter)
  if (!items.length) return { jobs: [], skipped: [] }

  if (printers.length === 0) {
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

  const planned = separate
    ? { jobs: routed.map(({ printer, group }) => ({ printer, groups: [group] })), skipped }
    : { jobs: mergeByPrinter(routed), skipped }

  if (settings.printMultiplePrinters) return planned
  const collapsed = collapseToMaster(planned.jobs, master, separate)
  return { jobs: collapsed.jobs, skipped: [...planned.skipped, ...collapsed.skipped] }
}

function mergeByPrinter(routed) {
  const merged = new Map()
  for (const row of routed) {
    if (!merged.has(row.printer)) merged.set(row.printer, { printer: row.printer, groups: [] })
    merged.get(row.printer).groups.push(row.group)
  }
  return [...merged.values()]
}
