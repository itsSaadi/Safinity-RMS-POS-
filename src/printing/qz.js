import certificate from './qz-certificate.pem?raw'
import privateKeyPem from './qz-private.pem?raw'

const CONNECT_MS = 6000
const LIST_MS = 20000
const PRINT_MS = 7000

function withTimeout(promise, ms, message) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms)
    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}

let libPromise = null

async function loadQz() {
  if (!libPromise) {
    libPromise = import('qz-tray').then((mod) => mod.default || mod).catch((error) => {
      libPromise = null
      throw error
    })
  }
  return libPromise
}

function pemToBytes(pem) {
  const b64 = String(pem).replace(/-----BEGIN [^-]+-----/, '').replace(/-----END [^-]+-----/, '').replace(/\s+/g, '')
  const binary = atob(b64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

let signingKey = null

async function signRequest(toSign) {
  if (!signingKey) {
    signingKey = crypto.subtle.importKey(
      'pkcs8',
      pemToBytes(privateKeyPem),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-512' },
      false,
      ['sign'],
    )
  }
  const key = await signingKey
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(String(toSign)))
  const bytes = new Uint8Array(signature)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function trustQz(qz) {
  qz.security.setCertificatePromise((resolve) => resolve(certificate))
  if (typeof qz.security.setSignatureAlgorithm === 'function') {
    qz.security.setSignatureAlgorithm('SHA512')
  }
  qz.security.setSignaturePromise((toSign) => (resolve, reject) => {
    signRequest(toSign).then(resolve, reject)
  })
}

export async function connectQz() {
  const qz = await loadQz()
  trustQz(qz)
  if (qz.websocket.isActive()) return qz
  try {
    await withTimeout(qz.websocket.connect(), CONNECT_MS, 'Start QZ Tray')
  } catch (error) {
    const message = String(error?.message || error || '')
    if (/start qz tray/i.test(message)) throw new Error('Start QZ Tray')
    throw new Error(message || 'Start QZ Tray')
  }
  return qz
}

export function macFromNetwork(info) {
  const rows = Array.isArray(info) ? info : [info]
  const hit = rows.find((row) => row?.primary && (row.mac || row.macAddress))
    || rows.find((row) => row?.mac || row?.macAddress)
  return String(hit?.mac || hit?.macAddress || '').trim()
}

const PDF_PRINTER = 'Microsoft Print to PDF'

function withPdfPrinter(names) {
  const list = [...names]
  if (!list.some((name) => name.toLowerCase() === PDF_PRINTER.toLowerCase())) list.unshift(PDF_PRINTER)
  return list
}

export async function listSystemPrinters() {
  try {
    const qz = await connectQz()
    const found = await withTimeout(qz.printers.find(), LIST_MS, 'Allow this site in the QZ Tray popup, then refresh printers')
    const names = (Array.isArray(found) ? found : [found])
      .map((name) => String(name || '').trim())
      .filter(Boolean)
    return { names: withPdfPrinter([...new Set(names)]), fromDevice: true }
  } catch (error) {
    return {
      names: [PDF_PRINTER],
      fromDevice: false,
      message: error?.message || 'Allow this site in the QZ Tray popup, then refresh printers',
    }
  }
}

export async function readTerminalMac(qz) {
  try {
    const info = await withTimeout(qz.networking.devices(), CONNECT_MS, 'Could not read this terminal')
    const mac = macFromNetwork(info)
    if (mac) return mac
  } catch {
    // fall through to the primary-device call
  }
  const info = await withTimeout(qz.networking.device(), CONNECT_MS, 'Could not read this terminal')
  return macFromNetwork(info)
}

export function printHtml(qz, printerName, html) {
  const name = String(printerName || '').trim()
  if (!name) return Promise.reject(new Error('Printer name is missing'))
  const config = qz.configs.create(name, { jobName: 'Safinity POS' })
  return withTimeout(qz.print(config, [{
    type: 'pixel',
    format: 'html',
    flavor: 'plain',
    data: html,
  }]), PRINT_MS, `${name} timed out`)
}
