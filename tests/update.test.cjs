const test = require('node:test')
const assert = require('node:assert')
const crypto = require('node:crypto')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')
const { createUpdater } = require('../electron/update.cjs')
const { tempDir } = require('./fixtures/temp.cjs')

const keys = crypto.generateKeyPairSync('ed25519', { publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } })
const INSTALLER = crypto.randomBytes(300000)

/** A feed on this computer. `routes` can be changed per test. */
async function feed({ version = '0.4.0', body = INSTALLER, notes = ['A thing'] } = {}) {
  const manifest = Buffer.from(JSON.stringify({ app: 'daykey', version, date: '2026-12-01', file: `Daykey-Setup-${version}.exe`, size: INSTALLER.length, sha256: crypto.createHash('sha256').update(INSTALLER).digest('hex'), notes }))
  const sig = crypto.sign(null, manifest, keys.privateKey).toString('base64')
  const send = (data) => (res) => { res.writeHead(200); res.end(data) }
  const routes = {
    '/latest/download/latest.json': send(manifest),
    '/latest/download/latest.json.sig': send(sig),
    [`/download/v${version}/Daykey-Setup-${version}.exe`]: send(body),
  }
  const hits = []
  const server = http.createServer((req, res) => {
    hits.push(req.url)
    if (routes[req.url]) return routes[req.url](res)
    res.writeHead(404)
    res.end()
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const close = () => { server.closeAllConnections(); return new Promise((r) => server.close(r)) }
  return { base: `http://127.0.0.1:${server.address().port}`, routes, hits, close, send, asset: `/download/v${version}/Daykey-Setup-${version}.exe` }
}

function make(t, f, options = {}) {
  const root = tempDir('update')
  const dir = path.join(root, 'updates')
  const seen = []
  const u = createUpdater({ currentVersion: '0.3.0', dir, settingsFile: path.join(root, 'updates.json'), base: f.base, publicKeys: [keys.publicKey], fetch, available: true, now: () => Date.now(), onState: (s) => seen.push(s), ...options })
  t.after(f.close)
  return { u, dir, root, seen }
}
const files = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir) : [])

test('finds a version, downloads it and is ready', async (t) => {
  const f = await feed()
  const { u, dir, seen } = make(t, f)
  assert.strictEqual(u.state().status, 'idle')
  await u.check({ manual: true })
  assert.deepStrictEqual([u.state().status, u.state().version, u.state().notes], ['available', '0.4.0', ['A thing']])
  assert.ok(u.state().checkedAt)
  await u.download()
  assert.strictEqual(u.state().status, 'ready')
  assert.deepStrictEqual(files(dir), ['Daykey-Setup-0.4.0.exe'])
  assert.ok(fs.readFileSync(path.join(dir, 'Daykey-Setup-0.4.0.exe')).equals(INSTALLER))
  assert.ok(seen.some((s) => s.status === 'downloading' && s.total === INSTALLER.length))
})

test('an installer already downloaded and intact is ready after a check', async (t) => {
  const f = await feed()
  const { u, dir } = make(t, f)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'Daykey-Setup-0.4.0.exe'), INSTALLER)
  await u.check({ manual: true })
  assert.strictEqual(u.state().status, 'ready')
})

test('nothing newer means current', async (t) => {
  const f = await feed({ version: '0.3.0' })
  const { u } = make(t, f)
  await u.check({ manual: true })
  assert.strictEqual(u.state().status, 'current')
})

for (const [name, body] of [
  ['short', INSTALLER.subarray(0, 1000)],
  ['long', Buffer.concat([INSTALLER, Buffer.alloc(500000)])],
  ['altered', Buffer.from(INSTALLER).fill(7, 0, 10)],
]) {
  test(`a ${name} download is refused and leaves no file`, async (t) => {
    const f = await feed({ body })
    const { u, dir } = make(t, f)
    await u.check({ manual: true })
    await u.download()
    assert.deepStrictEqual([u.state().status, u.state().during, u.state().code, u.state().version], ['error', 'download', 'mismatch', '0.4.0'])
    assert.deepStrictEqual(files(dir), [])
  })
}

