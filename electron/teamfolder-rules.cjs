// The rules of a team folder: what is followed, when a change is certain, and what to call it.
// Nothing here touches the disk. Paths are relative to the folder, with forward slashes.

const path = require('node:path').win32

/** A change counts when it looks the same for this long. */
const SETTLE_MS = 3000
/** This many files missing at once is more likely a drive or a sync than a person. */
const MASS = 20
const MASS_MS = 60000
const MAX_FILES = 50000
const MAX_ENTRIES = 5000
const MAX_AGE = 90 * 86400000
const MAX_NAMES = 500
const BATCH = 10
const BATCH_MS = 10 * 60000

const nameOf = (p) => p.slice(p.lastIndexOf('/') + 1)
const dirOf = (p) => p.slice(0, Math.max(0, p.lastIndexOf('/')))
const within = (p, dir) => dir === '' || p === dir || p.startsWith(dir + '/')
const low = (p) => p.toLowerCase()
const push = (map, k, v) => (map.has(k) ? map.get(k).push(v) : map.set(k, [v]))
const natural = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare
const same = (a, b) => a.size === b.size && a.mtime === b.mtime

/* ---------- What is followed ---------- */

const ignoredDir = (name) => /^\.(debris|git|svn)$/i.test(name)
// Half-written files, and the backups and temporary files Blender leaves beside every save.
const ignoredFile = (name) => /^(\.megaignore|thumbs\.db|desktop\.ini|\.ds_store|~\$.*)$/i.test(name) || /\.(tmp|crdownload|part|blend\d+|blend@)$/i.test(name)

const UNREAL = ['saved', 'intermediate', 'deriveddatacache', 'binaries']
const UNITY = ['library', 'temp', 'logs', 'obj']
/** Folders an engine fills by itself, from the names beside its project. Lower case. */
function cacheDirs(names) {
  const low = names.map((n) => n.toLowerCase())
  const out = []
  if (low.some((n) => n.endsWith('.uproject'))) out.push(...UNREAL)
  if (low.includes('assets') && low.includes('projectsettings')) out.push(...UNITY)
  return out.filter((n) => low.includes(n))
}

/* ---------- Settling and comparing ---------- */

/** `known` is what has been reported: Map of file id to { path, size, mtime }. The rest waits. */
const blankState = (known = new Map()) => ({ known, seen: new Map(), gone: new Map() })

function forget(state, dirs) {
  for (const [id, f] of state.known) {
    if (!dirs.some((d) => within(f.path.toLowerCase(), d.toLowerCase()))) continue
    state.known.delete(id)
    state.gone.delete(id)
  }
}

/**
 * Takes one look at the folder into account. Returns the changes that are now certain, whether any still wait,
 * whether what is known changed (it can without a word), and which ids took over from which.
 * `closed` marks what this look notices first as having happened while nobody was looking.
 * Paths are compared without case, as Windows does.
 */
