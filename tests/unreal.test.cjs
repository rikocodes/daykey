const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { projectFromCommandLine, logPathFor, Tailer, createWatcher } = require('../electron/unreal.cjs')
const { tempDir } = require('./fixtures/temp.cjs')

const pad = (n, w = 2) => String(n).padStart(w, '0')
/** A line as Unreal writes it, stamped in UTC. */
const line = (ms, text) => {
  const d = new Date(ms)
  return `[${d.getUTCFullYear()}.${pad(d.getUTCMonth() + 1)}.${pad(d.getUTCDate())}-${pad(d.getUTCHours())}.${pad(d.getUTCMinutes())}.${pad(d.getUTCSeconds())}:${pad(d.getUTCMilliseconds(), 3)}][  1]${text}`
}
const left = (ms, n) => line(ms, `LogShaderCompilers: Display: Shaders left to compile ${n}`)

function scratchProject() {
  const dir = tempDir('ue')
  const root = path.join(dir, 'My Game')
  fs.mkdirSync(path.join(root, 'Saved', 'Logs'), { recursive: true })
  const uproject = path.join(root, 'MyGame.uproject')
  fs.writeFileSync(uproject, '{}')
  const log = path.join(root, 'Saved', 'Logs', 'MyGame.log')
  fs.writeFileSync(log, line(Date.now(), 'LogInit: Display: Running engine for game: MyGame') + '\r\n')
  return { uproject, log }
}

test('projectFromCommandLine takes a quoted path with spaces', () => {
  const cmd = '"C:\\Program Files\\Epic Games\\UE_5.6\\Engine\\Binaries\\Win64\\UnrealEditor.exe" "C:\\Projects\\My Game\\MyGame.uproject" -skipcompile'
  assert.strictEqual(projectFromCommandLine(cmd), 'C:\\Projects\\My Game\\MyGame.uproject')
})

test('projectFromCommandLine takes an unquoted path and ignores case', () => {
  assert.strictEqual(projectFromCommandLine('UnrealEditor.exe D:\\Work\\Fire.UPROJECT -log'), 'D:\\Work\\Fire.UPROJECT')
})

test('projectFromCommandLine returns null without a project or for a relative path', () => {
  assert.strictEqual(projectFromCommandLine('"C:\\UE\\UnrealEditor.exe"'), null)
  assert.strictEqual(projectFromCommandLine('UnrealEditor.exe ..\\MyGame.uproject'), null)
  assert.strictEqual(projectFromCommandLine(''), null)
})

test('logPathFor points at Saved/Logs/<name>.log', () => {
  assert.strictEqual(logPathFor('C:\\Projects\\My Game\\MyGame.uproject'), path.win32.join('C:\\Projects\\My Game', 'Saved', 'Logs', 'MyGame.log'))
})

test('Tailer starts at the end, returns new lines, buffers partial ones and restarts after rotation', () => {
  const { log } = scratchProject()
  const t = new Tailer(log)
  assert.deepStrictEqual(t.poll(), [])
  fs.appendFileSync(log, 'one\r\ntwo\n')
  assert.deepStrictEqual(t.poll(), ['one', 'two'])
  fs.appendFileSync(log, 'thr')
  assert.deepStrictEqual(t.poll(), [])
  fs.appendFileSync(log, 'ee\n')
  assert.deepStrictEqual(t.poll(), ['three'])
  fs.writeFileSync(log, 'fresh\n')
  assert.deepStrictEqual(t.poll(), ['fresh'])
})

test('Tailer copes with a missing file', () => {
  const t = new Tailer(path.join(os.tmpdir(), 'daykey-nope', 'x.log'))
  assert.deepStrictEqual(t.poll(), [])
  assert.strictEqual(t.exists(), false)
})

/** A watcher driven by hand: the process list and the clock are ours. */
function harness(uproject) {
  const calls = { status: [], running: [], ended: [] }
  const env = { procs: uproject ? [`"C:\\UE\\UnrealEditor.exe" "${uproject}"`] : [], now: Date.now() }
  const w = createWatcher({
    listCommandLines: async () => env.procs,
    fallbackProject: null,
    onStatus: (s) => calls.status.push(s),
    onRunning: (r) => calls.running.push(r),
    onEnded: (e) => calls.ended.push(e),
    now: () => env.now,
  })
  return { w, calls, env }
}

