const test = require('node:test')
const assert = require('node:assert')
const { countFrames, jobEvent, STATUS_EVENT, normalizeAddress, checkManager, createPoller } = require('../electron/flamenco.cjs')

test('countFrames reads Flamenco frame ranges', () => {
  const cases = [['1-250', 250], ['1-10,20-30', 21], ['5', 1], ['1-10x2', 5], ['1-10, 12', 11], ['', 0], ['abc', 0], ['10-1', 0], [undefined, 0]]
  for (const [spec, n] of cases) assert.strictEqual(countFrames(spec), n, String(spec))
})

const job = (status, frames = '1-100') => ({ id: 'J1', name: 'shot_010', status, settings: frames ? { frames } : {} })
const tasks = (...statuses) => statuses.map((status) => ({ status }))
const T0 = 1_000_000

test('first active poll sends start', () => {
  const r = jobEvent(job('active'), tasks('completed', 'active', 'active', 'queued'), undefined, T0)
  assert.deepStrictEqual(r.event, { event: 'start', job: 'shot_010', id: 'flamenco:J1', frames: 100, done: 25, machines: 2 })
  assert.strictEqual(r.state.sentAt, T0)
})

test('nothing changed sends nothing', () => {
  const t = tasks('completed', 'active', 'active', 'queued')
  const first = jobEvent(job('active'), t, undefined, T0)
  const r = jobEvent(job('active'), t, first.state, T0 + 15000)
  assert.strictEqual(r.event, null)
  assert.strictEqual(r.state.sentAt, T0)
})

test('two minutes later repeats frame', () => {
  const t = tasks('completed', 'active', 'active', 'queued')
  const first = jobEvent(job('active'), t, undefined, T0)
  const r = jobEvent(job('active'), t, first.state, T0 + 120000)
  assert.strictEqual(r.event?.event, 'frame')
  assert.strictEqual(r.state.sentAt, T0 + 120000)
})

test('progress sets secPerFrame from the wall rate times machines', () => {
  const prev = { status: 'active', frames: 100, done: 25, machines: 2, movedAt: 0, sentAt: 0, spf: null }
  const r = jobEvent(job('active'), tasks('completed', 'completed', 'active', 'active'), prev, 60000)
  assert.strictEqual(r.event?.event, 'frame')
  assert.strictEqual(r.event?.done, 50)
  assert.ok(Math.abs(r.event.secPerFrame - 4.8) < 1e-9)
  assert.strictEqual(r.state.movedAt, 60000)
})

test('no tasks means frames from settings and done 0', () => {
  assert.deepStrictEqual(jobEvent(job('active'), [], undefined, T0).event, { event: 'start', job: 'shot_010', id: 'flamenco:J1', frames: 100, done: 0, machines: 1 })
  assert.strictEqual(jobEvent(job('active', null), [], undefined, T0).event.frames, 1)
})

test('paused, completed, failed and canceled map to their events', () => {
  const t = tasks('completed', 'active', 'queued', 'queued')
  const prev = jobEvent(job('active'), t, undefined, T0).state
  assert.strictEqual(jobEvent(job('paused'), t, prev, T0 + 1).event.event, 'paused')
  const done = jobEvent(job('completed'), t, prev, T0 + 1).event
  assert.strictEqual(done.event, 'done')
  assert.strictEqual(done.done, done.frames)
  assert.strictEqual(jobEvent(job('failed'), t, prev, T0 + 1).event.event, 'failed')
  assert.strictEqual(jobEvent(job('canceled'), t, prev, T0 + 1).event.event, 'cancelled')
})

test('a finished status with no prev sends nothing', () => {
  for (const s of ['completed', 'failed', 'canceled']) assert.deepStrictEqual(jobEvent(job(s), tasks('completed'), undefined, T0), { event: null, state: null })
})

test('queued keeps state but sends nothing, and a later active sends start', () => {
  const q = jobEvent(job('queued'), tasks('queued'), undefined, T0)
  assert.strictEqual(q.event, null)
  assert.ok(q.state)
  assert.strictEqual(jobEvent(job('active'), tasks('active'), q.state, T0 + 15000).event.event, 'start')
})

test('frames falls back to the task count', () => {
  assert.strictEqual(jobEvent(job('active', null), tasks('active', 'queued', 'queued'), undefined, T0).event.frames, 3)
})

test('machines is at least 1', () => {
  assert.strictEqual(jobEvent(job('active'), tasks('queued', 'queued'), undefined, T0).event.machines, 1)
})

test('STATUS_EVENT names only the statuses that report', () => {
  assert.deepStrictEqual(STATUS_EVENT, { active: 'frame', paused: 'paused', completed: 'done', failed: 'failed', canceled: 'cancelled' })
})

/* ---------- Poller ---------- */

