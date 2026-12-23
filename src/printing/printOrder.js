import { formatTime, orderLabel, typeLabel } from '../utils/format'
import { preparePrintWindow, printInvoice } from '../utils/printInvoice'
import { planKotJobs } from './kotPlan'
import { kotTicketHtml } from './kotTemplate'
import { customerReceiptHtml } from './receiptTemplate'
import { stickerLabelHtml } from './stickerTemplate'
import {
  deviceForTerminal,
  readStoredMac,
  refreshPrintSettings,
  resolveDeviceByMac,
  settingsFromUser,
  writeStoredMac,
} from './printSettings'
import { connectQz, printHtml, readTerminalMac } from './qz'

let armedWindow = null
let armedKitchenWindow = null

export function armCustomerPrintWindow(win) {
  armedWindow = win || null
}

export function armKitchenPrintWindow(win) {
  armedKitchenWindow = win || null
}

export function consumeArmedPrintWindow() {
  const win = armedWindow
  armedWindow = null
  return win && !win.closed ? win : null
}

export function consumeArmedKitchenWindow() {
  const win = armedKitchenWindow
  armedKitchenWindow = null
  return win && !win.closed ? win : null
}

/** Open customer (+ kitchen) print windows during the click gesture. */
export function armPlacePrintWindows(user, { kitchen = true } = {}) {
  const settings = settingsFromUser(user)
  if (settings.useQzTray) return { customer: null, kitchen: null }
  const customer = preparePrintWindow()
  let kitchenWin = null
  if (kitchen) {
    try {
      kitchenWin = preparePrintWindow()
    } catch (error) {
      customer.close()
      throw error
    }
  }
  armCustomerPrintWindow(customer)
  armKitchenPrintWindow(kitchenWin)
  return { customer, kitchen: kitchenWin }
}

function withCategory(item, productById) {
  if (item?.categoryId) return item
  const product = productById(item?.productId)
  if (!product?.category) return item
  return {
    ...item,
    categoryId: String(product.category),
    categoryName: item.categoryName || product.categoryName || '',
  }
}

function withCategories(order, productById) {
  if (typeof productById !== 'function') return order
  return {
    ...order,
    items: (order.items || []).map((item) => withCategory(item, productById)),
    kitchenItems: Array.isArray(order.kitchenItems)
      ? order.kitchenItems.map((item) => withCategory(item, productById))
      : order.kitchenItems,
  }
}

function shopName(ctx) {
  return ctx.branchLabel || ctx.user?.branch?.name || 'Safinity RMS'
}

function browserCustomer(order, ctx, target) {
  printInvoice('customer', order, ctx, target || undefined)
}

async function sendJobs(qz, jobs, parallel) {
  const run = (job) => printHtml(qz, job.printer, job.html).then(
    () => ({ ok: true, printer: job.printer }),
    (error) => ({ ok: false, printer: job.printer, message: error?.message || 'Could not print' }),
  )
  if (parallel) return Promise.all(jobs.map(run))
  const results = []
  for (const job of jobs) results.push(await run(job))
  return results
}