test('watcher turns a 45 s countdown in the log into one ended wait', async () => {
  const { uproject, log } = scratchProject()
  const { w, calls, env } = harness(uproject)
  await w._scan()
  assert.strictEqual(calls.status.at(-1).project, 'MyGame')
  const t0 = env.now
  fs.appendFileSync(log, [left(t0, 1240), left(t0 + 20000, 600)].join('\r\n') + '\r\n')
  w._poll()
  assert.strictEqual(calls.running.at(-1).left, 600)
  fs.appendFileSync(log, left(t0 + 45000, 0) + '\r\n')
  env.now = t0 + 46000
  w._poll()
  env.now = t0 + 60000
  w._poll()
  assert.strictEqual(calls.ended.length, 1)
  assert.strictEqual(calls.ended[0].state, 'done')
  assert.strictEqual(calls.ended[0].project, 'MyGame')
  assert.strictEqual(calls.running.at(-1), null)
  assert.strictEqual(calls.status.at(-1).lastSeen.left, 0)
})

test('watcher ends the wait as stopped when the editor closes mid-compile', async () => {
  const { uproject, log } = scratchProject()
  const { w, calls, env } = harness(uproject)
  await w._scan()
  const t0 = env.now
  fs.appendFileSync(log, [left(t0, 900), left(t0 + 40000, 300)].join('\n') + '\n')
  env.now = t0 + 41000
  w._poll()
  env.procs = []
  await w._scan()
  assert.strictEqual(calls.ended.length, 1)
  assert.strictEqual(calls.ended[0].state, 'stopped')
  assert.strictEqual(calls.status.at(-1).project, null)
})

test('stopping the watcher mid-compile reports nothing and clears the running wait', async () => {
  const { uproject, log } = scratchProject()
  const { w, calls, env } = harness(uproject)
  await w._scan()
  fs.appendFileSync(log, left(env.now, 900) + '\n')
  w._poll()
  assert.ok(calls.running.at(-1))
  w.stop()
  assert.strictEqual(calls.ended.length, 0)
  assert.strictEqual(calls.running.at(-1), null)
})

test('watcher reports a missing log', async () => {
  const { uproject, log } = scratchProject()
  fs.rmSync(log)
  const { w, calls } = harness(uproject)
  await w._scan()
  assert.strictEqual(calls.status.at(-1).project, 'MyGame')
  assert.strictEqual(calls.status.at(-1).error, 'nolog')
})

test('watcher uses the picked project when the command line names none', async () => {
  const { uproject } = scratchProject()
  const { w, calls, env } = harness(null)
  env.procs = ['"C:\\UE\\UnrealEditor.exe"']
  w.setFallback(uproject)
  await w._scan()
  assert.strictEqual(calls.status.at(-1).project, 'MyGame')
})

test('watcher waits quietly when no editor is open', async () => {
  const { w, calls } = harness(null)
  await w._scan()
  assert.deepStrictEqual(calls.status.at(-1), { project: null })
})

test('watcher says when an editor is open but names no project', async () => {
  const { w, calls, env } = harness(null)
  env.procs = ['"C:\\UE\\UnrealEditor.exe"']
  await w._scan()
  assert.deepStrictEqual(calls.status.at(-1), { project: null, error: 'noproject' })
})

test('resend repeats the current state for a page that just loaded', async () => {
  const { uproject } = scratchProject()
  const { w, calls } = harness(uproject)
  await w._scan()
  const n = calls.status.length
  w.resend()
  assert.strictEqual(calls.status.length, n + 1)
  assert.strictEqual(calls.status.at(-1).project, 'MyGame')
})

/* ---------- Fixes from the final review ---------- */

