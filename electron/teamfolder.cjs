/* Team folders: a project's folder on this computer, usually one the MEGA desktop app keeps in sync.
   It reads names, sizes, dates and file ids, keeps what it saw in the data folder, and sends nothing anywhere.
   The only thing it ever writes into the folder is a file you chose to copy there. */
const fs = require('node:fs')
const path = require('node:path')
const { execFile } = require('node:child_process')
const { performance } = require('node:perf_hooks')
const R = require('./teamfolder-rules.cjs')

const EVERY_MS = 5 * 60000
const QUIET_MS = 1500
const LONGEST_MS = 10000
const WAIT_MS = 3000
const WAIT_MAX_MS = 30000
const MAX_OPENED = 2000
/** Looking takes at most about a tenth of the time, however big the folder is. */
const REST = 10
/** How long after Daykey starts a difference can still be from while it was closed. */
const START_MS = 10 * 60000

const goodId = (id) => typeof id === 'string' && /^[\w-]{1,64}$/.test(id)
const insideOf = (p, root) => p.toLowerCase() === root.toLowerCase() || p.toLowerCase().startsWith(root.toLowerCase().replace(/\\+$/, '') + '\\')
const real = (p) => fs.promises.realpath(p).then(() => new Promise((ok, no) => fs.realpath.native(p, (e, r) => (e ? no(e) : ok(r)))))

/** A local NTFS drive. File ids aren't dependable on anything else. */
function localNtfs(folder) {
  const root = path.win32.parse(folder).root
  if (!/^[a-z]:\\$/i.test(root)) return Promise.resolve(false)
  const ask = `$d = New-Object IO.DriveInfo '${root[0]}'; "$($d.DriveType) $($d.DriveFormat)"`
  return new Promise((ok) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ask], { windowsHide: true, timeout: 20000 }, (e, out) => ok(!e && /^(Fixed|Removable) NTFS\s*$/.test(out)))
  })
}

/** Every file under a folder. Throws when the folder itself can't be read. */
async function walk(root, { cache, max }) {
  const files = new Map()
  const frozen = []
  const found = []
  const dirs = new Set()
  let tooMany = false
  const visit = async (dir, rel) => {
    let items
    try {
      items = await fs.promises.readdir(dir, { withFileTypes: true })
    } catch (e) {
      if (rel === '') throw e
      // Gone since its parent was listed: its files are missing. Anything else: it can't be read just now.
      if (e.code !== 'ENOENT') frozen.push(rel)
      return
    }
    dirs.add(rel)
    for (const n of R.cacheDirs(items.map((i) => i.name))) {
      const d = (rel ? rel + '/' : '') + n
      if (!cache.has(d.toLowerCase())) {
        cache.add(d.toLowerCase())
        found.push(d)
      }
    }
    const list = []
    for (const i of items) {
      const r = (rel ? rel + '/' : '') + i.name
      if (i.isSymbolicLink()) continue
      if (i.isDirectory()) {
        if (R.ignoredDir(i.name) || cache.has(r.toLowerCase())) continue
        await visit(path.join(dir, i.name), r)
      } else if (i.isFile() && !R.ignoredFile(i.name)) list.push([path.join(dir, i.name), r])
      if (tooMany) return
    }
    for (let n = 0; n < list.length && !tooMany; n += 64) {
      const stats = await Promise.all(list.slice(n, n + 64).map(([p]) => fs.promises.lstat(p, { bigint: true }).catch((e) => e)))
      stats.forEach((st, i) => {
        const r = list[n + i][1]
        if (st instanceof Error) {
          // A file that is locked or busy keeps its last known state; one that is gone is gone.
          if (st.code !== 'ENOENT') frozen.push(r)
          return
        }
        if (!st.isFile()) return
        const f = { path: r, size: Number(st.size), mtime: Number(st.mtimeNs / 1000000n) }
        // A file with several names has one id for all of them, so each name goes by its place.
        const id = st.ino && st.nlink === 1n && !files.has(String(st.ino)) ? String(st.ino) : `at:${r.toLowerCase()}`
        files.set(id, f)
        if (files.size > max) tooMany = true
      })
    }
  }
  await visit(root, '')
  return { files, frozen, found, dirs, tooMany }
}

