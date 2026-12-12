// Release keys and the signed manifest. Used by release-key.mjs and release.mjs.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

export const KEY_FILES = ['release-key.pem', 'backup-key.pem']
const MIN_PASSPHRASE = 12

/** Make the everyday and backup key pairs. Returns the two public keys. */
export function createKeys(dir, passphrase) {
  if (passphrase.length < MIN_PASSPHRASE) throw new Error(`Use a passphrase of at least ${MIN_PASSPHRASE} characters.`)
  const files = KEY_FILES.map((f) => path.join(dir, f))
  const existing = files.find((f) => fs.existsSync(f))
  if (existing) throw new Error(`${existing} already exists. Keys are never overwritten.`)
  fs.mkdirSync(dir, { recursive: true })
  return files.map((file) => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase },
    })
    fs.writeFileSync(file, privateKey, { flag: 'wx', mode: 0o600 })
    return publicKey
  })
}

export function writePublicKeys(configFile, keys) {
  const source = fs.readFileSync(configFile, 'utf8')
  const list = `PUBLIC_KEYS: [\n${keys.map((k) => `    ${JSON.stringify(k)},\n`).join('')}  ],`
  const next = source.replace(/PUBLIC_KEYS: \[[\s\S]*?\],/, () => list)
  if (next === source && !source.includes(list)) throw new Error(`No PUBLIC_KEYS list in ${configFile}`)
  fs.writeFileSync(configFile, next, 'utf8')
}

export function buildManifest({ version, installer, notesFile, date }) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Not a version: ${version}`)
  const file = `Daykey-Setup-${version}.exe`
  if (path.basename(installer) !== file) throw new Error(`The installer should be named ${file}`)
  const notes = fs.readFileSync(notesFile, 'utf8').split(/\r?\n/).filter((l) => l.startsWith('- ')).map((l) => l.slice(2).trim())
  if (!notes.length) throw new Error(`${notesFile} has no lines starting with "- "`)
  if (notes.length > 20 || notes.some((n) => n.length > 200)) throw new Error('Keep release notes to 20 lines of 200 characters.')
  const bytes = fs.readFileSync(installer)
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex')
  return Buffer.from(JSON.stringify({ app: 'daykey', version, date, file, size: bytes.length, sha256, notes }, null, 2) + '\n')
}

export function signManifest(bytes, privatePem, passphrase) {
  const key = crypto.createPrivateKey({ key: privatePem, passphrase })
  return crypto.sign(null, bytes, key).toString('base64')
}
