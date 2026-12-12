import test from 'node:test'
import assert from 'node:assert'
import { addWait, waitMsInRange } from '../src/lib/waits.ts'
import type { Wait } from '../src/types.ts'

const MIN = 60000
const DAY = 86400000
const at = (iso: string) => Date.parse(iso)
const wait = (start: string, end: string, over: Partial<Wait> = {}): Wait => ({
  id: start, app: 'unreal', kind: 'shaders', project: 'MyGame', start, end, total: 100, left: 0, state: 'done', ...over,
})

test('waitMsInRange clips a wait that crosses the start of the range', () => {
  const r = waitMsInRange([wait('2026-11-27T23:50:00Z', '2026-11-28T00:20:00Z')], at('2026-11-28T00:00:00Z'), at('2026-11-29T00:00:00Z'))
  assert.deepStrictEqual(r, { ms: 20 * MIN, count: 1 })
})

test('waitMsInRange clips at the end of the range too', () => {
  const r = waitMsInRange([wait('2026-11-28T23:50:00Z', '2026-11-29T00:20:00Z')], at('2026-11-28T00:00:00Z'), at('2026-11-29T00:00:00Z'))
  assert.deepStrictEqual(r, { ms: 10 * MIN, count: 1 })
})

test('waitMsInRange ignores waits outside the range and counts stopped ones', () => {
  const list = [
    wait('2026-11-20T10:00:00Z', '2026-11-20T10:05:00Z'),
    wait('2026-11-28T10:00:00Z', '2026-11-28T10:02:00Z', { state: 'stopped' }),
  ]
  assert.deepStrictEqual(waitMsInRange(list, at('2026-11-28T00:00:00Z'), at('2026-11-29T00:00:00Z')), { ms: 2 * MIN, count: 1 })
})

test('addWait appends and drops waits that ended more than 30 days ago', () => {
  const now = at('2026-11-28T12:00:00Z')
  const old = wait('2026-10-28T11:00:00Z', '2026-10-28T11:30:00Z')
  const recent = wait('2026-11-27T11:00:00Z', '2026-11-27T11:30:00Z')
  const fresh = wait('2026-11-28T11:00:00Z', '2026-11-28T11:30:00Z')
  const out = addWait([old, recent], fresh, now)
  assert.deepStrictEqual(out.map((w) => w.id), [recent.id, fresh.id])
  assert.ok(now - at(old.end) > 30 * DAY)
})

test('addWait ignores a wait it already has', () => {
  const w = wait('2026-11-28T11:00:00Z', '2026-11-28T11:30:00Z')
  assert.strictEqual(addWait([w], w, at('2026-11-28T12:00:00Z')).length, 1)
})
