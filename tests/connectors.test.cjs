const test = require('node:test')
const assert = require('node:assert')
const { run } = require('../electron/connectors.cjs')

/** Answer each fetch with the next body in order, and remember the URLs asked for. */
function stubFetch(t, ...bodies) {
  const urls = []
  const real = global.fetch
  global.fetch = async (url, opts) => {
    urls.push({ url: String(url), body: opts && opts.body })
    const body = bodies.shift()
    return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) }
  }
  t.after(() => { global.fetch = real })
  return urls
}

test('jira sync sends the status and keeps the issue key', async (t) => {
  const urls = stubFetch(t, { issues: [{ id: '10', key: 'FX-1', fields: { summary: 'Fire', duedate: null, priority: { name: 'High' }, status: { name: 'In Progress' } } }], isLast: true })
  const r = await run('jira', 'sync', { site: 'studio.atlassian.net', email: 'a@b.c', token: 'x' })
  assert.strictEqual(r.ok, true)
  assert.strictEqual(r.tasks[0].status, 'In Progress')
  assert.strictEqual(r.tasks[0].key, 'FX-1')
  assert.ok(new URL(urls[0].url).searchParams.get('fields').split(',').includes('status'))
})

test('kitsu sync puts the status in status, not key', async (t) => {
  stubFetch(t, { access_token: 't' }, [{ id: 'k1', task_status_short_name: 'wip', entity_name: 'sh010', sequence_name: 'sq01', task_type_name: 'FX' }])
  const r = await run('kitsu', 'sync', { server: 'https://kitsu.studio.com', email: 'a@b.c', password: 'x' })
  assert.strictEqual(r.ok, true)
  assert.strictEqual(r.tasks[0].status, 'WIP')
  assert.strictEqual(r.tasks[0].key, undefined)
})

test('ftrack sync puts the status in status, not key', async (t) => {
  stubFetch(t, [{ data: [{ id: 'f1', name: 'FX', parent: { name: 'sh010' }, status: { name: 'In progress' }, end_date: null }] }])
  const r = await run('ftrack', 'sync', { server: 'https://studio.ftrackapp.com', user: 'me', key: 'x' })
  assert.strictEqual(r.ok, true)
  assert.strictEqual(r.tasks[0].status, 'In progress')
  assert.strictEqual(r.tasks[0].key, undefined)
})

test('linear sync sends the workflow state', async (t) => {
  const urls = stubFetch(t, { data: { viewer: { assignedIssues: { nodes: [{ id: 'l1', identifier: 'ENG-4', title: 'Shader', dueDate: null, priority: 2, url: 'https://linear.app/x', state: { name: 'In Review' } }] } } } })
  const r = await run('linear', 'sync', { key: 'lin_api_x' })
  assert.strictEqual(r.ok, true)
  assert.strictEqual(r.tasks[0].status, 'In Review')
  assert.strictEqual(r.tasks[0].key, 'ENG-4')
  assert.match(urls[0].body, /state\s*\{\s*name\s*\}/)
})
