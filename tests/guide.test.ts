import test from 'node:test'
import assert from 'node:assert'
import { achieved, guideCard, guideNow, guideSteps, type GuideContext, type GuideState } from '../src/lib/guide.ts'

const GAMES = { tracker: 'assets', renders: false, time: true, billing: true } as const
const FILM = { tracker: 'shots', renders: true, time: true, billing: false } as const
const MOTION = { tracker: 'none', renders: true, time: true, billing: true } as const
const STUDENT = { tracker: 'none', renders: false, time: false, billing: false } as const

const task = (id: string, over: object = {}) => ({ id, done: false, date: null, time: null, ...over })
const state = (over: object = {}): GuideState => ({ tasks: [], shots: [], renders: [], timer: null, paletteOpen: false, ...over } as unknown as GuideState)

test('steps follow the role', () => {
  assert.deepStrictEqual(guideSteps(GAMES), ['task', 'time', 'track', 'timer', 'find'])
  assert.deepStrictEqual(guideSteps(FILM), ['task', 'time', 'track', 'timer', 'find'])
  assert.deepStrictEqual(guideSteps(MOTION), ['task', 'time', 'render', 'timer', 'find'])
  assert.deepStrictEqual(guideSteps(STUDENT), ['task', 'time', 'find'])
})

test('guideNow gives the first step not done or skipped, and how far along it is', () => {
  assert.deepStrictEqual(guideNow({ done: [], skipped: [] }, GAMES), { step: 'task', at: 1, total: 5 })
  assert.deepStrictEqual(guideNow({ done: ['task'], skipped: ['time'] }, GAMES), { step: 'track', at: 3, total: 5 })
  assert.deepStrictEqual(guideNow({ done: ['task', 'time', 'find'], skipped: [] }, STUDENT), { step: null, at: 3, total: 3 })
})

test('guideNow: a step done early counts without being shown again', () => {
  assert.deepStrictEqual(guideNow({ done: ['find'], skipped: [] }, GAMES), { step: 'task', at: 2, total: 5 })
})

test('guideNow: switching role mid-guide ignores steps the role no longer has', () => {
  assert.deepStrictEqual(guideNow({ done: ['task', 'track', 'timer'], skipped: [] }, STUDENT), { step: 'time', at: 2, total: 3 })
})

test('achieved: adding a task', () => {
  assert.deepStrictEqual(achieved(state(), state({ tasks: [task('a')] })), ['task'])
})

test('achieved: a new task with a time does not count as scheduling it', () => {
  assert.deepStrictEqual(achieved(state(), state({ tasks: [task('a', { date: '2026-11-29', time: '16:00' })] })), ['task'])
})

test('achieved: a synced task counts for nothing', () => {
  const src = { source: { connId: 'c', extId: '1' } }
  assert.deepStrictEqual(achieved(state(), state({ tasks: [task('a', src)] })), [])
  assert.deepStrictEqual(achieved(state({ tasks: [task('a', src)] }), state({ tasks: [task('a', { ...src, date: '2026-11-29', time: '10:00' })] })), [])
})

test('achieved: ticking a repeating task makes the next one, which counts for nothing', () => {
  const prev = state({ tasks: [task('a', { date: '2026-11-29', time: '10:00' })] })
  const next = state({ tasks: [task('a', { date: '2026-11-29', time: '10:00', done: true, spawn: { id: 'b', repeat: 'daily' } }), task('b', { date: '2026-11-30', time: '10:00' })] })
  assert.deepStrictEqual(achieved(prev, next), [])
})

test('achieved: giving a task a time, or moving it', () => {
  const bare = state({ tasks: [task('a', { date: '2026-11-29' })] })
  const timed = state({ tasks: [task('a', { date: '2026-11-29', time: '10:00' })] })
  const moved = state({ tasks: [task('a', { date: '2026-11-30', time: '10:00' })] })
  assert.deepStrictEqual(achieved(bare, timed), ['time'])
  assert.deepStrictEqual(achieved(timed, moved), ['time'])
  assert.deepStrictEqual(achieved(timed, bare), [])
  assert.deepStrictEqual(achieved(timed, state({ tasks: [task('a', { date: '2026-11-29', time: '10:00', title: 'New' })] })), [])
})

test('achieved: a time without a day is not on the calendar yet', () => {
  assert.deepStrictEqual(achieved(state({ tasks: [task('a')] }), state({ tasks: [task('a', { time: '10:00' })] })), [])
})

