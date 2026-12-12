import test from 'node:test'
import assert from 'node:assert'
import { HOUR_PX, blockEnd, blockMinutes, dropStart, endToBlock, hhmm, resizeBlock, nearDays } from '../src/lib/calDrag.ts'

const y = (h: number, m = 0) => ((h * 60 + m - 7 * 60) / 60) * HOUR_PX
const px = (min: number) => (min / 60) * HOUR_PX

test('dropStart snaps the top of the box, not the cursor', () => {
  assert.strictEqual(dropStart(y(10), 0), 600)
  assert.strictEqual(dropStart(y(10, 7), 0), 600)
  assert.strictEqual(dropStart(y(10, 8), 0), 615)
  // Grabbed 40 minutes down the box: the box starts 40 minutes above the cursor.
  assert.strictEqual(dropStart(y(10, 40), 40), 600)
  assert.strictEqual(dropStart(y(10, 50), 40), 615)
})

test('dropStart stays in the grid', () => {
  assert.strictEqual(dropStart(y(7, 5), 60), 420)
  assert.strictEqual(dropStart(-50, 0), 420)
  assert.strictEqual(dropStart(y(24) + 80, 0), 1425)
})

test('dropStart lets an event that starts before the grid keep its start', () => {
  assert.strictEqual(dropStart(y(8), 120, 360), 360)
})

test('resizing the end snaps to quarter hours and never goes under one', () => {
  assert.deepStrictEqual(resizeBlock('end', 600, 630, px(62)), { start: 600, end: 690 })
  assert.deepStrictEqual(resizeBlock('end', 600, 630, px(-300)), { start: 600, end: 615 })
  assert.deepStrictEqual(resizeBlock('end', 600, 630, px(2000)), { start: 600, end: 1440 })
})

test('resizing the start moves only the start', () => {
  assert.deepStrictEqual(resizeBlock('start', 600, 660, px(-34)), { start: 570, end: 660 })
  assert.deepStrictEqual(resizeBlock('start', 600, 660, px(300)), { start: 645, end: 660 })
  assert.deepStrictEqual(resizeBlock('start', 600, 660, px(-900)), { start: 420, end: 660 })
})

test('a box off the grid snaps the edge you drag and leaves the other', () => {
  assert.deepStrictEqual(resizeBlock('end', 607, 637, px(10)), { start: 607, end: 645 })
  assert.deepStrictEqual(resizeBlock('end', 607, 637, px(-200)), { start: 607, end: 630 })
  assert.deepStrictEqual(resizeBlock('start', 607, 637, px(200)), { start: 615, end: 637 })
})

test('a box is as long as you dragged it, else its estimate up to 8h, else half an hour', () => {
  assert.strictEqual(blockMinutes({ minutes: 0 }), 30)
  assert.strictEqual(blockMinutes({ minutes: 90 }), 90)
  assert.strictEqual(blockMinutes({ minutes: 2400 }), 480)
  assert.strictEqual(blockMinutes({ minutes: 2400, blockMin: 45 }), 45)
})

test('a box never runs past midnight', () => {
  assert.strictEqual(blockEnd(600, 90), 690)
  assert.strictEqual(blockEnd(1380, 480), 1440)
})

test('endToBlock: a typed end time, where midnight is the end of the day', () => {
  assert.strictEqual(endToBlock('10:00', '11:30'), 90)
  assert.strictEqual(endToBlock('22:00', '00:00'), 120)
  assert.strictEqual(endToBlock('10:00', '10:00'), null)
  assert.strictEqual(endToBlock('10:00', '09:00'), null)
  assert.strictEqual(endToBlock('10:00', ''), null)
})

test('hhmm', () => {
  assert.strictEqual(hhmm(0), '00:00')
  assert.strictEqual(hhmm(605), '10:05')
  assert.strictEqual(hhmm(1440), '00:00')
})

test('events near a week: those in it, across it, or a day to either side', () => {
  const from = new Date(2026, 10, 23).getTime(), to = new Date(2026, 10, 29).getTime()
  const e = (start: string, end: string) => ({ start, end })
  const keep = [e('2026-11-23T00:00:00Z', '2026-11-23T01:00:00Z'), e('2026-11-29T22:00:00Z', '2026-11-30T01:00:00Z'), e('2026-11-01', '2026-12-20'), e('2026-11-29', '2026-11-30'), e('2026-11-25T10:00:00Z', '')]
  const drop = [e('2026-11-20T10:00:00Z', '2026-11-20T11:00:00Z'), e('2026-12-02T10:00:00Z', '2026-12-02T11:00:00Z')]
  assert.deepEqual(nearDays([...keep, ...drop], from, to), keep)
})
