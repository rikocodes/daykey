import test from 'node:test'
import assert from 'node:assert'
import { applyRenderEvent, type RenderEvent } from '../src/lib/renderLink.ts'
import type { RenderJob } from '../src/types.ts'

const apply = (renders: RenderJob[], ev: RenderEvent) => applyRenderEvent(renders, [], [], ev)
const started = () => apply([], { event: 'start', job: 'SH010', id: 'k', frames: 100 }).renders

test('applyRenderEvent sets a linked job to paused', () => {
  const { renders, job } = apply(started(), { event: 'paused', job: 'SH010', id: 'k', done: 40 })
  assert.strictEqual(job?.status, 'paused')
  assert.strictEqual(job?.framesDone, 40)
  assert.strictEqual(renders.length, 1)
})

test('a frame event after paused resumes rendering', () => {
  const paused = apply(started(), { event: 'paused', job: 'SH010', id: 'k', done: 40 }).renders
  const { job } = apply(paused, { event: 'frame', job: 'SH010', id: 'k', done: 41 })
  assert.strictEqual(job?.status, 'rendering')
})

test('paused for an unknown job is ignored', () => {
  const before = started()
  const { renders, job } = apply(before, { event: 'paused', job: 'Other', id: 'x' })
  assert.strictEqual(job, null)
  assert.strictEqual(renders, before)
})

test('a linkedOnly report never closes a planned job matched by name', () => {
  const planned: RenderJob = { id: 'p1', name: 'job OLD', showId: null, shotId: null, frames: 10, framesDone: 0, secPerFrame: 60, machines: 1, status: 'queued', syncedAt: null, createdAt: '2026-11-28T00:00:00Z', note: '' }
  const { renders, job } = apply([planned], { event: 'done', job: 'job OLD', id: 'flamenco:OLD', linkedOnly: true })
  assert.strictEqual(job, null)
  assert.strictEqual(renders[0].status, 'queued')
})

test('a linkedOnly report closes the row linked to its id', () => {
  const linked = apply([], { event: 'start', job: 'job OLD', id: 'flamenco:OLD', frames: 10 }).renders
  const { job } = apply(linked, { event: 'done', job: 'job OLD', id: 'flamenco:OLD', linkedOnly: true })
  assert.strictEqual(job?.status, 'done')
  assert.strictEqual(job?.framesDone, 10)
})
