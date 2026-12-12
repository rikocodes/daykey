// The updater: finds a signed release, downloads it, and proves the file before it is run.
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { UpdateError, compareVersions, readManifest, allowedUrl, feedUrls } = require('./update-verify.cjs')

const INSTALLER = /^Daykey-Setup-(\d+\.\d+\.\d+)\.exe$/

/** Follows redirects itself, so every step is held to the same rule. */
async function get(fetch, url, signal) {
  for (let hop = 0; hop <= 5; hop++) {
    if (!allowedUrl(url)) throw new UpdateError('offline')
    let res
    try {
      res = await fetch(url, { redirect: 'manual', signal })
    } catch (e) {
      throw new UpdateError('offline', e)
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      url = new URL(res.headers.get('location'), url).href
      continue
    }
    if (!res.ok) throw new UpdateError(res.status === 404 ? 'notfound' : 'offline')
    return res
  }
  throw new UpdateError('offline')
}

async function getSmall(fetch, url, limit) {
  const res = await get(fetch, url, AbortSignal.timeout(20000))
  const parts = []
  let size = 0
  try {
    for await (const chunk of res.body) {
      size += chunk.length
      if (size > limit) throw new UpdateError('manifest')
      parts.push(chunk)
    }
  } catch (e) {
    throw e instanceof UpdateError ? e : new UpdateError('offline', e)
  }
  return Buffer.concat(parts)
}

async function sha256(file) {
  const hash = crypto.createHash('sha256')
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}

async function intact(file, manifest) {
  try {
    return (await fs.promises.stat(file)).size === manifest.size && (await sha256(file)) === manifest.sha256
  } catch {
    return false
  }
}