function settle(state, look, now, { closed = false } = {}) {
  const { known, seen, gone } = state
  const { files, frozen = [], dirs } = look
  const key = (f) => `${nameOf(f.path)}\n${f.size}\n${f.mtime}`

  const byPath = new Map()
  for (const [id, f] of files) byPath.set(low(f.path), id)
  const knownAt = new Map()
  for (const [id, k] of known) knownAt.set(low(k.path), id)

  for (const id of seen.keys()) if (!files.has(id)) seen.delete(id)
  for (const [id, f] of files) {
    gone.delete(id)
    const k = known.get(id)
    if (k && k.path === f.path && same(k, f)) {
      seen.delete(id)
      continue
    }
    const c = seen.get(id)
    if (!c || c.f.path !== f.path || !same(c.f, f)) seen.set(id, { f, at: now, closed: closed && !c })
  }
  const arrived = new Set()
  const movedFrom = new Map()
  for (const [id, c] of seen) {
    const k = known.get(id)
    if (!k) arrived.add(key(c.f))
    else if (low(k.path) !== low(c.f.path)) movedFrom.set(low(k.path), id)
  }

  let missing = 0
  for (const [id, k] of known) {
    if (files.has(id)) continue
    // It can't be read just now, or it may be in a renamed folder that can't.
    if (frozen.some((d) => within(k.path, d)) || (frozen.length && dirs && !dirs.has(dirOf(k.path)))) {
      gone.delete(id)
      continue
    }
    const g = gone.get(id) || { at: now, closed }
    g.lone = !byPath.has(low(k.path)) && !arrived.has(key(k))
    gone.set(id, g)
    if (g.lone) missing++
  }
  for (const id of gone.keys()) if (!known.has(id)) gone.delete(id)
  // Once part of a mass disappearance, a file keeps the long wait even when most of the others are back.
  if (missing >= MASS) for (const g of gone.values()) if (g.lone) g.held = true

  const sure = new Set()
  for (const [id, c] of seen) if (now - c.at >= SETTLE_MS) sure.add(id)
  const lost = new Set()
  for (const [id, g] of gone) if (now - g.at >= (g.lone && g.held ? MASS_MS : SETTLE_MS)) lost.add(id)

  // Files that trade places, or take one another's, are named together or not yet.
  const waits = (id) => seen.has(id) && !sure.has(id)
  for (let again = true; again;) {
    again = false
    const newKeys = new Set()
    for (const [id, c] of seen) if (!known.has(id) && !sure.has(id)) newKeys.add(key(c.f))
    const goneKeys = new Set()
    for (const id of gone.keys()) if (!lost.has(id)) goneKeys.add(key(known.get(id)))
    for (const id of sure) {
      const { f } = seen.get(id)
      const k = known.get(id)
      const owner = knownAt.get(low(f.path))
      const taker = k && low(k.path) !== low(f.path) ? byPath.get(low(k.path)) : undefined
      const mover = movedFrom.get(low(f.path))
      if (
        (owner !== undefined && owner !== id && (waits(owner) || (gone.has(owner) && !lost.has(owner)))) ||
        (taker !== undefined && taker !== id && waits(taker)) ||
        (!k && mover !== undefined && waits(mover)) ||
        (!k && goneKeys.has(key(f)))
      ) {
        sure.delete(id)
        again = true
      }
    }
    for (const id of lost) {
      const k = known.get(id)
      const there = byPath.get(low(k.path))
      if ((there !== undefined && waits(there)) || newKeys.has(key(k))) {
        lost.delete(id)
        again = true
      }
    }
  }

  const changes = []
  const ids = new Map()
  const say = (kind, id, f, was, x = {}) => changes.push({ kind, path: f.path, ...(was ? { from: was.path } : {}), id, size: f.size, mtime: f.mtime, ...(x.closed ? { closed: true } : {}) })
  const lostByPath = new Map()
  const lostByKey = new Map()
  for (const id of lost) {
    const k = known.get(id)
    lostByPath.set(low(k.path), id)
    push(lostByKey, key(k), id)
  }
  const newKeys = new Map()
  for (const id of sure) if (!known.has(id)) newKeys.set(key(seen.get(id).f), (newKeys.get(key(seen.get(id).f)) || 0) + 1)
  const used = new Set()
  const moves = []
  for (const id of sure) {
    const c = seen.get(id)
    const { f } = c
    const k = known.get(id)
    if (!k) continue
    if (k.path === f.path) {
      say('version', id, f, null, c)
      continue
    }
    const over = lostByPath.get(low(f.path))
    const there = byPath.get(low(k.path))
    if (there !== undefined && there !== id && !known.has(there)) {
      // Something new was written in its place: the save is the news, and this is the old file kept aside.
      if (over !== undefined && !used.has(over)) {
        used.add(over)
        if (!same(known.get(over), f)) say('version', id, f, null, c)
      } else say('added', id, f, null, c)
      continue
    }
    moves.push({ id, c, f, k })
    if (over !== undefined && over !== id && !used.has(over)) {
      used.add(over)
      say('version', id, f, null, c)
    } else if (!same(k, f)) say('version', id, f, null, c)
  }
  for (const id of sure) {
    if (known.has(id)) continue
    const c = seen.get(id)
    const { f } = c
    const before = lostByPath.get(low(f.path))
    if (before !== undefined && !used.has(before)) {
      used.add(before)
      ids.set(before, id)
      if (!same(known.get(before), f) || known.get(before).path !== f.path) say('version', id, f, null, c)
      continue
    }
    if (movedFrom.has(low(f.path))) {
      ids.set(movedFrom.get(low(f.path)), id)
      say('version', id, f, null, c)
      continue
    }
    const twins = (lostByKey.get(key(f)) || []).filter((x) => !used.has(x))
    if (twins.length === 1 && newKeys.get(key(f)) === 1) {
      used.add(twins[0])
      ids.set(twins[0], id)
      moves.push({ id, c, f, k: known.get(twins[0]) })
      continue
    }
    say('added', id, f, null, c)
  }
  for (const id of lost) {
    const k = known.get(id)
    if (!used.has(id) && !byPath.has(low(k.path))) say('deleted', id, k, null, gone.get(id))
  }
  nameMoves(moves, known, files, say, changes)

  const dirty = sure.size > 0 || lost.size > 0
  for (const id of lost) {
    known.delete(id)
    gone.delete(id)
  }
  for (const id of sure) {
    known.set(id, seen.get(id).f)
    seen.delete(id)
  }
  return { changes, pending: seen.size > 0 || gone.size > 0, dirty, ids }
}