test('can try the download again after a failure', async (t) => {
  const f = await feed({ body: INSTALLER.subarray(0, 5) })
  const { u } = make(t, f)
  await u.check({ manual: true })
  await u.download()
  f.routes[f.asset] = f.send(INSTALLER)
  await u.download()
  assert.strictEqual(u.state().status, 'ready')
})

test('a release tagged without the v is still downloaded through latest', async (t) => {
  const f = await feed()
  const { u } = make(t, f)
  f.routes['/latest/download/Daykey-Setup-0.4.0.exe'] = f.routes[f.asset]
  delete f.routes[f.asset]
  await u.check({ manual: true })
  await u.download()
  assert.strictEqual(u.state().status, 'ready')
  assert.ok(f.hits.includes(f.asset) && f.hits.includes('/latest/download/Daykey-Setup-0.4.0.exe'))
})

test('an installer missing from both places is reported as not found', async (t) => {
  const f = await feed()
  const { u } = make(t, f)
  delete f.routes[f.asset]
  await u.check({ manual: true })
  await u.download()
  assert.deepStrictEqual([u.state().status, u.state().during, u.state().code], ['error', 'download', 'notfound'])
})

test('missing release and unreachable server are told apart', async (t) => {
  const f = await feed()
  const { u } = make(t, f)
  delete f.routes['/latest/download/latest.json']
  await u.check({ manual: true })
  assert.deepStrictEqual([u.state().status, u.state().during, u.state().code], ['error', 'check', 'notfound'])
  await f.close()
  await u.check({ manual: true })
  assert.strictEqual(u.state().code, 'offline')
})

test('a bad signature is reported and nothing is offered', async (t) => {
  const f = await feed()
  const { u } = make(t, f)
  f.routes['/latest/download/latest.json.sig'] = f.send(Buffer.alloc(64).toString('base64'))
  await u.check({ manual: true })
  assert.deepStrictEqual([u.state().code, u.state().version], ['signature', undefined])
  await u.download()
  assert.strictEqual(u.state().status, 'error')
})

test('follows redirects, but not to plain HTTP elsewhere', async (t) => {
  const f = await feed()
  const { u } = make(t, f)
  const manifest = f.routes['/latest/download/latest.json']
  f.routes['/moved'] = manifest
  f.routes['/latest/download/latest.json'] = (res) => { res.writeHead(302, { location: '/moved' }); res.end() }
  await u.check({ manual: true })
  assert.strictEqual(u.state().status, 'available')
  f.routes['/latest/download/latest.json'] = (res) => { res.writeHead(302, { location: 'http://example.invalid/latest.json' }); res.end() }
  await u.check({ manual: true })
  assert.deepStrictEqual([u.state().status, u.state().code], ['error', 'offline'])
})

test('cancel goes back to available and removes the partial file; a second download is ignored', async (t) => {
  const f = await feed()
  const { u, dir } = make(t, f)
  await u.check({ manual: true })
  f.routes[f.asset] = (res) => { res.writeHead(200); res.write(INSTALLER.subarray(0, 1000)) } // never ends
  const first = u.download()
  await u.download()
  await new Promise((r) => setTimeout(r, 200))
  assert.strictEqual(f.hits.filter((h) => h === f.asset).length, 1)
  u.cancel()
  await first
  assert.strictEqual(u.state().status, 'available')
  assert.deepStrictEqual(files(dir), [])
})

test('a download that stops sending gives up', async (t) => {
  const f = await feed()
  const { u } = make(t, f, { stallMs: 200 })
  await u.check({ manual: true })
  f.routes[f.asset] = (res) => { res.writeHead(200); res.write(INSTALLER.subarray(0, 1000)) }
  await u.download()
  assert.deepStrictEqual([u.state().status, u.state().code], ['error', 'offline'])
})

test('unavailable stays unavailable and asks for nothing', async (t) => {
  const f = await feed()
  const { u } = make(t, f, { available: false })
  await u.check({ manual: true })
  await u.download()
  assert.strictEqual(u.state().status, 'unavailable')
  assert.deepStrictEqual(f.hits, [])
})

