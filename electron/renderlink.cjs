/* The render link: a tiny HTTP listener on this computer that renderers report to.
   Off until turned on. It binds to 127.0.0.1 only, wants the token on every request,
   and refuses anything a web page could send. */
const http = require('node:http')
const crypto = require('node:crypto')

const DEFAULT_PORT = 47615
const MAX_BODY = 16 * 1024
const EVENTS = new Set(['start', 'frame', 'paused', 'done', 'failed', 'cancelled'])

const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, max) : '')
const number = (v, min, max) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : undefined)

/** Keep only the fields we know, in the shapes we expect. */
function clean(body) {
  if (!body || typeof body !== 'object' || !EVENTS.has(body.event)) return null
  const job = text(body.job, 200)
  if (!job) return null
  const out = { event: body.event, job }
  const id = text(body.id, 200)
  const note = text(body.note, 500)
  if (id) out.id = id
  if (note) out.note = note
  const frames = number(body.frames, 1, 1e7)
  const done = number(body.done, 0, 1e7)
  const spf = number(body.secPerFrame, 0.001, 1e6)
  const machines = number(body.machines, 1, 100000)
  if (frames !== undefined) out.frames = Math.round(frames)
  if (done !== undefined) out.done = Math.round(done)
  if (spf !== undefined) out.secPerFrame = spf
  if (machines !== undefined) out.machines = Math.round(machines)
  return out
}

const same = (a, b) => {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && crypto.timingSafeEqual(x, y)
}

function createServer({ port, token, onEvent }) {
  return http.createServer((req, res) => {
    const reply = (code, msg) => {
      res.writeHead(code, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(code === 200 ? { ok: true } : { ok: false, error: msg }))
    }
    // A browser always sends Origin on a cross-site POST, and a rebound domain shows up in Host.
    if (req.headers.origin) return reply(403, 'origin')
    if (req.headers.host !== `127.0.0.1:${port}` && req.headers.host !== `localhost:${port}`) return reply(403, 'host')
    if (req.method !== 'POST' || req.url !== '/render') return reply(404, 'not found')
    const auth = String(req.headers.authorization || '')
    if (!same(auth, `Bearer ${token}`)) return reply(401, 'token')
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) return reply(415, 'content type')
    let size = 0
    const chunks = []
    req.on('data', (c) => {
      size += c.length
      if (size > MAX_BODY) {
        reply(413, 'too large')
        req.destroy()
      } else chunks.push(c)
    })
    req.on('end', () => {
      if (size > MAX_BODY) return
      let ev
      try {
        ev = clean(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        ev = null
      }
      if (!ev) return reply(400, 'bad event')
      onEvent(ev)
      reply(200)
    })
  })
}

/** Put this computer's port and token into a saved renderer script. */
const fillScript = (source, { port, token }) =>
  source.replace('DEFAULT_PORT = "__PORT__"', `DEFAULT_PORT = "${port}"`).replace('DEFAULT_TOKEN = "__TOKEN__"', `DEFAULT_TOKEN = "${token}"`)

module.exports = { createServer, clean, fillScript, DEFAULT_PORT }