test('normalizeAddress tidies a Manager address', () => {
  const cases = [['http://localhost:8080/', 'http://localhost:8080'], [' farm:8080 ', 'http://farm:8080'], ['https://x/flamenco/', 'https://x/flamenco'], ['ftp://x', null], ['', null]]
  for (const [input, out] of cases) assert.strictEqual(normalizeAddress(input), out, input)
})

const json = (body, ok = true) => Promise.resolve({ ok, json: () => Promise.resolve(body) })

test('checkManager returns the version', async () => {
  assert.deepStrictEqual(await checkManager('http://m', (url) => (url === 'http://m/api/v3/version' ? json({ version: '3.6' }) : json({}, false))), { ok: true, version: '3.6' })
  assert.deepStrictEqual(await checkManager('http://m', () => json({}, false)), { ok: false })
  assert.deepStrictEqual(await checkManager('http://m', () => Promise.reject(new Error('down'))), { ok: false })
})

/** A fake Manager: `jobs` and `tasks` can be changed between polls. */
function manager(address = 'http://m') {
  const m = { jobs: [], tasks: {}, calls: [], fail: 0, failTasks: new Set() }
  m.fetch = (url) => {
    m.calls.push(url)
    if (url === `${address}/api/v3/jobs`) {
      if (m.fail > 0) return m.fail--, Promise.reject(new Error('down'))
      return json({ jobs: m.jobs })
    }
    const id = /\/api\/v3\/jobs\/([^/]+)\/tasks$/.exec(url)?.[1]
    if (id && m.failTasks.has(id)) return json({}, false)
    if (id) return json({ tasks: (m.tasks[id] ?? []).map((status) => ({ status })) })
    return json({}, false)
  }
  return m
}
const fj = (id, status) => ({ id, name: `job ${id}`, status, settings: { frames: '1-100' } })
const poller = (m, extra = {}) => {
  const events = []
  const statuses = []
  const p = createPoller({ address: 'http://m', fetch: m.fetch, onEvent: (e) => events.push(e), onStatus: (s) => statuses.push(s), now: () => T0, ...extra })
  return { p, events, statuses }
}
const taskCalls = (m, id) => m.calls.filter((u) => u.endsWith(`/jobs/${id}/tasks`)).length

test('first poll ignores jobs that had already finished', async () => {
  const m = manager()
  m.jobs = [fj('OLD', 'completed'), fj('J1', 'active')]
  m.tasks = { OLD: ['completed'], J1: ['active', 'queued'] }
  const { p, events } = poller(m)
  await p.poll()
  assert.strictEqual(taskCalls(m, 'OLD'), 0)
  assert.deepStrictEqual(events.filter((e) => !e.linkedOnly).map((e) => [e.id, e.event]), [['flamenco:J1', 'start']])
})

test('a job that finishes later sends done, then is left alone', async () => {
  const m = manager()
  m.jobs = [fj('J1', 'active')]
  m.tasks = { J1: ['active', 'queued'] }
  const { p, events } = poller(m)
  await p.poll()
  m.jobs = [fj('J1', 'completed')]
  m.tasks = { J1: ['completed', 'completed'] }
  await p.poll()
  assert.deepStrictEqual(events.map((e) => e.event), ['start', 'done'])
  const before = taskCalls(m, 'J1')
  await p.poll()
  assert.strictEqual(taskCalls(m, 'J1'), before)
  assert.strictEqual(events.length, 2)
})

test('queued jobs are not asked for tasks', async () => {
  const m = manager()
  m.jobs = [fj('Q', 'queued')]
  const { p, events } = poller(m)
  await p.poll()
  assert.strictEqual(taskCalls(m, 'Q'), 0)
  assert.strictEqual(events.length, 0)
})

test('a failed tasks call skips that job this poll and tries again next poll', async () => {
  const m = manager()
  m.jobs = [fj('J1', 'active')]
  m.tasks = { J1: ['active'] }
  m.failTasks.add('J1')
  const { p, events } = poller(m)
  await p.poll()
  assert.strictEqual(events.length, 0)
  m.failTasks.clear()
  await p.poll()
  assert.deepStrictEqual(events.map((e) => e.event), ['start'])
})

test('requests go to the normalized address', async () => {
  const m = manager('http://farm:8080')
  m.jobs = [fj('J1', 'active')]
  m.tasks = { J1: ['active'] }
  const { p } = poller(m, { address: 'http://farm:8080' })
  await p.poll()
  assert.deepStrictEqual(m.calls, ['http://farm:8080/api/v3/jobs', 'http://farm:8080/api/v3/jobs/J1/tasks'])
})

test('a job gone from the list is dropped', async () => {
  const m = manager()
  m.jobs = [fj('J1', 'active')]
  m.tasks = { J1: ['active'] }
  const { p, events } = poller(m)
  await p.poll()
  m.jobs = []
  await p.poll()
  m.jobs = [fj('J1', 'completed')]
  await p.poll()
  assert.deepStrictEqual(events.map((e) => e.event), ['start'])
})

