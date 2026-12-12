import test from 'node:test'
import assert from 'node:assert'
import { mergeRemoteTasks, relinkShow, sortAssigned, isWorkProvider, linkedShow } from '../src/lib/assigned.ts'
import type { Task } from '../src/types.ts'
import type { RemoteTask } from '../src/lib/connections.ts'

const task = (over: Partial<Task> = {}): Task => ({
  id: 't', title: 'Task', done: false, date: null, time: null, minutes: 0, priority: 0,
  showId: null, shotId: null, subtasks: [], notes: '', createdAt: '2026-11-01T00:00:00Z', completedAt: null,
  ...over,
})
const remote = (over: Partial<RemoteTask> = {}): RemoteTask => ({ extId: '1', title: 'sh010 · FX', due: '2026-12-01', time: null, priority: 0, ...over })
const opts = { makeId: () => 'new', now: '2026-11-28T09:00:00.000Z' }

test('new remote task gets the connection’s show and status', () => {
  const { tasks, added } = mergeRemoteTasks([], 'c', [remote({ status: 'WIP' })], { ...opts, showId: 'show-a' })
  assert.strictEqual(added, 1)
  assert.strictEqual(tasks[0].id, 'new')
  assert.strictEqual(tasks[0].showId, 'show-a')
  assert.strictEqual(tasks[0].source?.status, 'WIP')
})

test('new remote task has no show when the connection has none', () => {
  const { tasks } = mergeRemoteTasks([], 'c', [remote()], opts)
  assert.strictEqual(tasks[0].showId, null)
})

test('local reschedule survives a sync when the remote due is unchanged', () => {
  const t = task({ date: '2026-12-05', source: { connId: 'c', extId: '1', due: '2026-12-01' } })
  const { tasks } = mergeRemoteTasks([t], 'c', [remote({ due: '2026-12-01' })], opts)
  assert.strictEqual(tasks[0].date, '2026-12-05')
})

test('remote due change overwrites the date', () => {
  const t = task({ date: '2026-12-05', source: { connId: 'c', extId: '1', due: '2026-12-01' } })
  const { tasks } = mergeRemoteTasks([t], 'c', [remote({ due: '2026-12-03' })], opts)
  assert.strictEqual(tasks[0].date, '2026-12-03')
  assert.strictEqual(tasks[0].source?.due, '2026-12-03')
})

test('status updates on every sync', () => {
  const t = task({ source: { connId: 'c', extId: '1', due: '2026-12-01', status: 'WIP' } })
  const { tasks } = mergeRemoteTasks([t], 'c', [remote({ status: 'Review' })], opts)
  assert.strictEqual(tasks[0].source?.status, 'Review')
})

test('old status-in-key moves to status', () => {
  const t = task({ source: { connId: 'c', extId: '1', key: 'WIP', due: '2026-12-01' } })
  const { tasks } = mergeRemoteTasks([t], 'c', [remote({ status: 'WIP' })], opts)
  assert.strictEqual(tasks[0].source?.key, undefined)
  assert.strictEqual(tasks[0].source?.status, 'WIP')
})

test('old status-in-key is cleared even when the status changed meanwhile', () => {
  const t = task({ source: { connId: 'c', extId: '1', key: 'WIP', due: '2026-12-01' } })
  const { tasks } = mergeRemoteTasks([t], 'c', [remote({ status: 'RETAKE' })], opts)
  assert.strictEqual(tasks[0].source?.key, undefined)
  assert.strictEqual(tasks[0].source?.status, 'RETAKE')
})

test('a real key is kept', () => {
  const t = task({ source: { connId: 'c', extId: '1', key: 'FX-1', due: '2026-12-01' } })
  const { tasks } = mergeRemoteTasks([t], 'c', [remote({ key: 'FX-1', status: 'In Progress' })], opts)
  assert.strictEqual(tasks[0].source?.key, 'FX-1')
})

test('a missing remote task is marked done', () => {
  const t = task({ source: { connId: 'c', extId: 'gone', due: null } })
  const { tasks } = mergeRemoteTasks([t], 'c', [], opts)
  assert.strictEqual(tasks[0].done, true)
  assert.strictEqual(tasks[0].completedAt, opts.now)
})

test('tasks from other connections are untouched', () => {
  const t = task({ source: { connId: 'other', extId: '1', due: null } })
  const list = [t]
  const { tasks } = mergeRemoteTasks(list, 'c', [], opts)
  assert.strictEqual(tasks, list)
})

