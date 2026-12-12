// What Daykey is willing to believe about an update. No network, no files.
const crypto = require('node:crypto')
const { REPO } = require('./update-config.cjs')

class UpdateError extends Error {
  /** @param {'offline'|'notfound'|'signature'|'manifest'|'mismatch'|'disk'|'blocked'} code */
  constructor(code, cause) {
    super(code, cause ? { cause } : undefined)
    this.code = code
  }
}

const MAX_MANIFEST = 64 * 1024
const MAX_SIGNATURE = 1024
const MAX_INSTALLER = 500 * 1024 * 1024
const VERSION = /^(\d+)\.(\d+)\.(\d+)$/

function compareVersions(a, b) {
  const [x, y] = [a, b].map((v) => {
    const m = VERSION.exec(v)
    if (!m) throw new Error(`Not a version: ${v}`)
    return m.slice(1).map(Number)
  })
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1
  return 0
}

function signed(bytes, signature, publicKeys) {
  if (typeof signature !== 'string' || signature.length > MAX_SIGNATURE) return false
  const sig = Buffer.from(signature.trim(), 'base64')
  return publicKeys.some((key) => {
    try {
      return crypto.verify(null, bytes, key, sig)
    } catch {
      return false
    }
  })
}

const text = (v, max) => typeof v === 'string' && v.length <= max

/** The manifest, or null if it is genuine but not newer than what is running. */
function readManifest(bytes, signature, publicKeys, currentVersion) {
  if (bytes.length > MAX_MANIFEST) throw new UpdateError('manifest')
  // Nothing in the file is read until the signature holds.
  if (!signed(bytes, signature, publicKeys)) throw new UpdateError('signature')
  let m
  try {
    m = JSON.parse(bytes.toString('utf8'))
  } catch (e) {
    throw new UpdateError('manifest', e)
  }
  const good =
    m && m.app === 'daykey' &&
    typeof m.version === 'string' && VERSION.test(m.version) &&
    m.file === `Daykey-Setup-${m.version}.exe` &&
    Number.isInteger(m.size) && m.size > 0 && m.size <= MAX_INSTALLER &&
    typeof m.sha256 === 'string' && /^[0-9a-f]{64}$/.test(m.sha256) &&
    text(m.date, 40) &&
    Array.isArray(m.notes) && m.notes.length <= 20 && m.notes.every((n) => text(n, 200))
  if (!good) throw new UpdateError('manifest')
  if (compareVersions(m.version, currentVersion) <= 0) return null
  const { version, date, file, size, sha256, notes } = m
  return { version, date, file, size, sha256, notes }
}

/** HTTPS anywhere, or plain HTTP to this computer (for tests). */
function allowedUrl(url) {
  try {
    const u = new URL(url)
    if (u.username || u.password) return false
    return u.protocol === 'https:' || (u.protocol === 'http:' && u.hostname === '127.0.0.1')
  } catch {
    return false
  }
}

const DEFAULT_BASE = `https://github.com/${REPO}/releases`

function feedUrls(base = DEFAULT_BASE) {
  if (!allowedUrl(base)) throw new Error(`Update address not allowed: ${base}`)
  const root = base.replace(/\/+$/, '')
  return {
    manifest: `${root}/latest/download/latest.json`,
    signature: `${root}/latest/download/latest.json.sig`,
    asset: (version, file) => `${root}/download/v${version}/${file}`,
    // The release the manifest itself came from, whatever its tag is called.
    latestAsset: (file) => `${root}/latest/download/${file}`,
  }
}

module.exports = { UpdateError, compareVersions, readManifest, allowedUrl, feedUrls, DEFAULT_BASE }
