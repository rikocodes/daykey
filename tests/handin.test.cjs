const test = require('node:test')
const assert = require('node:assert')
const { run } = require('../electron/connectors.cjs')

/** Answer each fetch with the next reply in order: a body, or { status, body } for an HTTP error. */
function stubFetch(t, ...replies) {
  const calls = []
  const real = global.fetch
  global.fetch = async (url, opts = {}) => {
    calls.push({ url: String(url), method: opts.method || 'GET', body: opts.body ? JSON.parse(opts.body) : undefined })
    const r = replies.shift()
    const status = r && r.__status ? r.__status : 200
    const body = r && r.__status ? r.body : r
    return { ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body ?? '') }
  }
  t.after(() => { global.fetch = real })
  return calls
}

const KITSU = { server: 'https://kitsu.studio.com', email: 'a@b.c', password: 'x' }
const FTRACK = { server: 'https://studio.ftrackapp.com', user: 'me', key: 'x' }
const JIRA = { site: 'studio.atlassian.net', email: 'a@b.c', token: 'x' }

const KITSU_STATUSES = [
  { id: 's-todo', name: 'Todo', short_name: 'todo', is_artist_allowed: true },
  { id: 's-wip', name: 'Work In Progress', short_name: 'wip', is_artist_allowed: true },
  { id: 's-wfa', name: 'Waiting For Approval', short_name: 'wfa', is_artist_allowed: true },
  { id: 's-done', name: 'Done', short_name: 'done', is_artist_allowed: false },
  { id: 's-retake', name: 'Retake', short_name: 'retake', is_artist_allowed: false },
]

test('kitsu statuses lists artist-allowed ones and suggests wfa', async (t) => {
  stubFetch(t, { access_token: 't' }, KITSU_STATUSES)
  const r = await run('kitsu', 'statuses', KITSU)
  assert.strictEqual(r.ok, true)
  assert.deepStrictEqual(r.options.map((o) => o.id), ['s-todo', 's-wip', 's-wfa'])
  assert.strictEqual(r.suggested, 's-wfa')
})

test('kitsu complete posts a comment with the status and returns the short name', async (t) => {
  const calls = stubFetch(t, { access_token: 't' }, KITSU_STATUSES, { id: 'c1' })
  const r = await run('kitsu', 'complete', KITSU, 'k1', 's-wfa')
  assert.deepStrictEqual(r, { ok: true, status: 'WFA' })
  const post = calls.at(-1)
  assert.strictEqual(post.method, 'POST')
  assert.match(post.url, /\/api\/actions\/tasks\/k1\/comment$/)
  assert.strictEqual(post.body.task_status_id, 's-wfa')
})

test('kitsu complete with an unknown status sends nothing', async (t) => {
  const calls = stubFetch(t, { access_token: 't' }, KITSU_STATUSES)
  const r = await run('kitsu', 'complete', KITSU, 'k1', 's-nope')
  assert.strictEqual(r.ok, false)
  assert.ok(!calls.some((c) => c.method === 'POST' && c.url.includes('/comment')))
})

test('kitsu 403 on the comment is forbidden', async (t) => {
  stubFetch(t, { access_token: 't' }, KITSU_STATUSES, { __status: 403, body: { message: 'not allowed' } })
  const r = await run('kitsu', 'complete', KITSU, 'k1', 's-wfa')
  assert.strictEqual(r.error, 'forbidden')
})

test('ftrack statuses suggest the review one', async (t) => {
  stubFetch(t, [{ data: [{ id: 'f1', name: 'In Progress' }, { id: 'f2', name: 'Pending Review' }, { id: 'f3', name: 'Approved' }] }])
  const r = await run('ftrack', 'statuses', FTRACK)
  assert.strictEqual(r.suggested, 'f2')
  assert.strictEqual(r.options.length, 3)
})

test('ftrack complete sends an update with status_id and returns the name', async (t) => {
  const calls = stubFetch(t, [{ action: 'update', data: {} }], [{ data: [{ id: 'f2', name: 'Pending Review' }] }])
  const r = await run('ftrack', 'complete', FTRACK, 't9', 'f2')
  assert.deepStrictEqual(r, { ok: true, status: 'Pending Review' })
  assert.deepStrictEqual(calls[0].body, [{ action: 'update', entity_type: 'Task', entity_key: ['t9'], entity_data: { status_id: 'f2' } }])
})

