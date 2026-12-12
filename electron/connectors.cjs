// Talks to the services a user connects. Runs in the main process so secrets
// never reach the page and requests are not subject to browser CORS rules.
// Every function resolves to { ok: true, ... } or { ok: false, error } where
// error is one of: auth, notfound, network, format, server, unsupported.

const TIMEOUT = 20000

class ConnError extends Error {
  constructor(code, detail) {
    super(detail || code)
    this.code = code
  }
}

const trimSlash = (u) => String(u || '').trim().replace(/\/+$/, '')

function normalizeUrl(u) {
  let s = String(u || '').trim()
  if (/^webcals?:\/\//i.test(s)) s = s.replace(/^webcals?:\/\//i, 'https://')
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s
  try {
    return new URL(s).toString()
  } catch {
    throw new ConnError('format', 'Not a web address')
  }
}

async function request(url, opts = {}) {
  let res
  try {
    res = await fetch(url, { ...opts, signal: AbortSignal.timeout(TIMEOUT), redirect: 'follow' })
  } catch (e) {
    throw new ConnError('network', e && e.message)
  }
  if (res.status === 401 || res.status === 403) throw new ConnError('auth', `HTTP ${res.status}`)
  if (res.status === 404) throw new ConnError('notfound', 'HTTP 404')
  if (!res.ok) throw new ConnError('server', `HTTP ${res.status}`)
  return res
}

async function json(url, opts) {
  const res = await request(url, opts)
  try {
    return await res.json()
  } catch {
    throw new ConnError('format', 'Response was not JSON')
  }
}

/** When changing something, a 403 means "you're not allowed", not "your sign-in is wrong". */
const forbiddenOn403 = (e) => (e instanceof ConnError && e.code === 'auth' && /403/.test(e.message) ? new ConnError('forbidden', e.message) : e)

const dayOnly = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null)
const timeOf = (v) => (typeof v === 'string' && /T\d{2}:\d{2}/.test(v) ? v.slice(11, 16) : null)

/* ---------- Calendar feeds (Google, Outlook, iCloud, any ICS) ---------- */

async function fetchIcs(secret) {
  const res = await request(normalizeUrl(secret.url), { headers: { Accept: 'text/calendar, */*' } })
  const text = await res.text()
  if (!/BEGIN:VCALENDAR/i.test(text)) throw new ConnError('format', 'Not an iCalendar file')
  return text
}

const ics = {
  async connect(secret) {
    const text = await fetchIcs(secret)
    const m = text.match(/^X-WR-CALNAME:(.+)$/im)
    return { account: m ? m[1].trim() : '' }
  },
  async sync(secret) {
    return { kind: 'ics', text: await fetchIcs(secret) }
  },
}

/* ---------- Todoist (API token) ---------- */

const TODOIST = 'https://api.todoist.com/api/v1'
const todoistHeaders = (s) => ({ Authorization: `Bearer ${String(s.token).trim()}` })

const todoist = {
  async connect(s) {
    await json(`${TODOIST}/tasks?limit=1`, { headers: todoistHeaders(s) })
    return { account: '' }
  },
  async sync(s) {
    const out = []
    let cursor = null
    for (let page = 0; page < 20; page++) {
      const q = new URLSearchParams({ limit: '200' })
      if (cursor) q.set('cursor', cursor)
      const body = await json(`${TODOIST}/tasks?${q}`, { headers: todoistHeaders(s) })
      const list = Array.isArray(body) ? body : body.results || []
      for (const t of list) {
        const due = t.due && (t.due.datetime || t.due.date)
        out.push({
          extId: String(t.id),
          title: t.content,
          due: dayOnly(due),
          time: timeOf(due),
          priority: Math.max(0, Math.min(3, (t.priority || 1) - 1)),
          url: `https://app.todoist.com/app/task/${t.id}`,
        })
      }
      cursor = Array.isArray(body) ? null : body.next_cursor
      if (!cursor) break
    }
    return { kind: 'tasks', tasks: out }
  },
  async complete(s, extId) {
    await request(`${TODOIST}/tasks/${encodeURIComponent(extId)}/close`, { method: 'POST', headers: todoistHeaders(s) })
    return {}
  },
}