/** How many files lie under each folder, at any depth. */
function perFolder(files) {
  const n = new Map()
  for (const f of files.values()) for (let d = dirOf(f.path); d; d = dirOf(d)) n.set(d, (n.get(d) || 0) + 1)
  return n
}

/** Single moves, except where a whole folder went somewhere together. */
function nameMoves(moves, known, files, say, changes) {
  const groups = new Map()
  for (const m of moves) {
    // The part of the two paths that differs, from the front: a/in/1 and b/in/1 differ in a and b.
    const a = m.k.path.split('/')
    const b = m.f.path.split('/')
    while (a.length > 1 && b.length > 1 && a.at(-1) === b.at(-1)) {
      a.pop()
      b.pop()
    }
    const from = a.join('/')
    const to = b.join('/')
    m.folder = from !== m.k.path && to !== m.f.path ? `${from}\n${to}` : null
    if (m.folder) push(groups, m.folder, m)
  }
  const whole = new Set()
  if ([...groups.values()].some((g) => g.length > 1)) {
    const had = perFolder(known)
    const has = perFolder(files)
    for (const [g, list] of groups) {
      const [from, to] = g.split('\n')
      if (list.length < 2 || had.get(from) !== list.length || had.has(to) || has.has(from)) continue
      whole.add(g)
      const kind = dirOf(from) === dirOf(to) ? 'folderRenamed' : 'folderMoved'
      changes.push({ kind, path: to, from, count: list.length, id: null, size: 0, mtime: 0, ...(list.every((m) => m.c.closed) ? { closed: true } : {}) })
    }
  }
  for (const m of moves) {
    if (m.folder && whole.has(m.folder)) continue
    const kind = dirOf(m.k.path) === dirOf(m.f.path) ? 'renamed' : nameOf(m.k.path) === nameOf(m.f.path) ? 'moved' : 'movedRenamed'
    say(kind, m.id, m.f, m.k, m.c)
  }
}

/* ---------- Another place for the same folder ---------- */

function sameFolder(known, files) {
  if (!known.size) return true
  const paths = new Set([...files.values()].map((f) => f.path.toLowerCase()))
  let hit = 0
  for (const k of known.values()) if (paths.has(k.path.toLowerCase())) hit++
  return hit * 2 >= known.size
}

/** File ids mean nothing on another drive, so what is known takes the ids found at the same paths. */
function rebase(state, files) {
  const ids = new Map()
  for (const [id, f] of files) ids.set(f.path.toLowerCase(), id)
  const next = new Map()
  for (const k of state.known.values()) next.set(ids.get(k.path.toLowerCase()) ?? `was:${k.path}`, k)
  state.known = next
  state.seen.clear()
  state.gone.clear()
}

/** Why a folder can't be followed, or null. Paths are absolute and already resolved. */
function refuse(folder, { home, windows, data, linked = [] }) {
  if (/^[\\/]{2}/.test(folder)) return 'volume'
  const tidy = (p) => path.resolve(p).toLowerCase().replace(/\\+$/, '')
  const f = tidy(folder)
  const inside = (a, b) => a === b || a.startsWith(b + '\\')
  if (/^[a-z]:$/.test(f)) return 'drive'
  if (inside(tidy(home), f)) return 'home'
  if (inside(f, tidy(windows)) || inside(tidy(windows), f)) return 'windows'
  if (inside(f, tidy(data)) || inside(tidy(data), f)) return 'data'
  if (linked.some((l) => inside(f, tidy(l)) || inside(tidy(l), f))) return 'linked'
  return null
}

/* ---------- Entries ---------- */

let counter = 0
const entryId = (now) => `${now.toString(36)}-${(counter++).toString(36)}`
const groupable = (kind) => !kind.startsWith('folder')
/** Short enough to keep thousands of, for counting the files of a batch past the ones it names. */
function hash(p) {
  let h = 0x811c9dc5
  for (let i = 0; i < p.length; i++) h = Math.imul(h ^ p.charCodeAt(i), 0x01000193)
  return h >>> 0
}