test('ftrack permission error is forbidden', async (t) => {
  stubFetch(t, { exception: 'PermissionError', content: 'Permission denied: not allowed to update Task' })
  const r = await run('ftrack', 'complete', FTRACK, 't9', 'f2')
  assert.strictEqual(r.error, 'forbidden')
})

test('jira statuses keep in-progress and done categories and suggest review', async (t) => {
  stubFetch(t, [
    { name: 'To Do', statusCategory: { key: 'new' } },
    { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
    { name: 'In Review', statusCategory: { key: 'indeterminate' } },
    { name: 'In Review', statusCategory: { key: 'indeterminate' } },
    { name: 'Done', statusCategory: { key: 'done' } },
  ])
  const r = await run('jira', 'statuses', JIRA)
  assert.deepStrictEqual(r.options.map((o) => o.id), ['In Progress', 'In Review', 'Done'])
  assert.strictEqual(r.suggested, 'In Review')
})

test('jira statuses suggest done when there is no review status', async (t) => {
  stubFetch(t, [{ name: 'In Progress', statusCategory: { key: 'indeterminate' } }, { name: 'Closed', statusCategory: { key: 'done' } }])
  const r = await run('jira', 'statuses', JIRA)
  assert.strictEqual(r.suggested, 'Closed')
})

test('jira complete takes the transition to the chosen status', async (t) => {
  const calls = stubFetch(t, { transitions: [{ id: '21', to: { name: 'In Progress' } }, { id: '31', to: { name: 'In Review' } }] }, null)
  const r = await run('jira', 'complete', JIRA, '10', 'in review')
  assert.deepStrictEqual(r, { ok: true, status: 'In Review' })
  assert.strictEqual(calls[1].method, 'POST')
  assert.match(calls[1].url, /\/rest\/api\/3\/issue\/10\/transitions$/)
  assert.deepStrictEqual(calls[1].body, { transition: { id: '31' } })
})

test('jira complete without a matching transition is notransition and posts nothing', async (t) => {
  const calls = stubFetch(t, { transitions: [{ id: '41', to: { name: 'Done', statusCategory: { key: 'done' } } }] })
  const r = await run('jira', 'complete', JIRA, '10', 'In Review')
  assert.strictEqual(r.error, 'notransition')
  assert.strictEqual(calls.filter((c) => c.method === 'POST').length, 0)
})

test('jira 400 on transition is invalid', async (t) => {
  stubFetch(t, { transitions: [{ id: '31', to: { name: 'In Review' } }] }, { __status: 400, body: { errors: { resolution: 'required' } } })
  const r = await run('jira', 'complete', JIRA, '10', 'In Review')
  assert.strictEqual(r.error, 'invalid')
})

/* ---------- Fixes from the final review ---------- */

test('jira complete on an issue already at the chosen status succeeds without a transition', async (t) => {
  const calls = stubFetch(t, { transitions: [{ id: '41', to: { name: 'Done' } }] }, { fields: { status: { name: 'In Review' } } })
  const r = await run('jira', 'complete', JIRA, '10', 'in review')
  assert.deepStrictEqual(r, { ok: true, status: 'In Review' })
  assert.strictEqual(calls.filter((c) => c.method === 'POST').length, 0)
})

test('ftrack permission error while syncing is not reported as a refused change', async (t) => {
  stubFetch(t, { exception: 'PermissionError', content: 'Permission denied: cannot read Task' })
  const r = await run('ftrack', 'sync', FTRACK)
  assert.strictEqual(r.ok, false)
  assert.notStrictEqual(r.error, 'forbidden')
})

test('ftrack 403 on the update is forbidden', async (t) => {
  stubFetch(t, { __status: 403, body: { exception: 'PermissionError' } })
  const r = await run('ftrack', 'complete', FTRACK, 't9', 'f2')
  assert.strictEqual(r.error, 'forbidden')
})

test('ftrack update that worked still succeeds when the name lookup fails', async (t) => {
  stubFetch(t, [{ action: 'update', data: {} }], { __status: 500, body: {} })
  const r = await run('ftrack', 'complete', FTRACK, 't9', 'f2')
  assert.deepStrictEqual(r, { ok: true, status: '' })
})
