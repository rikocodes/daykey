// Cloud storage for attachments and backups: Google Drive and MEGA.
// Files go in a "Daykey" folder (one subfolder per project), backups in "Daykey/Backups".
// Every provider exposes the same few calls, so main.cjs doesn't care which one it talks to.

const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { Readable, Transform } = require('node:stream')
const google = require('./google.cjs')

const { GError } = google
const ROOT = 'Daykey'
const BACKUPS = 'Backups'
const KEEP_BACKUPS = 10
const BACKUP_NAME = /^(Daykey|Dailies) backup \d{4}-\d\d-\d\d \d\d\.\d\d(\.\d\d)?\.json$/

/** Windows and both clouds dislike some characters in folder names. */
const safeName = (s) => String(s || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Untitled'

/** Counts bytes as they stream past, for upload and download progress. */
function meter(total, onProgress) {
  let sent = 0
  let last = 0
  return new Transform({
    transform(chunk, _enc, cb) {
      sent += chunk.length
      const now = Date.now()
      if (onProgress && (now - last > 120 || sent === total)) {
        last = now
        onProgress(sent, total)
      }
      cb(null, chunk)
    },
  })
}

/* ---------- Google Drive ---------- */

const DRIVE = process.env.DAILIES_DRIVE_API || 'https://www.googleapis.com/drive/v3'
const UPLOAD = process.env.DAILIES_DRIVE_UPLOAD || 'https://www.googleapis.com/upload/drive/v3'
const FOLDER = 'application/vnd.google-apps.folder'
const folderCache = new Map() // `${connId}/${path}` -> folder id

async function driveFetch(ctx, url, init = {}, retried) {
  const t = await google.token(ctx.id, ctx.secret, ctx.client, retried)
  let res
  try {
    res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${t}`, ...(init.headers || {}) }, signal: init.signal || AbortSignal.timeout(30000) })
  } catch (e) {
    throw new GError('network', e && e.message)
  }
  if (res.status === 401 && !retried && !init.body) return driveFetch(ctx, url, init, true)
  if (res.status === 401) throw new GError('auth', 'HTTP 401')
  if (res.status === 403) {
    const body = await res.json().catch(() => ({}))
    const reason = body.error && body.error.errors && body.error.errors[0] && body.error.errors[0].reason
    if (reason === 'storageQuotaExceeded') throw new GError('full', 'Drive is full')
    if (reason === 'accessNotConfigured' || /has not been used|is disabled/i.test((body.error && body.error.message) || '')) throw new GError('apioff', 'Drive API is off')
    throw new GError('forbidden', 'HTTP 403')
  }
  if (res.status === 404) throw new GError('notfound', 'HTTP 404')
  if (!res.ok && res.status !== 308) throw new GError('server', `HTTP ${res.status}`)
  return res
}
const driveJson = async (ctx, url, init) => (await driveFetch(ctx, url, init)).json().catch(() => ({}))
const q = (s) => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`

async function driveFolder(ctx, parts) {
  let parent = 'root'
  let key = ctx.id
  for (const raw of parts) {
    const name = safeName(raw)
    key += '/' + name
    if (folderCache.has(key)) {
      parent = folderCache.get(key)
      continue
    }
    const query = `name = ${q(name)} and mimeType = '${FOLDER}' and ${q(parent)} in parents and trashed = false`
    const found = await driveJson(ctx, `${DRIVE}/files?${new URLSearchParams({ q: query, fields: 'files(id)', pageSize: '1' })}`)
    let id = found.files && found.files[0] && found.files[0].id
    if (!id) {
      const made = await driveJson(ctx, `${DRIVE}/files?fields=id`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, mimeType: FOLDER, parents: [parent] }),
      })
      id = made.id
    }
    if (!id) throw new GError('server', 'No folder id')
    folderCache.set(key, id)
    parent = id
  }
  return parent
}