/** Adds changes to the list, newest first. Many files of the same kind in one folder become one entry. */
function addEntries(entries, changes, now) {
  const at = new Date(now).toISOString()
  const fresh = [...changes].sort((a, b) => natural(a.path, b.path)).map((c) => ({
    id: entryId(now), at, kind: c.kind, path: c.path,
    ...(c.from ? { from: c.from } : {}), ...(c.count ? { count: c.count } : {}), ...(c.closed ? { closed: true } : {}),
    ...(c.id ? { file: c.id } : {}), ...(c.mtime ? { mtime: c.mtime } : {}),
  }))
  const list = [...fresh, ...entries].filter((e) => now - Date.parse(e.at) <= MAX_AGE)

  const groupOf = (e) => `${e.kind}\n${dirOf(e.path)}\n${!!e.closed}`
  const touched = new Set(fresh.filter((e) => groupable(e.kind)).map(groupOf))
  const groups = new Map()
  list.forEach((e, i) => {
    if (groupable(e.kind) && now - Date.parse(e.at) <= BATCH_MS && touched.has(groupOf(e))) push(groups, groupOf(e), i)
  })
  const dropped = new Set()
  for (const at_ of groups.values()) {
    if (at_.length < 2) continue
    const all = at_.map((i) => list[i])
    const distinct = new Set()
    for (const e of all) {
      if (!e.names) distinct.add(hash(e.path))
      else {
        for (const n of e.names) distinct.add(hash(n.path))
        for (const h of e.more || []) distinct.add(h)
      }
    }
    if (distinct.size < BATCH) continue
    const names = new Map()
    const more = new Set()
    for (const e of all.reverse()) {
      for (const h of e.more || []) more.add(h)
      for (const n of e.names || [{ path: e.path, from: e.from, t: Date.parse(e.at), f: e.file }]) {
        const had = names.get(n.path)
        if (had) names.set(n.path, { ...n, from: n.from || had.from })
        else if (names.size < MAX_NAMES) names.set(n.path, n)
        else more.add(hash(n.path))
      }
    }
    for (const n of names.keys()) more.delete(hash(n))
    const sorted = [...names.values()].sort((a, b) => natural(a.path, b.path))
    // It stays the same entry as it grows, so a row that is open stays open.
    const kept = all.find((e) => e.names) || all.at(-1)
    list[at_[0]] = {
      id: kept.id, at: all.at(-1).at, kind: kept.kind, path: sorted[0].path, count: names.size + more.size, names: sorted,
      ...(more.size ? { more: [...more] } : {}), ...(kept.closed ? { closed: true } : {}),
    }
    for (const i of at_.slice(1)) dropped.add(i)
  }
  return list.filter((_e, i) => !dropped.has(i)).slice(0, MAX_ENTRIES)
}

/** Entries point at file ids. When another file takes one's place, they point at that. */
function remap(entries, ids) {
  if (!ids.size) return
  for (const e of entries) {
    if (e.file && ids.has(e.file)) e.file = ids.get(e.file)
    if (e.names) for (const n of e.names) if (n.f && ids.has(n.f)) n.f = ids.get(n.f)
  }
}

/** Ids from another drive could belong to anything here. */
function dropIds(entries) {
  for (const e of entries) {
    delete e.file
    if (e.names) for (const n of e.names) delete n.f
  }
}

/* ---------- Opening and copying ---------- */

// Things Windows runs, or that run something by being opened.
const PROGRAMS = new Set('exe com scr msi msp msix msixbundle appx appxbundle appinstaller bat cmd ps1 psm1 vb vbs vbe js jse wsf wsh ws sct hta lnk url reg jar jnlp cpl pif py pyw pyz msc chm hlp gadget application appref-ms library-ms search-ms searchconnector-ms settingcontent-ms theme themepack scf inf iso img vhd vhdx xll website diagcab diagcfg diagpkg ade adp mde pyc pyo pyzw pyd psc1 ps1xml psd1 cdxml xbap msu mst vsix sh bash ksh csh ahk au3 rb rbw pl pm lua tcl wsc udl job rdp ica jsx jsxbin mzp mse scpt action command desktop'.split(' '))
// Windows drops trailing dots and spaces from a name, so "x.exe." is x.exe.
const isProgram = (name) => {
  const n = String(name).replace(/[. ]+$/, '').toLowerCase()
  const i = n.lastIndexOf('.')
  return i >= 0 && PROGRAMS.has(n.slice(i + 1))
}

function folderName(s) {
  const n = String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120).replace(/[. ]+$/, '')
  if (!n) return 'Untitled'
  return /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(n) ? '_' + n : n
}

function numbered(name, n) {
  if (n < 2) return name
  const i = name.lastIndexOf('.')
  return i > 0 ? `${name.slice(0, i)} (${n})${name.slice(i)}` : `${name} (${n})`
}

module.exports = {
  SETTLE_MS, MAX_FILES, nameOf, dirOf, within, ignoredDir, ignoredFile, cacheDirs, blankState, forget, settle,
  sameFolder, rebase, refuse, addEntries, remap, dropIds, isProgram, folderName, numbered,
}