test('achieved: a shot, and a render you planned but not one a renderer reported', () => {
  assert.deepStrictEqual(achieved(state(), state({ shots: [{ id: 's' }] })), ['track'])
  assert.deepStrictEqual(achieved(state(), state({ renders: [{ id: 'r' }] })), ['render'])
  assert.deepStrictEqual(achieved(state(), state({ renders: [{ id: 'r', link: 'job' }] })), [])
})

test('achieved: starting or stopping the timer, and opening search', () => {
  const on = state({ timer: { showId: 'x', start: 't' } })
  assert.deepStrictEqual(achieved(state(), on), ['timer'])
  assert.deepStrictEqual(achieved(on, state()), ['timer'])
  assert.deepStrictEqual(achieved(state(), state({ paletteOpen: true })), ['find'])
  assert.deepStrictEqual(achieved(state({ paletteOpen: true }), state()), [])
})

const ctx = (over: Partial<GuideContext> = {}): GuideContext => ({
  industry: 'games', modules: GAMES, project: 'Project', trackerLabel: 'Assets', item: 'asset',
  view: 'today', hasProject: true, timerOn: false, hasCalendar: false, tray: true, task: { date: '2026-11-29', time: null }, ...over,
})

test('card: the first step asks for a line the parser understands, in the role’s words', () => {
  assert.match(guideCard('task', ctx()).body, /“Fix flipbook timing today\s!2”/)
  assert.match(guideCard('task', ctx({ industry: 'film' })).body, /“Fix hair matte today\s!2”/)
  assert.strictEqual(guideCard('task', ctx()).ring, 'new')
})

test('card: giving a task a time fits where the task is now', () => {
  assert.match(guideCard('time', ctx()).body, /all-day row/)
  assert.match(guideCard('time', ctx({ task: { date: null, time: null } })).body, /Unscheduled/)
  assert.match(guideCard('time', ctx({ task: { date: '2026-11-29', time: '10:00' } })).body, /another hour/)
  assert.strictEqual(guideCard('time', ctx()).ring, 'calendar')
})

test('card: in a window too narrow for Unscheduled, it never sends you there', () => {
  const c = guideCard('time', ctx({ tray: false, task: { date: null, time: null } }))
  assert.doesNotMatch(c.body, /Unscheduled/)
  assert.deepStrictEqual([c.action?.run, c.ring], ['tasks', 'tasks'])
  assert.match(guideCard('time', ctx({ tray: false })).body, /all-day row/)
})

test('card: once the calendar is open there is nothing left to open', () => {
  const c = guideCard('time', ctx({ view: 'calendar' }))
  assert.strictEqual(c.action, undefined)
  assert.strictEqual(c.ring, null)
})

test('card: with no task to place, it asks for one first', () => {
  const c = guideCard('time', ctx({ task: null }))
  assert.strictEqual(c.action?.run, 'new')
  assert.strictEqual(c.ring, 'new')
})

test('card: with no project, the tracker and the timer ask for one first', () => {
  for (const step of ['track', 'timer'] as const) {
    const c = guideCard(step, ctx({ hasProject: false, project: 'Show' }))
    assert.strictEqual(c.action?.run, 'project')
    assert.strictEqual(c.action?.label, 'Add a show')
    assert.strictEqual(c.ring, 'project')
  }
})

test('card: the tracker step uses the role’s word', () => {
  assert.strictEqual(guideCard('track', ctx()).title, 'Track your first asset')
  assert.strictEqual(guideCard('track', ctx()).action?.label, 'Open Assets')
  assert.strictEqual(guideCard('track', ctx({ item: 'shot', trackerLabel: 'Shots & assets' })).title, 'Track your first shot')
})

test('card: the ending offers a calendar once, and mentions a running timer', () => {
  assert.strictEqual(guideCard(null, ctx()).action?.run, 'apps')
  assert.strictEqual(guideCard(null, ctx({ hasCalendar: true })).action, undefined)
  assert.match(guideCard(null, ctx({ timerOn: true })).body, /timer is still running/)
  assert.doesNotMatch(guideCard(null, ctx()).body, /timer/)
})

test('card: only the ending has no step to ring', () => {
  assert.strictEqual(guideCard(null, ctx()).ring, null)
  assert.strictEqual(guideCard('timer', ctx()).ring, 'timer')
  assert.strictEqual(guideCard('find', ctx()).ring, 'search')
})