async function printWithQz(order, settings, ctx) {
  const qz = await connectQz()
  let mac = readStoredMac()
  try {
    const detected = await readTerminalMac(qz)
    if (detected) {
      mac = detected
      writeStoredMac(detected)
    }
  } catch (error) {
    console.warn('[print] MAC lookup failed', error)
  }

  let device = deviceForTerminal(settings, mac) || resolveDeviceByMac(settings, mac)
  if (ctx.branchId && mac) {
    try {
      const fresh = await refreshPrintSettings(ctx.branchId, mac, settings)
      if (fresh?.settings) settings = fresh.settings
      device = fresh?.device || resolveDeviceByMac(settings, mac)
    } catch (error) {
      console.warn('[print] by-mac refresh failed', error)
    }
  }

  if (!device) {
    console.warn('[print] No print device for this terminal', mac || '(no mac)')
    throw new Error(mac
      ? `This terminal is ${mac}. Set that MAC on a device in printer settings`
      : 'This terminal is not set up for QZ printing')
  }

  const jobs = []
  const notes = []
  const wantCustomer = ctx.printSlips !== 'kitchen'
  if (wantCustomer) {
    if (device.customerReceiptPrinter) {
      jobs.push({
        printer: device.customerReceiptPrinter,
        html: customerReceiptHtml(order, ctx),
      })
    } else {
      notes.push('No customer receipt printer')
    }
  }

  // Kitchen slip prints on place/complete even when the kitchen board is off.
  const wantKitchen = ctx.printSlips !== 'customer'
  if (wantKitchen) {
    const plan = planKotJobs(order, device, settings)
    for (const skipped of plan.skipped) notes.push(skipped.reason)
    const when = order.createdAt ? formatTime(order.createdAt) : ''
    for (const kot of plan.jobs) {
      jobs.push({
        printer: kot.printer,
        html: kotTicketHtml({
          shopName: shopName(ctx),
          orderNumber: orderLabel(order),
          orderType: typeLabel(order.type),
          table: order.table || '',
          waiter: order.waiter || '',
          notes: order.notes || '',
          groups: kot.groups,
          fontSize: settings.kotItemFontSize,
          when,
        }),
      })
    }
  }

  if (settings.stickerPrinting && wantCustomer) {
    const stickerPrinter = device.customerReceiptPrinter || device.masterKotPrinter
    if (!stickerPrinter) notes.push('No printer for stickers')
    else {
      for (const item of order.items || []) {
        jobs.push({
          printer: stickerPrinter,
          html: stickerLabelHtml({
            shopName: shopName(ctx),
            orderNumber: orderLabel(order),
            item,
          }),
        })
      }
    }
  }

  if (!jobs.length) throw new Error(notes[0] || 'No printers configured for this terminal')

  const results = await sendJobs(qz, jobs, settings.printMultiplePrinters)
  const failed = results.filter((row) => !row.ok)
  if (failed.length || notes.length) {
    const reason = [...notes, ...failed.map((row) => `${row.printer}: ${row.message}`)].join('. ')
    throw new Error(reason)
  }
}

export function printPlacedOrder(order, ctx = {}) {
  const customerTarget = consumeArmedPrintWindow()
  const kitchenTarget = consumeArmedKitchenWindow()
  const detailed = withCategories(order, ctx.productById)
  const settings = settingsFromUser(ctx.user)
  const printSlips = ctx.printSlips === 'customer' || ctx.printSlips === 'kitchen' ? ctx.printSlips : 'both'
  const run = (async () => {
    if (!settings.useQzTray) {
      if (printSlips === 'customer' || printSlips === 'both') {
        browserCustomer(detailed, ctx, customerTarget)
      } else {
        customerTarget?.close()
      }
      if (printSlips === 'kitchen' || printSlips === 'both') {
        const printKitchen = () => {
          try {
            printInvoice('kitchen', detailed, ctx, kitchenTarget || undefined)
          } catch (error) {
            try { kitchenTarget?.close() } catch { /* ignore */ }
            console.warn('[print] kitchen', error)
          }
        }
        if (printSlips === 'both') {
          // Stagger KOT so it does not fight the customer print dialog / leave a stuck prep tab.
          window.setTimeout(printKitchen, 450)
        } else {
          printKitchen()
        }
      } else {
        kitchenTarget?.close()
      }
      return
    }
    customerTarget?.close()
    kitchenTarget?.close()
    await printWithQz(detailed, settings, { ...ctx, printSlips })
  })()
  return run.catch((error) => {
    console.warn('[print]', error)
    try {
      customerTarget?.close?.()
      kitchenTarget?.close?.()
    } catch {
      // window already closed
    }
    const message = error?.message || 'Could not print'
    ctx.toast?.(`Print failed: ${message}`, 'bad')
  })
}
