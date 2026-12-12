// Google Calendar, two-way, through Google's sign-in for desktop apps:
// the system browser opens Google's consent page, Google redirects to a
// one-off server on 127.0.0.1, and the code is exchanged with PKCE.
// Only the refresh token is stored (encrypted, by main.cjs).

const http = require('node:http')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

// Overridable only so the flow can be tested against a local mock.
const AUTH_URL = process.env.DAILIES_GOOGLE_AUTH_URL || 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN_URL = process.env.DAILIES_GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token'
const API = process.env.DAILIES_GOOGLE_API || 'https://www.googleapis.com/calendar/v3'
const SCOPES = {
  calendar: ['openid', 'email', 'https://www.googleapis.com/auth/calendar.calendarlist.readonly', 'https://www.googleapis.com/auth/calendar.events'],
  // drive.file: only files Daykey creates (attachments, backups), never the rest of the Drive.
  drive: ['openid', 'email', 'https://www.googleapis.com/auth/drive.file'],
}
const PRODUCT = { calendar: 'Google Calendar', drive: 'Google Drive' }
const SIGN_IN_TIMEOUT = 5 * 60 * 1000
const DAY = 86400000

class GError extends Error {
  constructor(code, detail) {
    super(detail || code)
    this.code = code
  }
}

/** The OAuth client: env vars, a bundled electron/google-oauth.json, or one in the data folder.
 *  The JSON may be exactly what Google Cloud Console downloads ({ "installed": {...} }). */
function loadClient(userData) {
  if (process.env.DAILIES_GOOGLE_CLIENT_ID) {
    return { id: process.env.DAILIES_GOOGLE_CLIENT_ID, secret: process.env.DAILIES_GOOGLE_CLIENT_SECRET || '' }
  }
  const dirs = [__dirname, userData]
  // Daykey was called Dailies: the key may sit in the other name's data folder.
  if (!process.env.DAILIES_USER_DATA) dirs.push(path.join(path.dirname(userData), 'Daykey'), path.join(path.dirname(userData), 'dailies'))
  for (const file of dirs.map((d) => path.join(d, 'google-oauth.json'))) {
    try {
      const j = JSON.parse(fs.readFileSync(file, 'utf8'))
      const c = j.installed || j.web || j
      if (c.client_id) return { id: c.client_id, secret: c.client_secret || '' }
    } catch {
      /* not there */
    }
  }
  return null
}

const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

async function post(url, form) {
  let res
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(form),
      signal: AbortSignal.timeout(20000),
    })
  } catch (e) {
    throw new GError('network', e && e.message)
  }
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new GError(body.error === 'invalid_grant' || res.status === 401 ? 'auth' : 'server', body.error_description || body.error || `HTTP ${res.status}`)
  return body
}

let pending = null

const DONE_PAGE = (ok, product) => `<!doctype html><meta charset="utf-8"><title>Daykey</title>
<body style="margin:0;height:100vh;display:grid;place-items:center;background:#0f1012;color:#e6e7ea;font:15px 'Segoe UI',system-ui,sans-serif">
<div style="text-align:center"><p style="font-size:18px;font-weight:600;margin:0 0 8px">${ok ? `${product} is connected` : 'Google sign-in didn’t finish'}</p>
<p style="color:#a3a6ad;margin:0">${ok ? 'You can close this tab and go back to Daykey.' : 'Close this tab and try again from Daykey.'}</p></div></body>`

/** Opens Google's consent page and resolves with the account's tokens. */
async function signIn(client, openUrl, kind = 'calendar') {
  if (pending) pending.cancel()
  const verifier = b64url(crypto.randomBytes(48))
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest())
  const state = b64url(crypto.randomBytes(16))
  const server = http.createServer()
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const redirect = `http://127.0.0.1:${server.address().port}`

  const code = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new GError('timeout')), SIGN_IN_TIMEOUT)
    pending = { cancel: () => reject(new GError('cancelled')) }
    server.on('request', (req, res) => {
      const u = new URL(req.url, redirect)
      if (u.pathname !== '/' || (!u.searchParams.has('code') && !u.searchParams.has('error'))) {
        res.writeHead(404).end()
        return
      }
      const ok = u.searchParams.get('state') === state && u.searchParams.has('code')
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(DONE_PAGE(ok, PRODUCT[kind]))
      clearTimeout(timer)
      if (u.searchParams.get('state') !== state) reject(new GError('auth', 'State mismatch'))
      else if (u.searchParams.get('error')) reject(new GError(u.searchParams.get('error') === 'access_denied' ? 'denied' : 'auth', u.searchParams.get('error')))
      else resolve(u.searchParams.get('code'))
    })
  })

  code.catch(() => {}) // handled where it's awaited; avoids an unhandled rejection if opening fails first

  try {
    const q = new URLSearchParams({
      client_id: client.id,
      redirect_uri: redirect,
      response_type: 'code',
      scope: SCOPES[kind].join(' '),
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state,
      access_type: 'offline',
      prompt: 'consent',
    })
    await openUrl(`${AUTH_URL}?${q}`)
    const tokens = await post(TOKEN_URL, {
      code: await code,
      client_id: client.id,
      client_secret: client.secret,
      redirect_uri: redirect,
      grant_type: 'authorization_code',
      code_verifier: verifier,
    })
    if (!tokens.refresh_token) throw new GError('auth', 'No refresh token')
    let email = ''
    try {
      email = JSON.parse(Buffer.from(String(tokens.id_token).split('.')[1], 'base64').toString('utf8')).email || ''
    } catch {
      /* the account name is cosmetic */
    }
    return { secret: { refresh_token: tokens.refresh_token, email }, access: { token: tokens.access_token, exp: Date.now() + (tokens.expires_in || 3600) * 1000 } }
  } finally {
    pending = null
    server.close()
  }
}