test('clean removes partial and outdated installers only', async (t) => {
  const f = await feed()
  const { u, dir } = make(t, f)
  fs.mkdirSync(dir, { recursive: true })
  for (const name of ['Daykey-Setup-0.2.0.exe', 'Daykey-Setup-0.3.0.exe', 'Daykey-Setup-0.4.0.exe', 'Daykey-Setup-0.5.0.exe.part', 'other.txt']) fs.writeFileSync(path.join(dir, name), 'x')
  u.clean()
  assert.deepStrictEqual(files(dir).sort(), ['Daykey-Setup-0.4.0.exe', 'other.txt'])
})

const HOUR = 3600e3
const saved = (root) => JSON.parse(fs.readFileSync(path.join(root, 'updates.json'), 'utf8'))
const withSettings = async (t, settings) => {
  const f = await feed()
  const root = tempDir('auto')
  if (settings) fs.writeFileSync(path.join(root, 'updates.json'), JSON.stringify(settings))
  const made = make(t, f, { settingsFile: path.join(root, 'updates.json') })
  return { ...made, f, root }
}
const ago = (ms) => new Date(Date.now() - ms).toISOString()

test('checks on its own when never checked, a day old, or dated in the future', async (t) => {
  for (const lastCheck of [null, ago(25 * HOUR), ago(-30 * 24 * HOUR), 'not a date']) {
    const { u, f } = await withSettings(t, { auto: true, lastCheck })
    await u.maybeAutoCheck()
    assert.strictEqual(u.state().status, 'available', String(lastCheck))
    assert.ok(f.hits.length > 0)
  }
})

test('does not check on its own within a day, or when switched off', async (t) => {
  for (const settings of [{ auto: true, lastCheck: ago(2 * HOUR) }, { auto: false, lastCheck: null }]) {
    const { u, f } = await withSettings(t, settings)
    await u.maybeAutoCheck()
    assert.deepStrictEqual([u.state().status, f.hits.length], ['idle', 0])
  }
})

test('an automatic failure says nothing and tries again later', async (t) => {
  const { u, f, root } = await withSettings(t, { auto: true, lastCheck: ago(30 * HOUR) })
  const before = u.state().checkedAt
  await f.close()
  await u.maybeAutoCheck()
  assert.deepStrictEqual([u.state().status, u.state().checkedAt], ['idle', before])
  await u.check({ manual: true })
  assert.deepStrictEqual([u.state().status, u.state().code], ['error', 'offline'])
  assert.strictEqual(saved(root).lastCheck, before)
})

test('announces a version once, and only for automatic checks', async (t) => {
  const { u, root } = await withSettings(t)
  await u.check({ manual: true })
  assert.ok(!u.state().announce)
  await u.check()
  assert.strictEqual(u.state().announce, true)
  assert.strictEqual(saved(root).notified, '0.4.0')
  await u.check()
  assert.ok(!u.state().announce)
})

test('the automatic switch is remembered', async (t) => {
  const { u, root } = await withSettings(t)
  u.setAuto(false)
  assert.deepStrictEqual([u.state().auto, saved(root).auto], [false, false])
})

test('verifyReady hands back the installer only while it is intact', async (t) => {
  const { u, dir } = await withSettings(t)
  const target = path.join(dir, 'Daykey-Setup-0.4.0.exe')
  await assert.rejects(u.verifyReady(), (e) => e.code === 'blocked')
  await u.check({ manual: true })
  await u.download()
  assert.strictEqual(await u.verifyReady(), target)
  fs.appendFileSync(target, 'x')
  await assert.rejects(u.verifyReady(), (e) => e.code === 'mismatch')
  assert.deepStrictEqual([u.state().status, u.state().during, u.state().code], ['error', 'install', 'mismatch'])
  await u.download()
  assert.strictEqual(u.state().status, 'ready')
  fs.rmSync(target)
  await assert.rejects(u.verifyReady(), (e) => e.code === 'blocked')
  assert.deepStrictEqual([u.state().status, u.state().code, u.state().version], ['error', 'blocked', '0.4.0'])
})

test('fail() reports an installer that would not start', async (t) => {
  const { u } = await withSettings(t)
  await u.check({ manual: true })
  await u.download()
  u.fail('blocked')
  assert.deepStrictEqual([u.state().status, u.state().during, u.state().code, u.state().version], ['error', 'install', 'blocked', '0.4.0'])
})