test('relinkShow moves unassigned and previously linked tasks only', () => {
  const src = (extId: string) => ({ connId: 'c', extId, due: null })
  const list = [
    task({ id: 'a', showId: null, source: src('1') }),
    task({ id: 'b', showId: 'old', shotId: 'shot-1', source: src('2') }),
    task({ id: 'c', showId: 'manual', shotId: 'shot-2', source: src('3') }),
    task({ id: 'd', showId: null }),
  ]
  const out = relinkShow(list, 'c', 'old', 'new')
  assert.deepStrictEqual(out.map((t) => t.showId), ['new', 'new', 'manual', null])
  assert.deepStrictEqual(out.map((t) => t.shotId), [null, null, 'shot-2', null])
})

test('relinkShow to null changes nothing', () => {
  const list = [task({ showId: 'old', source: { connId: 'c', extId: '1', due: null } })]
  assert.strictEqual(relinkShow(list, 'c', 'old', null), list)
})

test('sortAssigned puts overdue first, undated last', () => {
  const list = [null, '2026-12-10', '2026-11-20', '2026-11-28'].map((date, i) => task({ id: String(i), date }))
  const out = [...list].sort((a, b) => sortAssigned(a, b, '2026-11-28'))
  assert.deepStrictEqual(out.map((t) => t.date), ['2026-11-20', '2026-11-28', '2026-12-10', null])
})

test('sortAssigned breaks ties on priority, then title', () => {
  const list = [task({ id: 'a', title: 'B', date: '2026-12-01' }), task({ id: 'b', title: 'A', date: '2026-12-01' }), task({ id: 'c', title: 'Z', date: '2026-12-01', priority: 3 })]
  const out = [...list].sort((a, b) => sortAssigned(a, b, '2026-11-28'))
  assert.deepStrictEqual(out.map((t) => t.title), ['Z', 'A', 'B'])
})

test('isWorkProvider covers task apps and trackers only', () => {
  assert.deepStrictEqual(['tasks', 'pipeline', 'calendar', 'storage'].map(isWorkProvider), [true, true, false, false])
})

test('linkedShow ignores a link to an archived or missing show', () => {
  const shows = [{ id: 'live', archived: false }, { id: 'old', archived: true }]
  assert.strictEqual(linkedShow({ showId: 'live' }, shows), 'live')
  assert.strictEqual(linkedShow({ showId: 'old' }, shows), null)
  assert.strictEqual(linkedShow({ showId: 'gone' }, shows), null)
  assert.strictEqual(linkedShow({}, shows), null)
})

/* ---------- Hand-in and retakes ---------- */

const handed = (over: Partial<Task> = {}, src: Partial<NonNullable<Task['source']>> = {}) =>
  task({ done: true, completedAt: '2026-11-28T10:00:00.000Z', ...over, source: { connId: 'c', extId: '1', due: '2026-12-01', handedIn: 'WFA', handedInAt: '2026-11-28T10:00:00.000Z', ...src } })

test('retake reopens a handed-in task', () => {
  const { tasks, reopened } = mergeRemoteTasks([handed()], 'c', [remote({ status: 'RETAKE' })], { ...opts, syncStartedAt: '2026-11-28T11:00:00.000Z' })
  assert.strictEqual(tasks[0].done, false)
  assert.strictEqual(tasks[0].completedAt, null)
  assert.strictEqual(tasks[0].source?.handedIn, undefined)
  assert.strictEqual(tasks[0].source?.handedInAt, undefined)
  assert.strictEqual(reopened.length, 1)
  assert.strictEqual(reopened[0].id, tasks[0].id)
})

test('same status does not reopen, ignoring case', () => {
  const { tasks, reopened } = mergeRemoteTasks([handed()], 'c', [remote({ status: 'wfa' })], { ...opts, syncStartedAt: '2026-11-28T11:00:00.000Z' })
  assert.strictEqual(tasks[0].done, true)
  assert.strictEqual(reopened.length, 0)
})

test('a sync that started before the hand-in does not reopen', () => {
  const { tasks } = mergeRemoteTasks([handed({}, { handedInAt: '2026-11-28T10:00:05.000Z' })], 'c', [remote({ status: 'WIP' })], { ...opts, syncStartedAt: '2026-11-28T10:00:00.000Z' })
  assert.strictEqual(tasks[0].done, true)
})

test('a handed-in task missing from the remote stays done', () => {
  const { tasks, reopened } = mergeRemoteTasks([handed()], 'c', [], { ...opts, syncStartedAt: '2026-11-28T11:00:00.000Z' })
  assert.strictEqual(tasks[0].done, true)
  assert.strictEqual(reopened.length, 0)
})

test('a task ticked without a hand-in is not reopened', () => {
  const t = task({ done: true, completedAt: '2026-11-28T10:00:00.000Z', source: { connId: 'c', extId: '1', due: '2026-12-01' } })
  const { tasks } = mergeRemoteTasks([t], 'c', [remote({ status: 'WIP' })], opts)
  assert.strictEqual(tasks[0].done, true)
})
