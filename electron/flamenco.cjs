/* Flamenco: read a render farm Manager's jobs and turn them into render link reports.
   Read only. Nothing on the farm is changed. */

/** Flamenco job status → render event. Statuses not listed report nothing yet. */
const STATUS_EVENT = { active: 'frame', paused: 'paused', completed: 'done', failed: 'failed', canceled: 'cancelled' }
const ENDING = new Set(['done', 'failed', 'cancelled'])
const REPEAT_MS = 120000

/** How many frames a Flamenco frame range covers: "1-250", "1-10,20-30", "1-10x2". 0 when it can't tell. */
function countFrames(spec) {
  if (typeof spec !== 'string' || !spec.trim()) return 0
  let total = 0
  for (const part of spec.split(',')) {
    const m = /^\s*(-?\d+)\s*(?:-\s*(-?\d+)\s*(?:x\s*(\d+)\s*)?)?$/.exec(part)
    if (!m) return 0
    const a = Number(m[1])
    const b = m[2] === undefined ? a : Number(m[2])
    const step = m[3] === undefined ? 1 : Number(m[3])
    if (b < a || step < 1) return 0
    total += Math.floor((b - a) / step) + 1
  }
  return total
}

/**
 * One job's report since the last poll. `prev` is what the last call returned as `state`.
 * Returns a null event when there's nothing new to say, and a null state once the job is over.
 */
function jobEvent(job, tasks, prev, now) {
  const mapped = STATUS_EVENT[job.status]
  const frames = countFrames(job.settings?.frames) || tasks.length || 1
  const completed = tasks.filter((t) => t.status === 'completed').length
  const done = job.status === 'completed' ? frames : tasks.length ? Math.floor((frames * completed) / tasks.length) : 0
  const machines = Math.max(1, tasks.filter((t) => t.status === 'active').length)
  const sent = prev?.sentAt != null
  const moved = prev && done > prev.done
  // The queue divides seconds per frame by machines, so store the per-machine figure.
  const spf = moved ? (((now - prev.movedAt) / 1000) / (done - prev.done)) * machines : (prev?.spf ?? null)
  const state = { status: job.status, frames, done, machines, movedAt: moved || !prev || (job.status === 'active' && prev.status !== 'active') ? now : prev.movedAt, sentAt: prev?.sentAt ?? null, spf }

  const ending = ENDING.has(mapped)
  // Only a job Daykey has already reported can pause or end in the queue.
  if ((ending || mapped === 'paused') && !sent) return { event: null, state: ending ? null : state }
  if (!mapped) return { event: null, state }

  const changed = !prev || prev.status !== job.status || prev.done !== done || prev.machines !== machines
  const repeat = job.status === 'active' && sent && now - prev.sentAt >= REPEAT_MS
  if (!changed && !repeat) return { event: null, state }

  const event = { event: mapped === 'frame' && !sent ? 'start' : mapped, job: job.name, id: `flamenco:${job.id}`, frames, done, machines }
  if (spf != null) event.secPerFrame = spf
  return { event, state: ending ? null : { ...state, sentAt: now } }
}

const FINISHED = new Set(['completed', 'failed', 'canceled'])
const TIMEOUT = 5000

/** "farm:8080/" → "http://farm:8080". Null for anything that isn't an http(s) address. */
function normalizeAddress(input) {
  const raw = String(input ?? '').trim()
  if (!raw) return null
  let url
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  return url.origin + url.pathname.replace(/\/+$/, '')
}

async function getJson(fetch, url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT), headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

/** Is a Flamenco Manager answering at this address? */
async function checkManager(address, fetch) {
  try {
    const body = await getJson(fetch, `${address}/api/v3/version`)
    return typeof body?.version === 'string' ? { ok: true, version: body.version } : { ok: false }
  } catch {
    return { ok: false }
  }
}

const defaultTimers = { set: (fn, ms) => setTimeout(fn, ms), clear: (t) => clearTimeout(t) }

/** Poll a Manager's jobs and report each change through onEvent. onStatus hears about outages. */
function createPoller({ address, fetch, onEvent, onStatus, now = Date.now, interval = 15000, backoff = 60000, timers = defaultTimers }) {
  const states = new Map()
  const finished = new Set()
  let first = true
  let down = false
  let stopped = false
  let timer = null

  async function poll() {
    let jobs
    try {
      const body = await getJson(fetch, `${address}/api/v3/jobs`)
      jobs = (Array.isArray(body?.jobs) ? body.jobs : []).filter((j) => j && typeof j.id === 'string')
    } catch {
      if (stopped) return false
      if (!down) onStatus({ ok: false })
      down = true
      return false
    }
    if (stopped) return true
    if (down) onStatus({ ok: true })
    down = false
    if (first) {
      // Finished before Daykey was watching. Close the queue row linked to it, if there is one,
      // but never a planned row that only shares its name.
      for (const j of jobs) {
        if (!FINISHED.has(j.status)) continue
        finished.add(j.id)
        onEvent({ event: STATUS_EVENT[j.status], job: String(j.name ?? j.id), id: `flamenco:${j.id}`, linkedOnly: true })
      }
    }
    first = false
    const seen = new Set(jobs.map((j) => j.id))
    for (const id of states.keys()) if (!seen.has(id)) states.delete(id)
    for (const job of jobs) {
      if (finished.has(job.id)) {
        if (FINISHED.has(job.status)) continue
        finished.delete(job.id) // Requeued: it's running again.
      }
      const prev = states.get(job.id)
      let tasks = []
      if (job.status === 'active' || job.status === 'paused' || (prev && FINISHED.has(job.status))) {
        try {
          const body = await getJson(fetch, `${address}/api/v3/jobs/${encodeURIComponent(job.id)}/tasks`)
          tasks = Array.isArray(body?.tasks) ? body.tasks : []
        } catch {
          continue // Try this job again next time.
        }
        if (stopped) return true
      }
      const { event, state } = jobEvent(job, tasks, prev, now())
      if (state) states.set(job.id, state)
      else {
        states.delete(job.id)
        if (FINISHED.has(job.status)) finished.add(job.id)
      }
      if (event) onEvent(event)
    }
    return true
  }

  function loop() {
    poll().catch(() => false).then((ok) => {
      if (!stopped) timer = timers.set(loop, ok ? interval : backoff)
    })
  }

  return {
    poll: () => poll().then(() => {}),
    start: loop,
    stop() {
      stopped = true
      if (timer) timers.clear(timer)
      timer = null
    },
  }
}

module.exports = { STATUS_EVENT, countFrames, jobEvent, normalizeAddress, checkManager, createPoller }
