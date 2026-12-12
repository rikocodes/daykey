/* Unreal Editor's shader countdown, turned into waits. Pure: no files, no timers.
   Every pattern lives here; tests/unreal-log.test.cjs holds real UE 5.6 lines. */
const crypto = require('node:crypto')

/** Waits shorter than this are neither saved nor notified. */
const MIN_MS = 30000
/** A countdown that stops printing for this long has finished; Unreal doesn't always print a final 0. */
const SILENCE_MS = 60000
/** A new batch this soon after reaching 0 is the same wait. */
const REOPEN_MS = 10000

const STAMP = /^\[(\d{4})\.(\d{2})\.(\d{2})-(\d{2})\.(\d{2})\.(\d{2}):(\d{3})\]/
const LEFT = /shaders left to compile (\d+)/i

/** One log line to `{ type: 'left', left, at }`, or null. `at` is epoch ms from the line's UTC stamp, if it has one. */
function parseLine(line) {
  if (typeof line !== 'string' || !line.includes('LogShaderCompilers')) return null
  const m = LEFT.exec(line)
  if (!m) return null
  const t = STAMP.exec(line)
  const at = t ? Date.UTC(+t[1], +t[2] - 1, +t[3], +t[4], +t[5], +t[6], +t[7]) : null
  return { type: 'left', left: Number(m[1]), at }
}

const initial = () => ({ cur: null })

const iso = (ms) => new Date(ms).toISOString()

function finish(cur, end, state) {
  if (end - cur.start < MIN_MS) return []
  return [{ id: cur.id, app: 'unreal', kind: 'shaders', project: cur.project, start: iso(cur.start), end: iso(end), total: cur.total, left: cur.left, state }]
}

const open = (left, at, project) => ({ id: crypto.randomUUID(), project, start: at, total: left, left, last: at, zeroAt: null })

/** Apply one countdown reading. */
function step(state, ev, project) {
  const { left, at } = ev
  const cur = state.cur
  if (!cur) return { state: { cur: left > 0 ? open(left, at, project) : null }, ended: [] }
  if (cur.zeroAt != null) {
    if (left > 0 && at - cur.zeroAt <= REOPEN_MS) {
      return { state: { cur: { ...cur, zeroAt: null, left, total: Math.max(cur.total, left), last: at } }, ended: [] }
    }
    if (left === 0) return { state, ended: [] }
    return { state: { cur: open(left, at, project) }, ended: finish(cur, cur.zeroAt, 'done') }
  }
  if (left === 0) return { state: { cur: { ...cur, left: 0, last: at, zeroAt: at } }, ended: [] }
  return { state: { cur: { ...cur, left, total: Math.max(cur.total, left), last: at } }, ended: [] }
}

/** Release a wait that reached 0 a while ago, or one that went quiet. */
function tick(state, now) {
  const cur = state.cur
  if (!cur) return { state, ended: [] }
  if (cur.zeroAt != null && now - cur.zeroAt > REOPEN_MS) return { state: initial(), ended: finish(cur, cur.zeroAt, 'done') }
  if (cur.zeroAt == null && now - cur.last > SILENCE_MS) return { state: initial(), ended: finish(cur, cur.last, 'done') }
  return { state, ended: [] }
}

/** The editor closed ('stopped') or watching was turned off ('off', reports nothing). */
function close(state, outcome) {
  const cur = state.cur
  if (!cur || outcome === 'off') return { state: initial(), ended: [] }
  return { state: initial(), ended: cur.zeroAt != null ? finish(cur, cur.zeroAt, 'done') : finish(cur, cur.last, 'stopped') }
}

/** The wait in progress, for the page, or null. */
function running(state) {
  const cur = state.cur
  if (!cur || cur.zeroAt != null) return null
  return { id: cur.id, app: 'unreal', kind: 'shaders', project: cur.project, start: iso(cur.start), end: null, total: cur.total, left: cur.left, state: 'running' }
}

module.exports = { parseLine, initial, step, tick, close, running, MIN_MS, SILENCE_MS, REOPEN_MS }