test('an outage reports once and recovers', async () => {
  const m = manager()
  m.fail = 2
  const { p, statuses } = poller(m)
  await p.poll()
  await p.poll()
  await p.poll()
  assert.deepStrictEqual(statuses, [{ ok: false }, { ok: true }])
})

test('stop during a poll sends nothing', async () => {
  const m = manager()
  m.jobs = [fj('J1', 'active')]
  m.tasks = { J1: ['active'] }
  let release
  const gate = new Promise((r) => (release = r))
  const slow = (url) => gate.then(() => m.fetch(url))
  const { p, events, statuses } = poller(m, { fetch: slow })
  const running = p.poll()
  p.stop()
  release()
  await running
  assert.strictEqual(events.length, 0)
  assert.strictEqual(statuses.length, 0)
})

test('start polls on a timer: interval after success, backoff after failure', async () => {
  const m = manager()
  m.fail = 1
  const delays = []
  const timers = { set: (fn, ms) => (delays.push(ms), 1), clear: () => {} }
  const { p } = poller(m, { timers })
  p.start()
  await new Promise((r) => setImmediate(r))
  await new Promise((r) => setImmediate(r))
  p.stop()
  assert.deepStrictEqual(delays, [60000])
})

/* ---------- Final review fixes ---------- */

test('time spent queued does not count as render time', () => {
  const q = jobEvent(job('queued'), tasks('queued', 'queued', 'queued', 'queued'), undefined, 0)
  const started = jobEvent(job('active'), tasks('queued', 'queued', 'active', 'active'), q.state, 30 * 60000)
  const r = jobEvent(job('active'), tasks('completed', 'completed', 'active', 'active'), started.state, 30 * 60000 + 120000)
  // 50 frames in 120 s on 2 machines: 2.4 s/frame wall, 4.8 per machine.
  assert.ok(Math.abs(r.event.secPerFrame - 4.8) < 1e-9, String(r.event.secPerFrame))
})

test('time spent paused does not count as render time', () => {
  const a = jobEvent(job('active'), tasks('active', 'active', 'queued', 'queued'), undefined, 0)
  const p = jobEvent(job('paused'), tasks('queued', 'queued', 'queued', 'queued'), a.state, 1000)
  const back = jobEvent(job('active'), tasks('active', 'active', 'queued', 'queued'), p.state, 3600000)
  const r = jobEvent(job('active'), tasks('completed', 'completed', 'active', 'active'), back.state, 3600000 + 120000)
  assert.ok(Math.abs(r.event.secPerFrame - 4.8) < 1e-9, String(r.event.secPerFrame))
})

test('a requeued job is tracked again', async () => {
  const m = manager()
  m.jobs = [fj('J1', 'active')]
  m.tasks = { J1: ['active', 'queued'] }
  const { p, events } = poller(m)
  await p.poll()
  m.jobs = [fj('J1', 'failed')]
  m.tasks = { J1: ['failed', 'completed'] }
  await p.poll()
  m.jobs = [fj('J1', 'active')]
  m.tasks = { J1: ['active', 'completed'] }
  await p.poll()
  assert.deepStrictEqual(events.map((e) => e.event), ['start', 'failed', 'start'])
})

test('jobs that finished while Daykey was closed close their linked rows only', async () => {
  const m = manager()
  m.jobs = [fj('OLD', 'completed'), fj('BAD', 'failed'), fj('GONE', 'canceled')]
  const { p, events } = poller(m)
  await p.poll()
  assert.deepStrictEqual(events, [
    { event: 'done', job: 'job OLD', id: 'flamenco:OLD', linkedOnly: true },
    { event: 'failed', job: 'job BAD', id: 'flamenco:BAD', linkedOnly: true },
    { event: 'cancelled', job: 'job GONE', id: 'flamenco:GONE', linkedOnly: true },
  ])
  assert.strictEqual(m.calls.length, 1)
  await p.poll()
  assert.strictEqual(events.length, 3)
})

test('a bad entry in the jobs list does not stop polling', async () => {
  const m = manager()
  m.jobs = [null, fj('J1', 'active')]
  m.tasks = { J1: ['active'] }
  const delays = []
  const timers = { set: (fn, ms) => (delays.push(ms), 1), clear: () => {} }
  const { p, events } = poller(m, { timers })
  p.start()
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r))
  p.stop()
  assert.strictEqual(delays.length, 1)
  assert.deepStrictEqual(events.map((e) => e.event), ['start'])
})

test('the poller survives a poll that throws', async () => {
  const delays = []
  const timers = { set: (fn, ms) => (delays.push(ms), 1), clear: () => {} }
  const p = createPoller({ address: 'http://m', fetch: () => json({ jobs: [fj('J1', 'active')] }), onEvent: () => { throw new Error('boom') }, onStatus: () => {}, now: () => T0, timers })
  p.start()
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r))
  p.stop()
  assert.deepStrictEqual(delays, [60000])
})