test('projectFromCommandLine accepts forward slashes', () => {
  assert.strictEqual(projectFromCommandLine('"C:/UE/UnrealEditor.exe" "D:/Unreal Projects/Foo/Foo.uproject"'), 'D:/Unreal Projects/Foo/Foo.uproject')
})

test('a failed process query keeps the running wait instead of calling it stopped', async () => {
  const { uproject, log } = scratchProject()
  const { w, calls, env } = harness(uproject)
  await w._scan()
  const t0 = env.now
  fs.appendFileSync(log, left(t0, 900) + '\n')
  w._poll()
  env.procs = null
  await w._scan()
  assert.strictEqual(calls.ended.length, 0)
  assert.strictEqual(calls.status.at(-1).project, 'MyGame')
  assert.ok(calls.running.at(-1))
})

test('the picked project is used when the found project has no log', async () => {
  const found = scratchProject()
  fs.rmSync(found.log)
  const picked = scratchProject()
  const { w, calls } = harness(found.uproject)
  w.setFallback(picked.uproject)
  await w._scan()
  assert.strictEqual(calls.status.at(-1).project, 'MyGame')
  assert.strictEqual(calls.status.at(-1).error, undefined)
})

test('when the editor comes back, its new log is read from the start', async () => {
  const { uproject, log } = scratchProject()
  const { w, calls, env } = harness(uproject)
  await w._scan()
  env.procs = []
  await w._scan()
  // Unreal relaunches: a fresh log with the countdown already under way before the next scan.
  const t0 = env.now
  fs.writeFileSync(log, [line(t0, 'LogInit: Display: Running engine for game: MyGame'), left(t0 + 1000, 1500)].join('\r\n') + '\r\n')
  env.procs = [`"C:\\UE\\UnrealEditor.exe" "${uproject}"`]
  await w._scan()
  env.now = t0 + 2000
  w._poll()
  assert.strictEqual(calls.running.at(-1)?.left, 1500)
})

test('Tailer reads a log that appears after watching began from its start', () => {
  const dir = tempDir('ue')
  const file = path.join(dir, 'late.log')
  const t = new Tailer(file)
  assert.deepStrictEqual(t.poll(), [])
  fs.writeFileSync(file, 'first\n')
  assert.deepStrictEqual(t.poll(), ['first'])
})

for (const [name, shift] of [['an hour ahead (Local stamps east of UTC)', 3600000], ['five hours behind (Local stamps west of UTC)', -5 * 3600000]]) {
  test(`a log whose stamps run ${name} still ends the wait on time`, async () => {
    const { uproject, log } = scratchProject()
    const { w, calls, env } = harness(uproject)
    await w._scan()
    const t0 = env.now
    fs.appendFileSync(log, [left(t0 + shift, 1240), left(t0 + shift + 20000, 600)].join('\n') + '\n')
    w._poll()
    const r = calls.running.at(-1)
    assert.ok(Math.abs(Date.parse(r.start) - t0) < 60000, 'start is on the local clock')
    fs.appendFileSync(log, left(t0 + shift + 45000, 0) + '\n')
    env.now = t0 + 46000
    w._poll()
    env.now = t0 + 60000
    w._poll()
    assert.strictEqual(calls.ended.length, 1)
    const e = calls.ended[0]
    assert.strictEqual(Date.parse(e.end) - Date.parse(e.start), 45000)
  })
}

test('the real process query reads non-ASCII project paths', { skip: process.platform !== 'win32' }, async () => {
  const { listCommandLines } = require('../electron/unreal.cjs')
  const dir = tempDir('fake-ue')
  const exe = path.join(dir, 'UnrealEditor.exe')
  fs.copyFileSync(process.execPath, exe)
  const project = 'C:\\Projets\\Hélène Démo\\Démo.uproject'
  const child = require('node:child_process').spawn(exe, ['-e', 'setTimeout(()=>{},15000)', project], { stdio: 'ignore' })
  try {
    await new Promise((r) => setTimeout(r, 800))
    const lines = await listCommandLines()
    assert.ok(lines.some((l) => projectFromCommandLine(l) === project), JSON.stringify(lines))
  } finally {
    child.kill()
  }
})
