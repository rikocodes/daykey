const test = require('node:test')
const assert = require('node:assert')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { readManifest } = require('../electron/update-verify.cjs')
const { tempDir } = require('./fixtures/temp.cjs')

const tool = import('../scripts/sign.mjs')
const PASS = 'a long test passphrase'
const scratch = () => tempDir('release')

function inputs(notes = '# 0.4.0\n\n- First thing\n- Second thing\n') {
  const dir = scratch()
  const installer = path.join(dir, 'Daykey-Setup-0.4.0.exe')
  fs.writeFileSync(installer, crypto.randomBytes(5000))
  const notesFile = path.join(dir, '0.4.0.md')
  fs.writeFileSync(notesFile, notes)
  return { version: '0.4.0', installer, notesFile, date: '2026-12-01' }
}

test('what the release tool signs, the app accepts, with either key', async () => {
  const { createKeys, buildManifest, signManifest } = await tool
  const dir = scratch()
  const publicKeys = createKeys(dir, PASS)
  assert.strictEqual(publicKeys.length, 2)
  const input = inputs()
  const bytes = buildManifest(input)
  for (const name of ['release-key.pem', 'backup-key.pem']) {
    const pem = fs.readFileSync(path.join(dir, name), 'utf8')
    assert.match(pem, /ENCRYPTED PRIVATE KEY/)
    const manifest = readManifest(bytes, signManifest(bytes, pem, PASS), publicKeys, '0.3.0')
    assert.deepStrictEqual(manifest.notes, ['First thing', 'Second thing'])
    assert.strictEqual(manifest.size, 5000)
    assert.strictEqual(manifest.sha256, crypto.createHash('sha256').update(fs.readFileSync(input.installer)).digest('hex'))
  }
})

test('keys are never overwritten and need a real passphrase', async () => {
  const { createKeys, signManifest } = await tool
  const dir = scratch()
  assert.throws(() => createKeys(dir, 'short'))
  assert.deepStrictEqual(fs.readdirSync(dir), [])
  createKeys(dir, PASS)
  const before = fs.readFileSync(path.join(dir, 'release-key.pem'), 'utf8')
  assert.throws(() => createKeys(dir, PASS))
  assert.strictEqual(fs.readFileSync(path.join(dir, 'release-key.pem'), 'utf8'), before)
  assert.throws(() => signManifest(Buffer.from('x'), before, 'the wrong passphrase'))
})

test('release notes must fit what the app accepts', async () => {
  const { buildManifest } = await tool
  for (const notes of ['', 'no list here', Array(21).fill('- x').join('\n'), '- ' + 'x'.repeat(201)]) {
    assert.throws(() => buildManifest(inputs(notes)), notes.slice(0, 20))
  }
  assert.throws(() => buildManifest({ ...inputs(), version: '0.4' }))
  assert.throws(() => buildManifest({ ...inputs(), version: '0.5.0' }), 'installer named for another version')
})

test('public keys are written into the config without touching the repository name', async () => {
  const { createKeys, writePublicKeys } = await tool
  const file = path.join(scratch(), 'update-config.cjs')
  fs.copyFileSync(path.join(__dirname, '..', 'electron', 'update-config.cjs'), file)
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/REPO: '[^']*'/, "REPO: 'me/releases'"))
  const first = createKeys(scratch(), PASS)
  writePublicKeys(file, first)
  const second = createKeys(scratch(), PASS)
  writePublicKeys(file, second)
  const config = require(file)
  assert.strictEqual(config.REPO, 'me/releases')
  assert.deepStrictEqual(config.PUBLIC_KEYS, second)
})