async function driveUpload(ctx, { name, size, mime, folder, body, onProgress }) {
  const parent = await driveFolder(ctx, folder)
  const start = await driveFetch(ctx, `${UPLOAD}/files?uploadType=resumable&fields=id,name,size,webViewLink`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(size) },
    body: JSON.stringify({ name, parents: [parent] }),
  })
  const location = start.headers.get('location')
  if (!location) throw new GError('server', 'No upload address')
  let res
  try {
    res = await fetch(location, {
      method: 'PUT',
      headers: { 'Content-Type': mime, 'Content-Length': String(size) },
      body: Readable.toWeb(body().pipe(meter(size, onProgress))),
      duplex: 'half',
      signal: AbortSignal.timeout(6 * 60 * 60 * 1000),
    })
  } catch (e) {
    throw new GError('network', e && e.message)
  }
  if (res.status === 403) throw new GError('full', 'HTTP 403')
  if (!res.ok) throw new GError('server', `HTTP ${res.status}`)
  const f = await res.json()
  return { ref: f.id, name: f.name || name, size: Number(f.size) || size, url: f.webViewLink || `https://drive.google.com/file/d/${f.id}/view` }
}

const drive = {
  async info(ctx) {
    const a = await driveJson(ctx, `${DRIVE}/about?fields=${encodeURIComponent('user(emailAddress),storageQuota(limit,usage)')}`)
    const sq = a.storageQuota || {}
    return { used: Number(sq.usage) || 0, total: Number(sq.limit) || 0, account: (a.user && a.user.emailAddress) || '' }
  },
  upload: driveUpload,
  async open(ctx, ref, _name, { openExternal }) {
    const f = await driveJson(ctx, `${DRIVE}/files/${encodeURIComponent(ref)}?fields=webViewLink,trashed`)
    if (f.trashed) throw new GError('notfound', 'In the bin')
    await openExternal(f.webViewLink || `https://drive.google.com/file/d/${ref}/view`)
  },
  async listBackups(ctx) {
    const parent = await driveFolder(ctx, [ROOT, BACKUPS])
    const r = await driveJson(ctx, `${DRIVE}/files?${new URLSearchParams({ q: `${q(parent)} in parents and trashed = false`, orderBy: 'createdTime desc', fields: 'files(id,name,size,createdTime)', pageSize: '100' })}`)
    return (r.files || []).filter((f) => BACKUP_NAME.test(f.name)).map((f) => ({ ref: f.id, name: f.name, size: Number(f.size) || 0, createdAt: f.createdTime }))
  },
  async read(ctx, ref) {
    const res = await driveFetch(ctx, `${DRIVE}/files/${encodeURIComponent(ref)}?alt=media`)
    return Buffer.from(await res.arrayBuffer())
  },
  async remove(ctx, ref) {
    await driveFetch(ctx, `${DRIVE}/files/${encodeURIComponent(ref)}`, { method: 'DELETE' }).catch((e) => {
      if (e.code !== 'notfound') throw e
    })
  },
}

/* ---------- MEGA ---------- */

// megajs is only loaded when a MEGA account is used.
let megajs = null
const mega_ = () => (megajs = megajs || require('megajs'))
const sessions = new Map() // connection id -> Promise<Storage>

function megaError(e) {
  const m = String((e && e.message) || e)
  if (/EMFAREQUIRED|-26\b/.test(m)) return new GError('mfa', m)
  if (/ENOENT \(-9\)|EEXPIRED|ESID|-15\b|EKEY/.test(m)) return new GError('auth', m)
  if (/EBLOCKED/.test(m)) return new GError('blocked', m)
  if (/EOVERQUOTA|-17\b/.test(m)) return new GError('full', m)
  if (/ETEMPUNAVAIL|EAGAIN|-3\b|-18\b/.test(m)) return new GError('server', m)
  if (/fetch failed|ENOTFOUND|ECONNRE|ETIMEDOUT|network/i.test(m)) return new GError('network', m)
  return new GError('server', m)
}