/* ---------- Linear (personal API key) ---------- */

async function linearQuery(s, query, variables) {
  const body = await json('https://api.linear.app/graphql', {
    method: 'POST',
    headers: { Authorization: String(s.key).trim(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  })
  if (body.errors && body.errors.length) {
    const msg = body.errors.map((e) => e.message).join('; ')
    throw new ConnError(/auth/i.test(msg) ? 'auth' : 'server', msg)
  }
  return body.data
}

const LINEAR_PRIORITY = { 0: 0, 1: 3, 2: 2, 3: 1, 4: 0 }

const linear = {
  async connect(s) {
    const d = await linearQuery(s, '{ viewer { name organization { name } } }')
    return { account: [d.viewer.name, d.viewer.organization && d.viewer.organization.name].filter(Boolean).join(' · ') }
  },
  async sync(s) {
    const d = await linearQuery(
      s,
      `{ viewer { assignedIssues(first: 150, filter: { state: { type: { nin: ["completed", "canceled"] } } }) {
          nodes { id identifier title dueDate priority url state { name } } } } }`,
    )
    return {
      kind: 'tasks',
      tasks: d.viewer.assignedIssues.nodes.map((i) => ({
        extId: i.id, key: i.identifier, title: i.title, due: dayOnly(i.dueDate), time: null,
        priority: LINEAR_PRIORITY[i.priority] ?? 0, url: i.url, status: (i.state && i.state.name) || undefined,
      })),
    }
  },
  async complete(s, extId) {
    const d = await linearQuery(
      s,
      'query($id: String!) { issue(id: $id) { team { states(filter: { type: { eq: "completed" } }) { nodes { id position } } } } }',
      { id: extId },
    )
    const states = (d.issue && d.issue.team.states.nodes) || []
    if (!states.length) throw new ConnError('server', 'No completed state')
    states.sort((a, b) => a.position - b.position)
    const r = await linearQuery(s, 'mutation($id: String!, $state: String!) { issueUpdate(id: $id, input: { stateId: $state }) { success } }', { id: extId, state: states[0].id })
    if (!r.issueUpdate.success) throw new ConnError('server', 'Update refused')
    return {}
  },
}

/* ---------- Jira Cloud (email + API token) ---------- */

const jiraSite = (s) => {
  let site = trimSlash(s.site)
  if (!/^https?:\/\//i.test(site)) site = 'https://' + site
  return site
}
const jiraHeaders = (s) => ({
  Authorization: 'Basic ' + Buffer.from(`${String(s.email).trim()}:${String(s.token).trim()}`).toString('base64'),
  Accept: 'application/json',
})
const JIRA_PRIORITY = { highest: 3, high: 2, medium: 1 }

const jira = {
  async connect(s) {
    const me = await json(`${jiraSite(s)}/rest/api/3/myself`, { headers: jiraHeaders(s) })
    return { account: me.displayName || me.emailAddress || '' }
  },
  async sync(s) {
    const site = jiraSite(s)
    const out = []
    let token = null
    for (let page = 0; page < 10; page++) {
      const q = new URLSearchParams({
        jql: 'assignee = currentUser() AND statusCategory != Done ORDER BY duedate ASC',
        fields: 'summary,duedate,priority,status',
        maxResults: '100',
      })
      if (token) q.set('nextPageToken', token)
      const body = await json(`${site}/rest/api/3/search/jql?${q}`, { headers: jiraHeaders(s) })
      for (const i of body.issues || []) {
        out.push({
          extId: String(i.id), key: i.key, title: i.fields.summary, due: dayOnly(i.fields.duedate), time: null,
          priority: JIRA_PRIORITY[String((i.fields.priority && i.fields.priority.name) || '').toLowerCase()] ?? 0,
          url: `${site}/browse/${i.key}`, status: (i.fields.status && i.fields.status.name) || undefined,
        })
      }
      token = body.nextPageToken
      if (!token || body.isLast) break
    }
    return { kind: 'tasks', tasks: out }
  },
  /** Status names a hand-in can lead to. Workflows differ per project, so names are matched against each issue's transitions on tick. */
  async statuses(s) {
    const list = await json(`${jiraSite(s)}/rest/api/3/status`, { headers: jiraHeaders(s) })
    const seen = new Set()
    const options = []
    for (const x of Array.isArray(list) ? list : []) {
      const cat = x.statusCategory && x.statusCategory.key
      if ((cat !== 'indeterminate' && cat !== 'done') || !x.name || seen.has(x.name.toLowerCase())) continue
      seen.add(x.name.toLowerCase())
      options.push({ id: x.name, name: x.name, done: cat === 'done' })
    }
    const suggested = options.find((o) => /review/i.test(o.name)) || options.find((o) => o.done)
    return { options: options.map(({ id, name }) => ({ id, name })), suggested: suggested ? suggested.id : null }
  },
  /** Move the issue through the transition that leads to `choice`. Never falls back to another status. */
  async complete(s, extId, choice) {
    const url = `${jiraSite(s)}/rest/api/3/issue/${encodeURIComponent(extId)}/transitions`
    const body = await json(url, { headers: jiraHeaders(s) })
    const want = String(choice || '').toLowerCase()
    const tr = (body.transitions || []).find((x) => x.to && String(x.to.name).toLowerCase() === want)
    if (!tr) {
      // Already there (moved in Jira by hand)? Workflows rarely have a step to the same status.
      const issue = await json(`${jiraSite(s)}/rest/api/3/issue/${encodeURIComponent(extId)}?fields=status`, { headers: jiraHeaders(s) })
      const now = issue && issue.fields && issue.fields.status && issue.fields.status.name
      if (now && String(now).toLowerCase() === want) return { status: now }
      throw new ConnError('notransition', `No transition to ${choice}`)
    }
    try {
      await request(url, { method: 'POST', headers: { ...jiraHeaders(s), 'Content-Type': 'application/json' }, body: JSON.stringify({ transition: { id: tr.id } }) })
    } catch (e) {
      if (e instanceof ConnError && /HTTP 400/.test(e.message)) throw new ConnError('invalid', e.message)
      throw forbiddenOn403(e)
    }
    return { status: tr.to.name }
  },
}

/* ---------- Kitsu (server + email + password) ---------- */

const kitsuApi = (s) => trimSlash(s.server).replace(/\/api$/i, '') + '/api'

async function kitsuLogin(s) {
  const body = await json(`${kitsuApi(s)}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: String(s.email).trim(), password: s.password }),
  })
  if (!body.access_token) throw new ConnError('auth', 'No token')
  return body
}

const kitsu = {
  async connect(s) {
    const b = await kitsuLogin(s)
    return { account: (b.user && (b.user.full_name || b.user.email)) || '' }
  },
  async sync(s) {
    const { access_token } = await kitsuLogin(s)
    const list = await json(`${kitsuApi(s)}/data/user/tasks`, { headers: { Authorization: `Bearer ${access_token}` } })
    const web = kitsuApi(s).replace(/\/api$/, '')
    return {
      kind: 'tasks',
      tasks: (Array.isArray(list) ? list : []).map((t) => ({
        extId: String(t.id),
        status: t.task_status_short_name ? String(t.task_status_short_name).toUpperCase() : undefined,
        title: [[t.sequence_name, t.entity_name].filter(Boolean).join('_'), t.task_type_name].filter(Boolean).join(' · '),
        due: dayOnly(t.due_date), time: null, priority: Math.min(3, Number(t.priority) || 0),
        url: `${web}/todos`,
      })),
    }
  },
  /** Statuses the artist may set themselves (Kitsu's is_artist_allowed); WFA is suggested. */
  async statuses(s) {
    const { access_token } = await kitsuLogin(s)
    const list = await json(`${kitsuApi(s)}/data/task-status`, { headers: { Authorization: `Bearer ${access_token}` } })
    const allowed = (Array.isArray(list) ? list : []).filter((x) => x.is_artist_allowed)
    const suggested = allowed.find((x) => String(x.short_name).toLowerCase() === 'wfa') || allowed.find((x) => /review|approv/i.test(x.name))
    return { options: allowed.map((x) => ({ id: String(x.id), name: x.name })), suggested: suggested ? String(suggested.id) : null }
  },
  /** A comment that carries the new status. Returns the short name, the form sync reports. */
  async complete(s, extId, choice) {
    const { access_token } = await kitsuLogin(s)
    const headers = { Authorization: `Bearer ${access_token}` }
    const list = await json(`${kitsuApi(s)}/data/task-status`, { headers })
    const st = (Array.isArray(list) ? list : []).find((x) => String(x.id) === String(choice))
    if (!st) throw new ConnError('notfound', 'Unknown status')
    try {
      await request(`${kitsuApi(s)}/actions/tasks/${encodeURIComponent(extId)}/comment`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ task_status_id: st.id, comment: '' }),
      })
    } catch (e) {
      throw forbiddenOn403(e)
    }
    return { status: String(st.short_name || st.name).toUpperCase() }
  },
}

/* ---------- ftrack (server + username + API key) ---------- */

/** `write`: a permission error means "not allowed to change this" (forbidden). On reads it's a server problem. */
async function ftrackCall(s, operations, { write = false } = {}) {
  const body = await json(`${trimSlash(s.server)}/api`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'ftrack-user': String(s.user).trim(), 'ftrack-api-key': String(s.key).trim() },
    body: JSON.stringify(operations),
  })
  if (!Array.isArray(body)) {
    const msg = String((body && (body.content || body.exception)) || 'Unexpected response')
    const permission = /permission/i.test(msg) || (body && body.exception === 'PermissionError')
    const code = permission ? (write ? 'forbidden' : 'server') : /auth|key|credential/i.test(msg) ? 'auth' : 'server'
    throw new ConnError(code, msg)
  }
  return body
}

async function ftrackQuery(s, expression) {
  return (await ftrackCall(s, [{ action: 'query', expression }]))[0].data || []
}

const quote = (v) => JSON.stringify(String(v).trim())

const ftrack = {
  async connect(s) {
    const users = await ftrackQuery(s, `select first_name, last_name from User where username is ${quote(s.user)}`)
    if (!users.length) throw new ConnError('auth', 'User not found')
    return { account: [users[0].first_name, users[0].last_name].filter(Boolean).join(' ') }
  },
  async sync(s) {
    const rows = await ftrackQuery(
      s,
      `select id, name, end_date, parent.name, status.name from Task where assignments any (resource.username is ${quote(s.user)}) and status.state.short != "DONE"`,
    )
    return {
      kind: 'tasks',
      tasks: rows.map((t) => {
        const end = t.end_date && (t.end_date.value || t.end_date)
        return {
          extId: String(t.id), status: (t.status && t.status.name) || undefined, title: [t.parent && t.parent.name, t.name].filter(Boolean).join(' · '),
          due: dayOnly(end), time: null, priority: 0, url: trimSlash(s.server),
        }
      }),
    }
  },
  async statuses(s) {
    const rows = await ftrackQuery(s, 'select id, name from Status')
    const suggested = rows.find((x) => /review/i.test(x.name))
    return { options: rows.map((x) => ({ id: String(x.id), name: x.name })), suggested: suggested ? String(suggested.id) : null }
  },
  async complete(s, extId, choice) {
    try {
      await ftrackCall(s, [{ action: 'update', entity_type: 'Task', entity_key: [String(extId)], entity_data: { status_id: choice } }], { write: true })
    } catch (e) {
      throw forbiddenOn403(e)
    }
    // The change is made; a failed name lookup mustn't turn it into an error. The page falls back to the picked name.
    try {
      const rows = await ftrackQuery(s, `select name from Status where id is ${quote(choice)}`)
      return { status: (rows[0] && rows[0].name) || '' }
    } catch {
      return { status: '' }
    }
  },
}

const PROVIDERS = { google: ics, outlook: ics, icloud: ics, ics, todoist, linear, jira, kitsu, ftrack }

async function run(provider, action, secret, ...args) {
  const p = PROVIDERS[provider]
  if (!p || !p[action]) return { ok: false, error: 'unsupported' }
  try {
    return { ok: true, ...(await p[action](secret, ...args)) }
  } catch (e) {
    return { ok: false, error: e instanceof ConnError ? e.code : 'network', detail: String((e && e.message) || e).slice(0, 200) }
  }
}

module.exports = { run, normalizeUrl }
