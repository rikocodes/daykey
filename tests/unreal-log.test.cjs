const test = require('node:test')
const assert = require('node:assert')
const { parseLine, initial, step, tick, close, running, MIN_MS } = require('../electron/unreal-log.cjs')

const S = 1000
const T = Date.UTC(2026, 10, 28, 14, 0, 0)
const P = 'MyGame'

/** Feed countdown values at offsets (seconds), then tick at `tickAt` seconds. Returns everything that ended. */
function run(points, tickAt) {
  let state = initial()
  const ended = []
  for (const [sec, left] of points) {
    const r = step(state, { left, at: T + sec * S }, P)
    state = r.state
    ended.push(...r.ended)
  }
  if (tickAt != null) {
    const r = tick(state, T + tickAt * S)
    state = r.state
    ended.push(...r.ended)
  }
  return { state, ended }
}

test('parseLine reads the 5.6 line with its UTC timestamp', () => {
  assert.deepStrictEqual(parseLine('[2026.10.21-19.45.18:278][316]LogShaderCompilers: Display: Shaders left to compile 0'), {
    type: 'left', left: 0, at: Date.UTC(2026, 9, 21, 19, 45, 18, 278),
  })
})

test('parseLine reads the worker form', () => {
  const ev = parseLine('[2026.10.21-19.30.00:000][  1]LogShaderCompilers: Display: Worker (3/16): shaders left to compile 1240')
  assert.strictEqual(ev.left, 1240)
})

test('parseLine accepts a line with no timestamp', () => {
  assert.deepStrictEqual(parseLine('LogShaderCompilers: Display: Shaders left to compile 12'), { type: 'left', left: 12, at: null })
})

test('parseLine ignores the stats block and other categories', () => {
  assert.strictEqual(parseLine('[2026.10.21-19.29.35:514][125]LogShaderCompilers: Display: Shaders Compiled: 6'), null)
  assert.strictEqual(parseLine('[2026.10.21-19.26.36:033][  1]LogNiagara: Compiling System NiagaraSystem /Game/VFX/NS_Fire.NS_Fire took 2.09 sec'), null)
  assert.strictEqual(parseLine('LogTemp: shaders left to compile 5'), null)
})

test('a countdown that ends at 0 becomes one done wait', () => {
  const { ended } = run([[0, 1240], [20, 900], [45, 300], [70, 0]], 81)
  assert.strictEqual(ended.length, 1)
  const w = ended[0]
  assert.strictEqual(w.total, 1240)
  assert.strictEqual(w.start, new Date(T).toISOString())
  assert.strictEqual(w.end, new Date(T + 70 * S).toISOString())
  assert.strictEqual(w.state, 'done')
  assert.strictEqual(w.project, P)
  assert.strictEqual(w.kind, 'shaders')
})

test('a wait that hit 0 is held for 10 s before it is released', () => {
  const { ended } = run([[0, 1240], [70, 0]], 75)
  assert.deepStrictEqual(ended, [])
})

test('a short startup compile is not reported', () => {
  const { ended } = run([[0, 12], [3, 0]], 20)
  assert.deepStrictEqual(ended, [])
  assert.ok(MIN_MS === 30000)
})

test('a new batch within 10 s of 0 continues the same wait', () => {
  const { ended } = run([[0, 400], [40, 0], [45, 500], [80, 0]], 91)
  assert.strictEqual(ended.length, 1)
  assert.strictEqual(ended[0].end, new Date(T + 80 * S).toISOString())
  assert.strictEqual(ended[0].total, 500)
})

test('a new batch after the 10 s window starts a separate wait', () => {
  const { ended, state } = run([[0, 400], [40, 0], [60, 500]])
  assert.strictEqual(ended.length, 1)
  assert.strictEqual(ended[0].end, new Date(T + 40 * S).toISOString())
  assert.strictEqual(running(state).total, 500)
})

test('silence for 60 s ends the wait at the last line', () => {
  const { ended } = run([[0, 800], [40, 400]], 101)
  assert.strictEqual(ended.length, 1)
  assert.strictEqual(ended[0].end, new Date(T + 40 * S).toISOString())
  assert.strictEqual(ended[0].state, 'done')
})

test('running shows the open wait with progress', () => {
  const { state } = run([[0, 1240], [20, 900]])
  const w = running(state)
  assert.strictEqual(w.state, 'running')
  assert.strictEqual(w.end, null)
  assert.strictEqual(w.total, 1240)
  assert.strictEqual(w.left, 900)
  assert.strictEqual(running(initial()), null)
})

test("close('stopped') ends a long wait as stopped at the last line", () => {
  const { state } = run([[0, 800], [40, 400]])
  const r = close(state, 'stopped')
  assert.strictEqual(r.ended.length, 1)
  assert.strictEqual(r.ended[0].state, 'stopped')
  assert.strictEqual(r.ended[0].end, new Date(T + 40 * S).toISOString())
  assert.strictEqual(running(r.state), null)
})

test("close('off') reports nothing", () => {
  const { state } = run([[0, 800], [40, 400]])
  const r = close(state, 'off')
  assert.deepStrictEqual(r.ended, [])
  assert.strictEqual(running(r.state), null)
})