/** Signs in once with email and password; keeps only MEGA's session, never the password. */
async function megaLogin({ email, password, code }) {
  const { Storage } = mega_()
  try {
    const s = await new Storage({ email: String(email).trim(), password, secondFactorCode: code ? String(code).replace(/\s/g, '') : undefined, keepalive: false, autoload: true }).ready
    const json = s.toJSON()
    const secret = { key: json.key, sid: json.sid, name: json.name, user: json.user, email: s.email || String(email).trim() }
    return { storage: s, secret }
  } catch (e) {
    throw megaError(e)
  }
}

function megaStorage(ctx) {
  if (!sessions.has(ctx.id)) {
    const { Storage } = mega_()
    const p = (async () => {
      const s = Storage.fromJSON({ key: ctx.secret.key, sid: ctx.secret.sid, name: ctx.secret.name, user: ctx.secret.user, options: { keepalive: false } })
      await s.reload(true)
      return s
    })().catch((e) => {
      sessions.delete(ctx.id)
      throw megaError(e)
    })
    sessions.set(ctx.id, p)
  }
  return sessions.get(ctx.id)
}

async function megaFolder(s, parts) {
  let dir = s.root
  for (const raw of parts) {
    const name = safeName(raw)
    const hit = (dir.children || []).find((c) => c.directory && c.name === name)
    dir = hit || (await dir.mkdir(name))
  }
  return dir
}

const LIST_MAX = 500

/** One folder of a MEGA account, or a search through all of it. Only what sits under Cloud Drive, never the bin. */
function listMega(s, { folder, q } = {}) {
  // The folders from Cloud Drive down to a node, or null when it isn't under Cloud Drive.
  const above = (n) => {
    const out = []
    for (let p = n.parent; p; p = p.parent) {
      if (p === s.root) return out
      out.unshift({ id: p.nodeId, name: p.name })
    }
    return null
  }
  const row = (n) => ({ id: n.nodeId, name: n.name, dir: !!n.directory, size: n.directory ? 0 : n.size || 0, at: n.timestamp ? new Date(n.timestamp * 1000).toISOString() : null })
  const order = (a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  const cut = (items, path) => ({ path, items: items.sort(order).slice(0, LIST_MAX), more: Math.max(0, items.length - LIST_MAX) })

  const needle = String(q || '').trim().toLowerCase()
  if (needle) {
    const hits = []
    for (const n of Object.values(s.files)) {
      if (!n.name || !n.name.toLowerCase().includes(needle)) continue
      const path = above(n)
      if (path) hits.push({ ...row(n), in: path.map((p) => p.name).join(' / ') })
    }
    return cut(hits, [])
  }
  let dir = s.root
  let path = []
  if (folder) {
    dir = s.files[folder]
    path = dir && dir.directory ? above(dir) : null
    if (!path) throw new GError('notfound', 'Gone from MEGA')
    path = [...path, { id: dir.nodeId, name: dir.name }]
  }
  return cut((dir.children || []).filter((n) => n.name).map(row), path)
}

/** A share link Daykey may open in the browser. The page checks it too, but saved data is not trusted. */
function isCloudLink(url) {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && !u.port && !u.username && !u.password && ['drive.google.com', 'docs.google.com', 'mega.nz', 'mega.co.nz'].includes(u.hostname)
  } catch {
    return false
  }
}

const tmpDir = () => path.join(os.tmpdir(), 'Daykey')