function createTeam({ dir, home, windows, onChange = () => {}, openPath, reveal, volume = localNtfs, now = Date.now, mono = () => performance.now(), onLook = () => {}, auto = true, max = R.MAX_FILES, devOf = (st) => st.dev }) {
  const LINKS = path.join(dir, 'dailies-team.json')
  const HOLD = path.join(dir, 'team')
  const stateFile = (id) => path.join(HOLD, `${id}.json`)

  let links = {}
  /** 'ok', 'bad' (not a list of links) or 'locked' (can't be read just now). */
  let linksAre = 'ok'
  function loadLinks() {
    try {
      const raw = JSON.parse(fs.readFileSync(LINKS, 'utf8'))
      if (!raw || raw.version !== 1 || !raw.links || typeof raw.links !== 'object') throw new SyntaxError('format')
      const read = {}
      for (const [id, l] of Object.entries(raw.links)) if (goodId(id) && l && typeof l.path === 'string') read[id] = l
      links = { ...read, ...links }
      linksAre = 'ok'
    } catch (e) {
      linksAre = e.code === 'ENOENT' ? 'ok' : e instanceof SyntaxError ? 'bad' : 'locked'
    }
  }
  loadLinks()
  let active = new Set()
  const runs = new Map()
  let removed = null
  let closed = false
  const startedAt = mono()

  const replace = (file, text) => {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file + '.tmp', text, 'utf8')
    fs.renameSync(file + '.tmp', file)
  }
  const saveLinks = () => {
    if (linksAre === 'locked') loadLinks()
    if (linksAre === 'locked') return
    try {
      // One that isn't a list of links is kept beside the new one.
      if (linksAre === 'bad') fs.renameSync(LINKS, LINKS.replace(/\.json$/, `.unreadable-${now()}.json`))
      linksAre = 'ok'
      replace(LINKS, JSON.stringify({ version: 1, links }))
    } catch {
      /* tried again at the next change */
    }
  }

  /* ---------- One folder ---------- */

  function createRun(id) {
    const run = {
      id, status: 'looking', state: null, entries: [], cache: new Set(), opened: {}, restarted: false,
      first: mono() - startedAt < START_MS, dirty: false, locked: false, blind: new Set(), root: null,
      chain: Promise.resolve(), queued: null, timers: {}, backoff: WAIT_MS, restUntil: 0, watcher: null, stopped: false, index: null,
    }
    load(run)
    return run
  }

  /** Reads what was saved. A file that is only busy is tried again later, and never written over. */
  function load(run) {
    const file = stateFile(run.id)
    run.locked = false
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (!raw || raw.version !== 1 || !Array.isArray(raw.known) || !Array.isArray(raw.entries)) throw new SyntaxError('format')
      run.state = R.blankState(new Map(raw.known.map(([k, p, size, mtime]) => [k, { path: p, size, mtime }])))
      run.entries = raw.entries
      run.cache = new Set(raw.cache || [])
      run.opened = raw.opened || {}
      run.blind = new Set(raw.blind || [])
      run.restarted = !!raw.restarted
    } catch (e) {
      if (e.code === 'ENOENT') return
      if (e instanceof SyntaxError) {
        try {
          fs.renameSync(file, path.join(HOLD, `${run.id}.unreadable-${now()}.json`))
          run.restarted = true
          return
        } catch {
          /* it can't be set aside, so it is left alone */
        }
      }
      run.locked = true
    }
  }

  function save(run) {
    if (!run.dirty || !run.state || run.locked) return
    const known = [...run.state.known].map(([k, f]) => [k, f.path, f.size, f.mtime])
    const text = JSON.stringify({ version: 1, known, entries: run.entries, cache: [...run.cache], opened: run.opened, ...(run.blind.size ? { blind: [...run.blind] } : {}), ...(run.restarted ? { restarted: true } : {}) })
    try {
      replace(stateFile(run.id), text)
      run.dirty = false
    } catch {
      /* tried again at the next change */
    }
  }
  const saveSoon = (run) => {
    run.dirty = true
    if (!auto) return save(run)
    if (!run.timers.save) run.timers.save = setTimeout(() => { run.timers.save = null; save(run) }, 1000)
  }
  const changed = (run) => { run.index = null; onChange(run.id) }
  const setStatus = (run, status) => {
    if (run.status === status) return
    run.status = status
    changed(run)
  }

  /** Makes what is there now the starting point. */
  function begin(run, seen) {
    run.state = R.blankState(seen.files)
    run.blind = new Set(seen.frozen)
    R.dropIds(run.entries)
    run.first = false
  }
  function move(run, seen) {
    R.rebase(run.state, seen.files)
    R.dropIds(run.entries)
  }

  async function lookOnce(run) {
    const link = links[run.id]
    if (!link || run.stopped) return { pending: false }
    if (run.locked) load(run)
    if (run.locked) return { pending: true }
    onLook(run.id)
    const began = mono()
    // Use this folder: nothing of the old one is let go until the new one has been read.
    const cache = run.adopting ? new Set() : run.cache
    let st, seen
    try {
      st = await fs.promises.stat(link.path, { bigint: true })
      seen = await walk(link.path, { cache, max })
      // Unplugged while it was being read: an empty list is not an empty folder.
      await fs.promises.stat(link.path)
    } catch {
      unwatch(run)
      // What was waiting to settle starts over when it is back.
      run.state?.seen.clear()
      run.state?.gone.clear()
      setStatus(run, 'missing')
      return { pending: false }
    } finally {
      run.restUntil = mono() + (mono() - began) * REST
    }
    if (run.stopped) return { pending: false }
    if (seen.tooMany) {
      setStatus(run, 'toomany')
      return { pending: false }
    }
    const dev = String(devOf(st))
    if (run.adopting || !run.state) {
      run.adopting = false
      run.cache = cache
      begin(run, seen)
      link.dev = dev
      saveLinks()
      saveSoon(run)
    } else {
      if (dev !== link.dev) {
        if (!R.sameFolder(run.state.known, seen.files)) {
          setStatus(run, 'different')
          return { pending: false }
        }
        move(run, seen)
        link.dev = dev
        saveLinks()
        saveSoon(run)
      }
      if (seen.found.length) {
        R.forget(run.state, seen.found)
        saveSoon(run)
      }
      // A folder that couldn't be read at the start: what is in it was there all along.
      for (const d of [...run.blind]) {
        if (seen.frozen.some((f) => R.within(d, f))) continue
        const known = new Set([...run.state.known.values()].map((f) => f.path.toLowerCase()))
        for (const [id, f] of seen.files) if (R.within(f.path, d) && !run.state.known.has(id) && !known.has(f.path.toLowerCase())) run.state.known.set(id, f)
        run.blind.delete(d)
        saveSoon(run)
      }
    }
    const r = R.settle(run.state, seen, mono(), { closed: run.first && mono() - startedAt < START_MS })
    run.first = false
    watch(run, String(st.ino))
    if (r.ids.size) R.remap(run.entries, r.ids)
    if (r.changes.length) run.entries = R.addEntries(run.entries, r.changes, now())
    if (r.dirty) saveSoon(run)
    const was = run.status
    run.status = 'ok'
    if (r.changes.length || was !== 'ok') changed(run)
    else if (r.dirty) run.index = null
    return { pending: r.pending, moved: r.changes.length > 0 }
  }

  /** One look at a time. Asked for during a look, one more follows it. */
  function look(id) {
    const run = runs.get(id)
    if (!run) return Promise.resolve({ pending: false })
    if (run.queued) return run.queued
    run.queued = run.chain.then(() => {
      run.queued = null
      return lookOnce(run)
    }).then((r) => {
      clearTimeout(run.timers.settle)
      if (auto && !run.stopped && r.pending) {
        run.backoff = r.moved ? WAIT_MS : Math.min(WAIT_MAX_MS, run.settling ? run.backoff * 1.4 : WAIT_MS)
        run.settling = true
        run.timers.settle = setTimeout(() => look(id), Math.max(run.backoff, run.restUntil - mono()))
      } else {
        run.settling = false
        run.backoff = WAIT_MS
      }
      return r
    })
    run.chain = run.queued.catch(() => {})
    return run.queued
  }

  /** Whether an event is about something that is never listed, like a download in progress or the sync's own bin. */
  function ignorable(run, name) {
    const rel = name.replace(/\\/g, '/')
    const parts = rel.split('/')
    if (parts.some((x) => R.ignoredDir(x)) || R.ignoredFile(parts.at(-1))) return true
    return run.cache.size > 0 && [...run.cache].some((d) => R.within(rel.toLowerCase(), d))
  }
  function watch(run, root) {
    if (!auto || run.stopped) return
    // Another folder at the same place: the old watch would follow the one that was moved away.
    if (run.watcher && run.root !== root) unwatch(run)
    if (run.watcher) return
    run.root = root
    try {
      run.watcher = fs.watch(links[run.id].path, { recursive: true }, (_e, name) => { if (!name || !ignorable(run, name)) nudge(run) })
      run.watcher.on('error', () => { unwatch(run); nudge(run) })
    } catch {
      run.watcher = null
    }
  }
  function unwatch(run) {
    try { run.watcher?.close() } catch { /* already closed */ }
    run.watcher = null
  }
  function nudge(run) {
    if (run.stopped) return
    const t = mono()
    run.nudged = run.nudged || t
    clearTimeout(run.timers.quiet)
    run.timers.quiet = setTimeout(() => { run.nudged = 0; look(run.id) }, Math.max(0, run.restUntil - t, Math.min(QUIET_MS, run.nudged + LONGEST_MS - t)))
  }

  function startRun(id) {
    const run = createRun(id)
    runs.set(id, run)
    if (auto) {
      run.timers.every = setInterval(() => look(id), EVERY_MS)
      look(id)
    }
    return run
  }
  function stopRun(id, { keep = true } = {}) {
    const run = runs.get(id)
    if (!run) return
    run.stopped = true
    unwatch(run)
    for (const t of Object.values(run.timers)) clearTimeout(t)
    clearInterval(run.timers.every)
    if (keep) save(run)
    runs.delete(id)
  }
  const erase = (p, opts) => {
    try {
      fs.rmSync(p, { force: true, ...opts })
      return true
    } catch {
      return false
    }
  }
  const drop = (id) => {
    stopRun(id, { keep: false })
    delete links[id]
    return [stateFile(id), stateFile(id) + '.tmp'].map((f) => erase(f)).every(Boolean)
  }

  /* ---------- What the app asks for ---------- */

  function setActive(ids) {
    if (linksAre === 'locked') loadLinks()
    active = new Set((Array.isArray(ids) ? ids : []).filter(goodId))
    for (const id of [...runs.keys()]) if (!active.has(id) || !links[id]) stopRun(id)
    for (const id of active) if (links[id] && !runs.has(id)) startRun(id)
    onChange(null)
  }

  async function link(id, folder) {
    if (!goodId(id) || !active.has(id)) return { ok: false, error: 'project' }
    const from = links[id]
    let root, st
    try {
      root = await real(String(folder))
      st = await fs.promises.stat(root, { bigint: true })
      if (!st.isDirectory()) throw new Error('not a folder')
    } catch {
      return { ok: false, error: 'missing' }
    }
    const others = Object.keys(links).filter((x) => x !== id)
    const no = R.refuse(root, { home, windows, data: await real(dir).catch(() => dir), linked: others.filter((x) => active.has(x)).map((x) => links[x].path) })
    if (no) return { ok: false, error: no }
    if (!(await volume(root))) return { ok: false, error: 'volume' }
    const cache = new Set()
    let seen
    try {
      seen = await walk(root, { cache, max })
    } catch {
      return { ok: false, error: 'missing' }
    }
    if (seen.tooMany) return { ok: false, error: 'toomany' }
    // Archived, removed or chosen again meanwhile.
    if (closed || !active.has(id) || links[id] !== from) return { ok: false, error: 'project' }
    const before = runs.get(id)
    if (before?.locked) return { ok: false, error: 'busy' }
    for (const x of others) if (!active.has(x) && R.refuse(root, { home, windows, data: dir, linked: [links[x].path] }) === 'linked') drop(x)

    stopRun(id)
    if (!before) erase(stateFile(id))
    const run = createRun(id)
    if (!before) run.restarted = false
    if (run.state && before && R.sameFolder(run.state.known, seen.files)) {
      move(run, seen)
      for (const d of cache) run.cache.add(d)
    } else {
      run.cache = cache
      begin(run, seen)
    }
    run.first = false
    run.status = 'ok'
    const at = new Date(now()).toISOString()
    links[id] = { path: root, dev: String(devOf(st)), linkedAt: from && before ? from.linkedAt : at, seenAt: from && before ? from.seenAt : at }
    if (removed?.id === id) removed = null
    runs.set(id, run)
    saveLinks()
    run.dirty = true
    save(run)
    watch(run, String(st.ino))
    if (auto) {
      run.timers.every = setInterval(() => look(id), EVERY_MS)
      nudge(run)
    }
    changed(run)
    return { ok: true }
  }

  function unlink(id) {
    if (!links[id]) return { ok: false }
    const run = runs.get(id)
    if (run) save(run)
    let text = null
    try { text = fs.readFileSync(stateFile(id), 'utf8') } catch { /* nothing saved yet */ }
    removed = { id, link: links[id], text }
    drop(id)
    saveLinks()
    onChange(id)
    return { ok: true }
  }
  /** Brings back the folder removed last, unless another project has it by now. */
  function undo(id) {
    if (removed?.id !== id || links[id]) return { ok: false }
    if (R.refuse(removed.link.path, { home, windows, data: dir, linked: Object.keys(links).filter((x) => active.has(x)).map((x) => links[x].path) })) return { ok: false }
    links[id] = removed.link
    if (removed.text) replace(stateFile(id), removed.text)
    removed = null
    saveLinks()
    if (active.has(id)) startRun(id).first = false
    onChange(id)
    return { ok: true }
  }

  async function adopt(id) {
    const run = runs.get(id)
    if (!run || run.status !== 'different') return { ok: false }
    run.adopting = true
    await look(id)
    // It couldn't be read, so nothing was decided: the page asks again.
    run.adopting = false
    return { ok: true }
  }

  const indexOf = (run) => {
    if (!run.index) {
      const paths = new Map()
      const dirs = new Set()
      for (const f of run.state ? run.state.known.values() : []) {
        paths.set(f.path.toLowerCase(), f.path)
        for (let d = R.dirOf(f.path); d && !dirs.has(d.toLowerCase()); d = R.dirOf(d)) dirs.add(d.toLowerCase())
      }
      run.index = { paths, dirs }
    }
    return run.index
  }
  /** Where an entry's file is now, or null. */
  function here(run, e) {
    if (e.kind.startsWith('folder')) return indexOf(run).dirs.has(e.path.toLowerCase()) ? e.path : null
    return whereNow(run, e.file, e.path)
  }
  /** By id while that is known, otherwise by where it was. */
  function whereNow(run, file, p) {
    const k = file && run.state?.known.get(file)
    return k ? k.path : indexOf(run).paths.get(p.toLowerCase()) ?? null
  }

  const list = () => [...runs.values()].map((run) => ({
    id: run.id, folder: links[run.id].path, status: run.status, seenAt: links[run.id].seenAt, latest: run.entries[0]?.at ?? null,
  }))

  function get(id, limit = 200) {
    const run = runs.get(id)
    if (!run) return null
    const l = links[id]
    return {
      id, folder: l.path, status: run.status, linkedAt: l.linkedAt, seenAt: l.seenAt, restarted: run.restarted, max,
      files: run.state ? run.state.known.size : 0, total: run.entries.length,
      entries: run.entries.slice(0, Math.max(0, Number(limit) || 0)).map(({ names, more, file, ...e }) => {
        const at = names ? null : here(run, { ...e, file })
        return { ...e, here: at, program: !!at && R.isProgram(at) }
      }),
    }
  }

  function names(id, entry) {
    const run = runs.get(id)
    const e = run?.entries.find((x) => x.id === entry)
    if (!e?.names) return []
    return e.names.map((n) => {
      const at = whereNow(run, n.f, n.path)
      return { path: n.path, ...(n.from ? { from: n.from } : {}), here: at, program: !!at && R.isProgram(at) }
    })
  }

  function seen(id) {
    if (!runs.has(id)) return
    links[id].seenAt = new Date(now()).toISOString()
    const run = runs.get(id)
    if (run.restarted) {
      run.restarted = false
      saveSoon(run)
    }
    saveLinks()
    onChange(id)
  }

  /** The real path of something in the folder, or null when it is gone or leads out of it. */
  async function locate(id, rel) {
    try {
      const root = await real(links[id].path)
      const p = await real(path.join(root, rel))
      return p !== root && insideOf(p, root) ? p : null
    } catch {
      return null
    }
  }
  const opened = (run, rel) => {
    delete run.opened[rel.toLowerCase()]
    run.opened[rel.toLowerCase()] = new Date(now()).toISOString()
    const keys = Object.keys(run.opened)
    for (const k of keys.slice(0, Math.max(0, keys.length - MAX_OPENED))) delete run.opened[k]
    saveSoon(run)
    onChange(run.id)
  }
  async function launch(p) {
    // Read, not run: a program someone else put here is shown in its folder.
    if (R.isProgram(p)) {
      reveal(p)
      return { ok: true, revealed: true }
    }
    const err = await openPath(p)
    return err ? { ok: false, error: 'noapp' } : { ok: true }
  }

  /** The relative path an entry, or one name of a batch, points at. Only ever one this folder is known to hold. */
  function target(id, entry, name) {
    const run = runs.get(id)
    const e = run?.entries.find((x) => x.id === entry)
    if (!e) return null
    if (name === undefined || name === null) return e.names ? null : here(run, e)
    const n = e.names?.find((x) => x.path === name)
    return n ? whereNow(run, n.f, n.path) : null
  }
  /** The real path of an entry's file, or null. */
  async function find(id, entry, name) {
    const rel = target(id, entry, name)
    return rel ? locate(id, rel) : null
  }
  async function open(id, entry, name) {
    const p = await find(id, entry, name)
    if (!p) return { ok: false, error: 'nofile' }
    const st = await fs.promises.stat(p).catch(() => null)
    if (!st) return { ok: false, error: 'nofile' }
    if (st.isDirectory()) {
      const err = await openPath(p)
      return err ? { ok: false, error: 'noapp' } : { ok: true }
    }
    const r = await launch(p)
    if (r.ok && runs.has(id)) opened(runs.get(id), relOf(id, p))
    return r
  }
  async function show(id, entry, name) {
    if (entry === undefined || entry === null) {
      const st = links[id] && (await fs.promises.stat(links[id].path).catch(() => null))
      if (!st) return { ok: false, error: 'nofile' }
      await openPath(links[id].path)
      return { ok: true }
    }
    const p = await find(id, entry, name)
    if (!p) return { ok: false, error: 'nofile' }
    reveal(p)
    return { ok: true }
  }
  async function whole(id, entry, name) {
    const p = await find(id, entry, name)
    return p ? { ok: true, path: p } : { ok: false, error: 'nofile' }
  }

  /* ---------- Attached files ---------- */

  const ownerOf = (p, ids = [...runs.keys()]) => ids.find((id) => insideOf(p, links[id].path) && p.toLowerCase() !== links[id].path.toLowerCase())
  const relOf = (id, p) => path.win32.relative(links[id].path, p).replace(/\\/g, '/')

  /** For each path that is in a team folder: whose it is, and its latest change since it was opened from Daykey. */
  function files(paths) {
    const out = {}
    const want = new Map()
    for (const p of (Array.isArray(paths) ? paths : []).slice(0, 500)) {
      if (typeof p !== 'string') continue
      const full = path.win32.normalize(p)
      const id = ownerOf(full)
      if (!id) continue
      out[p] = { project: id, change: null }
      if (!want.has(id)) want.set(id, new Map())
      const rel = relOf(id, full).toLowerCase()
      want.get(id).set(rel, [...(want.get(id).get(rel) || []), p])
    }
    for (const [id, rels] of want) {
      const run = runs.get(id)
      const take = (e, rel, at) => {
        const ps = rels.get(rel)
        if (!ps) return
        rels.delete(rel)
        const since = run.opened[rel]
        if (!since || at > since) for (const p of ps) out[p].change = { kind: e.kind, at, ...(e.closed ? { closed: true } : {}) }
      }
      for (const e of run.entries) {
        if (!rels.size) break
        if (e.names) for (const n of e.names) take(e, n.path.toLowerCase(), new Date(n.t).toISOString())
        else take(e, e.path.toLowerCase(), e.at)
      }
    }
    return out
  }

  /** Opens a file if it is in a team folder, followed or not. Null when it isn't, so the caller opens it the usual way.
      A file that is in one by its name but leads out of it, or the other way round, counts too. */
  async function openFile(p) {
    if (linksAre === 'locked') loadLinks()
    const all = Object.keys(links)
    const given = path.win32.normalize(String(p))
    const full = await real(p).catch(() => null)
    if (!ownerOf(given, all) && !(full && ownerOf(full, all))) return null
    if (!full) return { ok: false, error: 'nofile' }
    const r = await launch(full)
    const id = ownerOf(full)
    if (r.ok && id && runs.has(id)) opened(runs.get(id), relOf(id, full))
    return r
  }

  /** Copies files in, under a folder named after the asset. Never over a file that is there. */
  async function copy(id, sub, paths) {
    const done = []
    const failed = []
    if (runs.get(id)?.status !== 'ok') return { ok: false, error: 'nofolder', files: done, failed }
    let root, to
    try {
      root = await real(links[id].path)
      const want = sub ? path.join(root, R.folderName(sub)) : root
      await fs.promises.mkdir(want, { recursive: true })
      to = await real(want)
    } catch {
      return { ok: false, error: 'nofolder', files: done, failed }
    }
    if (!insideOf(to, root)) return { ok: false, error: 'nofolder', files: done, failed }
    for (const p of (Array.isArray(paths) ? paths : []).slice(0, 50)) {
      const name = path.basename(String(p))
      try {
        const from = await real(String(p))
        const st = await fs.promises.stat(from)
        if (!st.isFile()) throw new Error('not a file')
        if (insideOf(from, root)) {
          done.push({ path: from, name, size: st.size })
          continue
        }
        let out = null
        for (let n = 1; n < 1000 && !out; n++) {
          const tryAt = path.join(to, R.numbered(name, n))
          let made = false
          try {
            // Claims the name first, so a copy that fails only ever removes what it made itself.
            await (await fs.promises.open(tryAt, 'wx')).close()
            made = true
            await fs.promises.copyFile(from, tryAt)
            out = tryAt
          } catch (e) {
            if (made) await fs.promises.rm(tryAt, { force: true }).catch(() => {})
            if (e.code !== 'EEXIST') throw e
          }
        }
        if (!out) throw new Error('no free name')
        done.push({ path: out, name: path.basename(out), size: st.size })
      } catch {
        failed.push(name)
      }
    }
    return { ok: true, files: done, failed }
  }

  let lastFocus = -Infinity
  function focus() {
    if (mono() - lastFocus < 5000) return
    lastFocus = mono()
    for (const run of runs.values()) if (mono() >= run.restUntil) look(run.id); else nudge(run)
  }

  /** Forgets every folder. Goes on past a file it can't remove, and says so. */
  function clear() {
    active = new Set()
    let ok = true
    for (const id of Object.keys(links)) ok = drop(id) && ok
    removed = null
    links = {}
    linksAre = 'ok'
    let left = []
    try { left = fs.readdirSync(dir).filter((n) => /^dailies-team\b.*\.json/.test(n)) } catch { /* nothing there */ }
    for (const n of left) ok = erase(path.join(dir, n)) && ok
    ok = erase(HOLD, { recursive: true }) && ok
    onChange(null)
    return { ok }
  }
  function close() {
    closed = true
    for (const id of [...runs.keys()]) stopRun(id)
  }

  return { setActive, link, unlink, undo, adopt, list, get, names, seen, open, show, whole, files, openPath: openFile, copy, look, focus, clear, close }
}

module.exports = { createTeam, localNtfs }