function createUpdater({ currentVersion, dir, settingsFile, base, publicKeys, fetch, available, now = Date.now, onState = () => {}, stallMs = 30000 }) {
  let settings = { auto: true, lastCheck: null, notified: null }
  try {
    const saved = JSON.parse(fs.readFileSync(settingsFile, 'utf8'))
    settings = { auto: saved.auto !== false, lastCheck: typeof saved.lastCheck === 'string' ? saved.lastCheck : null, notified: typeof saved.notified === 'string' ? saved.notified : null }
  } catch {
    /* first run */
  }
  const saveSettings = () => {
    try {
      fs.mkdirSync(path.dirname(settingsFile), { recursive: true })
      fs.writeFileSync(settingsFile, JSON.stringify(settings), 'utf8')
    } catch {
      /* the preference is not worth failing over */
    }
  }

  const urls = available ? feedUrls(base) : null
  let manifest = null
  let view = { status: available ? 'idle' : 'unavailable' }
  let abort = null

  const state = () => ({ ...view, auto: settings.auto, checkedAt: settings.lastCheck })
  const set = (next) => {
    view = next
    onState(state())
  }
  const about = () => (manifest ? { version: manifest.version, notes: manifest.notes } : {})
  const installer = () => path.join(dir, manifest.file)
  const busy = () => view.status === 'checking' || view.status === 'downloading'

  async function check({ manual = false } = {}) {
    if (!available || busy()) return
    const before = view
    set({ status: 'checking' })
    try {
      const bytes = await getSmall(fetch, urls.manifest, 64 * 1024)
      const signature = (await getSmall(fetch, urls.signature, 1024)).toString('utf8')
      manifest = readManifest(bytes, signature, publicKeys, currentVersion)
      settings.lastCheck = new Date(now()).toISOString()
      saveSettings()
      if (!manifest) return set({ status: 'current' })
      const status = (await intact(installer(), manifest)) ? 'ready' : 'available'
      // A check nobody asked for mentions each version once.
      const announce = !manual && settings.notified !== manifest.version
      if (announce) {
        settings.notified = manifest.version
        saveSettings()
      }
      set({ status, ...about(), ...(announce && { announce }) })
    } catch (e) {
      const code = e instanceof UpdateError ? e.code : 'offline'
      // A check nobody asked for fails without a word.
      set(manual ? { status: 'error', during: 'check', code } : before)
    }
  }

  async function download() {
    const retry = view.status === 'error' && view.during !== 'check'
    if (!available || !manifest || !(view.status === 'available' || retry)) return
    const target = installer()
    const part = target + '.part'
    const mine = (abort = new AbortController())
    let stalled = false
    let timer
    const alive = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        stalled = true
        mine.abort()
      }, stallMs)
    }
    const total = manifest.size
    set({ status: 'downloading', ...about(), received: 0, total })
    const disk = (p) => p.catch((e) => { throw new UpdateError('disk', e) })
    let file = null
    try {
      if (await intact(target, manifest)) return set({ status: 'ready', ...about() })
      await disk(fs.promises.mkdir(dir, { recursive: true }))
      alive()
      // A release tagged without the "v" (0.3.2 instead of v0.3.2) is still found through "latest",
      // where its manifest came from. The size and hash below prove the bytes either way.
      const res = await get(fetch, urls.asset(manifest.version, manifest.file), mine.signal).catch((e) => {
        if (e instanceof UpdateError && e.code === 'notfound') return get(fetch, urls.latestAsset(manifest.file), mine.signal)
        throw e
      })
      file = await disk(fs.promises.open(part, 'w'))
      const hash = crypto.createHash('sha256')
      let received = 0
      let shown = 0
      try {
        for await (const chunk of res.body) {
          alive()
          received += chunk.length
          if (received > total) throw new UpdateError('mismatch')
          hash.update(chunk)
          await disk(file.writeFile(chunk))
          const percent = Math.floor((received / total) * 100)
          if (percent !== shown) {
            shown = percent
            set({ status: 'downloading', ...about(), received, total })
          }
        }
      } catch (e) {
        throw e instanceof UpdateError ? e : new UpdateError('offline', e)
      }
      await disk(file.close())
      file = null
      if (received !== total || hash.digest('hex') !== manifest.sha256) throw new UpdateError('mismatch')
      await disk(fs.promises.rename(part, target))
      set({ status: 'ready', ...about() })
    } catch (e) {
      if (file) await file.close().catch(() => {})
      await fs.promises.rm(part, { force: true }).catch(() => {})
      if (mine.signal.aborted && !stalled) set({ status: 'available', ...about() })
      else set({ status: 'error', during: 'download', code: e instanceof UpdateError ? e.code : 'offline', ...about() })
    } finally {
      clearTimeout(timer)
      if (abort === mine) abort = null
    }
  }

  const cancel = () => abort?.abort()

  async function maybeAutoCheck() {
    if (!available || !settings.auto) return
    const last = Date.parse(settings.lastCheck)
    const age = now() - last
    // A date in the future means the clock moved: check rather than wait for it.
    if (age >= 0 && age < 24 * 3600e3) return
    await check()
  }

  const fail = (code) => set({ status: 'error', during: 'install', code, ...about() })

  /** The installer's path, proven again just before it is run. */
  async function verifyReady() {
    if (view.status !== 'ready') throw new UpdateError('blocked')
    const file = installer()
    if (await intact(file, manifest)) return file
    const code = fs.existsSync(file) ? 'mismatch' : 'blocked'
    fail(code)
    throw new UpdateError(code)
  }

  function setAuto(on) {
    settings.auto = !!on
    saveSettings()
    onState(state())
  }

  /** Remove half downloads, and installers for versions already reached. */
  function clean() {
    let names = []
    try {
      names = fs.readdirSync(dir)
    } catch {
      return
    }
    for (const name of names) {
      const m = INSTALLER.exec(name)
      if (!name.endsWith('.part') && !(m && compareVersions(m[1], currentVersion) <= 0)) continue
      try {
        fs.rmSync(path.join(dir, name), { force: true })
      } catch {
        /* in use: next launch */
      }
    }
  }

  return { state, check, download, cancel, setAuto, clean, maybeAutoCheck, verifyReady, fail }
}

module.exports = { createUpdater }
