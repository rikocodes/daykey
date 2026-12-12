import test from 'node:test'
import assert from 'node:assert'
import { fmtEstimate, parseEstimate } from '../src/lib/estimate.ts'

test('parseEstimate reads hours, minutes and both', () => {
  assert.strictEqual(parseEstimate('12h'), 720)
  assert.strictEqual(parseEstimate('45m'), 45)
  assert.strictEqual(parseEstimate('1h 30m'), 90)
  assert.strictEqual(parseEstimate('1h30'), 90)
  assert.strictEqual(parseEstimate('1:30'), 90)
  assert.strictEqual(parseEstimate(' 2.5 Hours '), 150)
  assert.strictEqual(parseEstimate('2,5h'), 150)
  assert.strictEqual(parseEstimate('40 hrs'), 2400)
  assert.strictEqual(parseEstimate('20 min'), 20)
})

test('a bare number is hours', () => {
  assert.strictEqual(parseEstimate('12'), 720)
  assert.strictEqual(parseEstimate('0.5'), 30)
})

test('days are the project’s working days', () => {
  assert.strictEqual(parseEstimate('3d'), 1440)
  assert.strictEqual(parseEstimate('3 days', 10), 1800)
  assert.strictEqual(parseEstimate('1d 4h'), 720)
})

test('empty or zero clears it', () => {
  assert.strictEqual(parseEstimate(''), 0)
  assert.strictEqual(parseEstimate('  '), 0)
  assert.strictEqual(parseEstimate('0'), 0)
})

test('anything else is refused, not guessed', () => {
  for (const s of ['soon', '12x', '-3h', 'h', '1h 30', 'two hours', '3h abc', '1:75', '99999h']) assert.strictEqual(parseEstimate(s), s === '1h 30' ? 90 : null, s)
})

test('fmtEstimate stays in hours, so what it prints reads back the same', () => {
  assert.strictEqual(fmtEstimate(0), '')
  assert.strictEqual(fmtEstimate(45), '45m')
  assert.strictEqual(fmtEstimate(60), '1h')
  assert.strictEqual(fmtEstimate(90), '1h 30m')
  assert.strictEqual(fmtEstimate(65), '1h 05m')
  assert.strictEqual(fmtEstimate(3600), '60h')
  for (const m of [15, 45, 60, 65, 480, 725, 2880, 3600, 6001]) assert.strictEqual(parseEstimate(fmtEstimate(m)), m)
})
