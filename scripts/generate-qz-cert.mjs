import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import selfsigned from 'selfsigned'

const pems = await selfsigned.generate(
  [
    { name: 'commonName', value: 'Safinity POS' },
    { name: 'organizationName', value: 'Safinity' },
  ],
  {
    keySize: 2048,
    algorithm: 'sha256',
    days: 3650,
    keyType: 'rsa',
  },
)

const key = crypto.createPrivateKey(pems.private)
const pkcs8 = key.export({ type: 'pkcs8', format: 'pem' })
const dir = path.resolve('src/printing')
fs.writeFileSync(path.join(dir, 'qz-certificate.pem'), pems.cert.trim() + '\n')
fs.writeFileSync(path.join(dir, 'qz-private.pem'), String(pkcs8).trim() + '\n')

const appData = process.env.APPDATA
if (appData) {
  const qzDir = path.join(appData, 'qz')
  fs.mkdirSync(qzDir, { recursive: true })
  fs.writeFileSync(path.join(qzDir, 'override.crt'), pems.cert.trim() + '\n')
}

console.log('wrote certificate')