function cancel() {
  if (pending) pending.cancel()
}

/* ---------- Calendar API ---------- */

const access = new Map() // connection id -> { token, exp }

async function token(id, secret, client, force) {
  const a = access.get(id)
  if (!force && a && a.exp - Date.now() > 60000) return a.token
  const t = await post(TOKEN_URL, { client_id: client.id, client_secret: client.secret, refresh_token: secret.refresh_token, grant_type: 'refresh_token' })
  access.set(id, { token: t.access_token, exp: Date.now() + (t.expires_in || 3600) * 1000 })
  return t.access_token
}

async function api(ctx, method, p, body, retried) {
  const t = await token(ctx.id, ctx.secret, ctx.client, retried)
  let res
  try {
    res = await fetch(API + p, {
      method,
      headers: { Authorization: `Bearer ${t}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20000),
    })
  } catch (e) {
    throw new GError('network', e && e.message)
  }
  if (res.status === 401 && !retried) return api(ctx, method, p, body, true)
  if (method === 'DELETE' && (res.status === 404 || res.status === 410)) return {}
  if (res.status === 401) throw new GError('auth', 'HTTP 401')
  if (res.status === 403) throw new GError('forbidden', 'HTTP 403')
  if (res.status === 404) throw new GError('notfound', 'HTTP 404')
  if (!res.ok) throw new GError('server', `HTTP ${res.status}`)
  if (res.status === 204) return {}
  return res.json().catch(() => ({}))
}

const localMidnight = (ymd) => {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(y, m - 1, d).toISOString()
}

function normalize(e, cal) {
  const allDay = !!(e.start && e.start.date)
  const start = allDay ? localMidnight(e.start.date) : new Date(e.start.dateTime).toISOString()
  const end = allDay ? localMidnight(e.end.date) : new Date((e.end && e.end.dateTime) || e.start.dateTime).toISOString()
  const entry = e.conferenceData && (e.conferenceData.entryPoints || []).find((x) => x.entryPointType === 'video')
  const own = !e.organizer || e.organizer.self || e.guestsCanModify
  return {
    ref: e.id,
    cal: cal.id,
    calName: cal.name,
    title: e.summary || '(No title)',
    start,
    end,
    allDay,
    location: e.location || '',
    link: e.hangoutLink || (entry && entry.uri) || '',
    editable: !!(cal.writable && own && !e.locked),
    recurring: !!e.recurringEventId,
  }
}

async function sync(ctx) {
  const cals = []
  let pageToken
  for (let i = 0; i < 5; i++) {
    const q = new URLSearchParams({ maxResults: '250' })
    if (pageToken) q.set('pageToken', pageToken)
    const list = await api(ctx, 'GET', `/users/me/calendarList?${q}`)
    for (const c of list.items || []) {
      if (c.deleted || c.hidden) continue
      cals.push({ id: c.id, name: c.summaryOverride || c.summary || c.id, primary: !!c.primary, selected: !!(c.selected || c.primary), writable: c.accessRole === 'owner' || c.accessRole === 'writer' })
    }
    pageToken = list.nextPageToken
    if (!pageToken) break
  }
  const now = Date.now()
  const events = []
  for (const cal of cals.filter((c) => c.selected)) {
    let pt
    for (let i = 0; i < 5; i++) {
      const q = new URLSearchParams({
        singleEvents: 'true',
        orderBy: 'startTime',
        maxResults: '2500',
        timeMin: new Date(now - 35 * DAY).toISOString(),
        timeMax: new Date(now + 180 * DAY).toISOString(),
      })
      if (pt) q.set('pageToken', pt)
      const page = await api(ctx, 'GET', `/calendars/${encodeURIComponent(cal.id)}/events?${q}`)
      for (const e of page.items || []) {
        if (e.status === 'cancelled' || !e.start || e.eventType === 'workingLocation') continue
        events.push(normalize(e, cal))
      }
      pt = page.nextPageToken
      if (!pt) break
    }
  }
  return { kind: 'events', events, calendars: cals.map(({ id, name, primary, writable, selected }) => ({ id, name, primary, writable, selected })) }
}

async function mutate(ctx, op) {
  const cal = { id: op.calendarId, name: op.calendarName || '', writable: true }
  const base = `/calendars/${encodeURIComponent(op.calendarId)}/events`
  if (op.type === 'delete') {
    await api(ctx, 'DELETE', `${base}/${encodeURIComponent(op.eventId)}`)
    return {}
  }
  if (op.type === 'insert') return { event: normalize(await api(ctx, 'POST', base, op.body), cal) }
  if (op.type === 'patch') return { event: normalize(await api(ctx, 'PATCH', `${base}/${encodeURIComponent(op.eventId)}`, op.body), cal) }
  throw new GError('unsupported')
}

async function run(fn) {
  try {
    return { ok: true, ...(await fn()) }
  } catch (e) {
    return { ok: false, error: e instanceof GError ? e.code : 'network', detail: String((e && e.message) || e).slice(0, 200) }
  }
}

function forget(id) {
  access.delete(id)
}

module.exports = { loadClient, signIn, cancel, sync, mutate, run, forget, token, GError }
