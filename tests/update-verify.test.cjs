const test = require('node:test')
const assert = require('node:assert')
const crypto = require('node:crypto')
const { compareVersions, readManifest, feedUrls, UpdateError } = require('../electron/update-verify.cjs')

const pair = () => crypto.generateKeyPairSync('ed25519', { publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } })
const everyday = pair()
const backup = pair()
const stranger = pair()
const KEYS = [everyday.publicKey, backup.publicKey]

const base = { app: 'daykey', version: '0.4.0', date: '2026-12-01', file: 'Daykey-Setup-0.4.0.exe', size: 1000, sha256: 'a'.repeat(64), notes: ['One thing'] }
const bytesOf = (patch = {}) => Buffer.from(typeof patch === 'string' ? patch : JSON.stringify({ ...base, ...patch }))
const sign = (bytes, key = everyday) => crypto.sign(null, bytes, key.privateKey).toString('base64')
const read = (patch, current = '0.3.0') => {
  const bytes = bytesOf(patch)
  return readManifest(bytes, sign(bytes), KEYS, current)
}
const code = (c) => (e) => e instanceof UpdateError && e.code === c

test('accepts a signature from either built-in key', () => {
  const bytes = bytesOf()
  const expected = { version: '0.4.0', date: '2026-12-01', file: 'Daykey-Setup-0.4.0.exe', size: 1000, sha256: 'a'.repeat(64), notes: ['One thing'] }
  assert.deepStrictEqual(readManifest(bytes, sign(bytes), KEYS, '0.3.0'), expected)
  assert.deepStrictEqual(readManifest(bytes, sign(bytes, backup) + '\n', KEYS, '0.3.0'), expected)
})

test('rejects a third key, one altered byte and a junk signature', () => {
  const bytes = bytesOf()
  assert.throws(() => readManifest(bytes, sign(bytes, stranger), KEYS, '0.3.0'), code('signature'))
  const altered = Buffer.from(bytes)
  altered[altered.indexOf('One')] ^= 1
  assert.throws(() => readManifest(altered, sign(bytes), KEYS, '0.3.0'), code('signature'))
  for (const junk of ['', 'not base64 !!', 'A'.repeat(2000)]) assert.throws(() => readManifest(bytes, junk, KEYS, '0.3.0'), code('signature'))
  assert.throws(() => readManifest(bytes, sign(bytes), [], '0.3.0'), code('signature'))
})

test('checks the signature before reading the JSON', () => {
  const bytes = bytesOf('{ not json')
  assert.throws(() => readManifest(bytes, sign(bytes, stranger), KEYS, '0.3.0'), code('signature'))
  assert.throws(() => readManifest(bytes, sign(bytes), KEYS, '0.3.0'), code('manifest'))
})

test('rejects a manifest with the wrong shape', () => {
  const bad = [
    { app: 'other' },
    { file: '..\\x.exe' },
    { file: 'Daykey-Setup-0.5.0.exe' },
    { version: '0.4' },
    { version: '0.4.0-beta' },
    { size: 0 },
    { size: 501 * 1024 * 1024 },
    { size: 10.5 },
    { sha256: 'A'.repeat(64) },
    { sha256: 'a'.repeat(63) },
    { date: 5 },
    { notes: 'text' },
    { notes: Array(21).fill('x') },
    { notes: ['x'.repeat(201)] },
    { notes: [1] },
  ]
  for (const patch of bad) assert.throws(() => read(patch), code('manifest'), JSON.stringify(patch).slice(0, 80))
  assert.throws(() => read('null'), code('manifest'))
  assert.throws(() => read({ notes: [], extra: 'x'.repeat(70000) }), code('manifest'))
})

test('same and older versions are not an update', () => {
  assert.strictEqual(read({}, '0.4.0'), null)
  assert.strictEqual(read({}, '0.5.0'), null)
})

test('compares versions as numbers', () => {
  assert.strictEqual(compareVersions('0.10.0', '0.9.0'), 1)
  assert.strictEqual(compareVersions('1.0.0', '1.0.0'), 0)
  assert.strictEqual(compareVersions('1.2.3', '2.0.0'), -1)
  assert.throws(() => compareVersions('1.0', '1.0.0'))
})

test('builds every address itself', () => {
  const urls = feedUrls('https://github.com/me/daykey-releases/releases')
  assert.strictEqual(urls.manifest, 'https://github.com/me/daykey-releases/releases/latest/download/latest.json')
  assert.strictEqual(urls.signature, 'https://github.com/me/daykey-releases/releases/latest/download/latest.json.sig')
  assert.strictEqual(urls.asset('0.4.0', 'Daykey-Setup-0.4.0.exe'), 'https://github.com/me/daykey-releases/releases/download/v0.4.0/Daykey-Setup-0.4.0.exe')
})

test('only HTTPS, or HTTP on this computer', () => {
  assert.throws(() => feedUrls('http://example.com'))
  assert.throws(() => feedUrls('http://127.0.0.1.example.com'))
  assert.throws(() => feedUrls('http://127.0.0.1@example.com'))
  assert.throws(() => feedUrls('file:///c:/x'))
  assert.strictEqual(feedUrls('http://127.0.0.1:1/').manifest, 'http://127.0.0.1:1/latest/download/latest.json')
})