const mega = {
  async info(ctx) {
    const s = await megaStorage(ctx)
    try {
      const a = await s.getAccountInfo()
      return { used: a.spaceUsed || 0, total: a.spaceTotal || 0, account: ctx.secret.email || s.email || '' }
    } catch (e) {
      sessions.delete(ctx.id)
      throw megaError(e)
    }
  },
  async upload(ctx, { name, size, folder, body, onProgress }) {
    const s = await megaStorage(ctx)
    try {
      const dir = await megaFolder(s, folder)
      const up = dir.upload({ name, size })
      body().pipe(meter(size, onProgress)).pipe(up)
      const file = await up.complete
      return { ref: file.nodeId, name: file.name || name, size: file.size || size }
    } catch (e) {
      throw e instanceof GError ? e : megaError(e)
    }
  },
  /** MEGA files are end-to-end encrypted, so they're opened by downloading a copy. */
  async open(ctx, ref, name, { openPath, onProgress }) {
    const s = await megaStorage(ctx)
    const file = s.files[ref]
    if (!file) throw new GError('notfound', 'Gone from MEGA')
    const dir = path.join(tmpDir(), ref)
    const out = path.join(dir, safeName(file.name || name))
    const have = await fs.promises.stat(out).catch(() => null)
    if (!have || have.size !== file.size) {
      await fs.promises.mkdir(dir, { recursive: true })
      await new Promise((resolve, reject) => {
        const src = file.download({})
        src.on('error', reject)
        const dst = fs.createWriteStream(out + '.part')
        dst.on('error', reject)
        dst.on('finish', resolve)
        src.pipe(meter(file.size || 0, onProgress)).pipe(dst)
      }).catch((e) => {
        throw megaError(e)
      })
      await fs.promises.rename(out + '.part', out)
    }
    const err = await openPath(out)
    if (err) throw new GError('noapp', err)
  },
  /** Browse or search. `fresh` signs in again first, so files changed elsewhere show up. */
  async list(ctx, { folder, q, fresh } = {}) {
    if (fresh) sessions.delete(ctx.id)
    return listMega(await megaStorage(ctx), { folder, q })
  },
  async listBackups(ctx) {
    // A fresh session, so files changed elsewhere since sign-in show up.
    sessions.delete(ctx.id)
    const s = await megaStorage(ctx)
    const dir = s.root.navigate([ROOT, BACKUPS])
    return ((dir && dir.children) || [])
      .filter((f) => !f.directory && BACKUP_NAME.test(f.name))
      .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
      .map((f) => ({ ref: f.nodeId, name: f.name, size: f.size || 0, createdAt: new Date((f.timestamp || 0) * 1000).toISOString() }))
  },
  async read(ctx, ref) {
    const s = await megaStorage(ctx)
    const f = s.files[ref]
    if (!f) throw new GError('notfound', 'Gone from MEGA')
    return f.downloadBuffer({}).catch((e) => { throw megaError(e) })
  },
  async remove(ctx, ref) {
    const s = await megaStorage(ctx)
    const f = s.files[ref]
    // Into MEGA's rubbish bin, so it can still be recovered there.
    if (f) await f.delete(false).catch((e) => { throw megaError(e) })
  },
}

const PROVIDERS = { gdrive: drive, mega }

const stamp = (d) => {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}`
}

async function backup(provider, ctx, json) {
  const p = PROVIDERS[provider]
  const buf = Buffer.from(JSON.stringify(json), 'utf8')
  const file = await p.upload(ctx, {
    name: `Daykey backup ${stamp(new Date())}.json`,
    size: buf.length,
    mime: 'application/json',
    folder: [ROOT, BACKUPS],
    body: () => Readable.from([buf]),
  })
  // Keep the most recent ones; older backups go to the cloud's bin.
  let pruned = 0
  try {
    const all = await p.listBackups(ctx)
    for (const old of all.slice(KEEP_BACKUPS)) {
      await p.remove(ctx, old.ref)
      pruned++
    }
  } catch {
    /* pruning is best effort */
  }
  return { file, pruned }
}

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.pdf': 'application/pdf', '.txt': 'text/plain', '.json': 'application/json', '.zip': 'application/zip' }
const mimeOf = (file) => MIME[path.extname(file).toLowerCase()] || 'application/octet-stream'

function forget(id) {
  sessions.delete(id)
  for (const k of [...folderCache.keys()]) if (k.startsWith(id + '/')) folderCache.delete(k)
}

module.exports = { listMega, isCloudLink, PROVIDERS, ROOT, megaLogin, backup, mimeOf, forget, safeName }
