const { test } = require('node:test')
const assert = require('node:assert/strict')
const R = require('../electron/teamfolder-rules.cjs')

// A look, written as { id: 'path size mtime' }.
const look = (o, frozen = []) => ({
  frozen,
  files: new Map(Object.entries(o).map(([id, s]) => {
    const [path, size = 1, mtime = 1] = s.split('|')
    return [id, { path, size: Number(size), mtime: Number(mtime) }]
  })),
})
const start = (o) => R.blankState(look(o).files)
/** Looks at the same thing again and again until nothing is left to settle. */
const until = (state, l, t = 0, step = 3000, max = 60) => {
  const out = []
  for (let i = 0; i < max; i++) {
    const r = R.settle(state, l, t + i * step)
    out.push(...r.changes)
    if (!r.pending) return out
  }
  return out
}
const said = (c) => `${c.kind} ${c.from ? c.from + ' > ' : ''}${c.path}${c.count ? ' x' + c.count : ''}`
const run = (before, after) => until(start(before), look(after)).map(said).sort()

/* ---------- Comparing ---------- */

test('added, changed and deleted files', () => {
  assert.deepEqual(run({ 1: 'a', 2: 'b', 3: 'c' }, { 1: 'a', 2: 'b|2', 4: 'd' }), ['added d', 'deleted c', 'version b'])
})

test('a replace-save is a new version, and an identical replacement is nothing', () => {
  assert.deepEqual(run({ 1: 'a' }, { 9: 'a|2|2' }), ['version a'])
  assert.deepEqual(run({ 1: 'a' }, { 9: 'a' }), [])
})

test('renamed, moved, both, and moved with a change', () => {
  assert.deepEqual(run({ 1: 'a' }, { 1: 'b' }), ['renamed a > b'])
  assert.deepEqual(run({ 1: 'a' }, { 1: 'x/a' }), ['moved a > x/a'])
  assert.deepEqual(run({ 1: 'a' }, { 1: 'x/b' }), ['movedRenamed a > x/b'])
  assert.deepEqual(run({ 1: 'a' }, { 1: 'x/a|2' }), ['moved a > x/a', 'version x/a'])
  assert.deepEqual(run({ 1: 'fire.png' }, { 1: 'Fire.png' }), ['renamed fire.png > Fire.png'])
})

test('two files that swap names are two renames', () => {
  assert.deepEqual(run({ 1: 'a', 2: 'b' }, { 1: 'b', 2: 'a' }), ['renamed a > b', 'renamed b > a'])
})

test('a file downloaded again somewhere else is a move, unless it is ambiguous', () => {
  assert.deepEqual(run({ 1: 'a|5|7' }, { 9: 'x/a|5|7' }), ['moved a > x/a'])
  assert.deepEqual(run({ 1: 'p/a|5|7', 2: 'q/a|5|7' }, { 9: 'x/a|5|7' }), ['added x/a', 'deleted p/a', 'deleted q/a'])
})

test('an app that keeps the old file as a backup made one new version', () => {
  // Blender renames shot.blend away and writes a new one in its place.
  assert.deepEqual(run({ 1: 'shot.blend|5' }, { 1: 'old.blend|5', 2: 'shot.blend|6' }), ['added old.blend', 'version shot.blend'])
  assert.ok(R.ignoredFile('shot.blend1'))
  assert.ok(R.ignoredFile('shot.blend@'))
  assert.ok(!R.ignoredFile('shot.blend'))
  // With the backup ignored, which is what a look really holds.
  assert.deepEqual(run({ 1: 'shot.blend|5' }, { 2: 'shot.blend|6' }), ['version shot.blend'])
})

test('a renamed or moved folder is one entry', () => {
  assert.deepEqual(run({ 1: 'a/1', 2: 'a/2', 3: 'a/in/3' }, { 1: 'b/1', 2: 'b/2', 3: 'b/in/3' }), ['folderRenamed a > b x3'])
  assert.deepEqual(run({ 1: 'a/1', 2: 'a/2' }, { 1: 'x/a/1', 2: 'x/a/2' }), ['folderMoved a > x/a x2'])
})

test('files moved out of a folder that keeps others are separate moves', () => {
  assert.deepEqual(run({ 1: 'a/1', 2: 'a/2', 3: 'a/3' }, { 1: 'b/1', 2: 'b/2', 3: 'a/3' }), ['moved a/1 > b/1', 'moved a/2 > b/2'])
})

test('files moved into a folder that was already there are moves, not a renamed folder', () => {
  assert.deepEqual(run({ 1: 'a/1', 2: 'a/2', 3: 'b/3' }, { 1: 'b/1', 2: 'b/2', 3: 'b/3' }), ['moved a/1 > b/1', 'moved a/2 > b/2'])
})

/* ---------- Settling ---------- */

test('nothing counts on one look, and everything after two looks 3 seconds apart', () => {
  const s = start({ 1: 'a' })
  const l = look({ 2: 'b' })
  assert.deepEqual(R.settle(s, l, 0).changes, [])
  const early = R.settle(s, l, 2000)
  assert.deepEqual(early.changes, [])
  assert.ok(early.pending)
  const done = R.settle(s, l, 3000)
  assert.deepEqual(done.changes.map(said).sort(), ['added b', 'deleted a'])
  assert.ok(!done.pending)
  assert.deepEqual(R.settle(s, l, 60000).changes, [])
})

test('a file that keeps growing waits, and is added once', () => {
  const s = start({})
  const all = []
  for (let i = 0; i < 5; i++) all.push(...R.settle(s, look({ 1: `a|${i + 1}` }), i * 3000).changes)
  assert.deepEqual(all, [])
  assert.deepEqual(until(s, look({ 1: 'a|5' }), 15000).map(said), ['added a'])
})

test('a replace-save caught halfway is not a deletion', () => {
  const s = start({ 1: 'a' })
  assert.deepEqual(R.settle(s, look({}), 0).changes, [])
  assert.deepEqual(until(s, look({ 2: 'a|2' }), 1000).map(said), ['version a'])
})

test('a deletion waits for the file being written in its place', () => {
  const s = start({ 1: 'a' })
  R.settle(s, look({ 2: 'a|2' }), 0)
  assert.deepEqual(R.settle(s, look({ 2: 'a|3' }), 3000).changes, [])
  assert.deepEqual(until(s, look({ 2: 'a|3' }), 6000).map(said), ['version a'])
})

test('a save followed by a rename settles as both', () => {
  const s = start({ 1: 'a' })
  R.settle(s, look({ 1: 'a|2' }), 0)
  assert.deepEqual(until(s, look({ 1: 'b|2' }), 1000).map(said).sort(), ['renamed a > b', 'version b'])
})

test('a change that is undone before it settles leaves nothing', () => {
  const s = start({ 1: 'a' })
  R.settle(s, look({ 1: 'b' }), 0)
  assert.deepEqual(until(s, look({ 1: 'a' }), 3000), [])
})

test('a file dated in the future is still listed', () => {
  assert.deepEqual(run({}, { 1: 'a|1|99999999999999' }), ['added a'])
})

const many = (n, dir, from = 0) => Object.fromEntries(Array.from({ length: n }, (_, i) => [from + i, `${dir}/${i}`]))

test('thirty files moved between folders are moves at once', () => {
  const before = { ...many(30, 'a'), 900: 'a/stays' }
  const s = start(before)
  const after = look({ ...many(30, 'b'), 900: 'a/stays' })
  R.settle(s, after, 0)
  const r = R.settle(s, after, 3000)
  assert.equal(r.changes.length, 30)
  assert.ok(r.changes.every((c) => c.kind === 'moved'))
})

test('twenty or more missing files wait a minute', () => {
  const s = start(many(20, 'a'))
  const none = look({})
  for (let t = 0; t < 60000; t += 3000) assert.deepEqual(R.settle(s, none, t).changes, [])
  assert.equal(R.settle(s, none, 60000).changes.length, 20)
})

test('a folder that comes back within the minute says nothing', () => {
  const s = start(many(20, 'a'))
  R.settle(s, look({}), 0)
  R.settle(s, look({}), 30000)
  assert.deepEqual(until(s, look(many(20, 'a')), 33000), [])
})

test('replacing two hundred rendered frames is not held as a mass deletion', () => {
  const s = start(many(200, 'f'))
  const after = look(Object.fromEntries(Object.entries(many(200, 'f', 1000)).map(([k, v]) => [k, v + '|9|9'])))
  R.settle(s, after, 0)
  assert.equal(R.settle(s, after, 3000).changes.length, 200)
})

test('a folder that cannot be read keeps what is known in it', () => {
  const s = start({ 1: 'a/1', 2: 'a/in/2', 3: 'ab/3' })
  assert.deepEqual(until(s, look({}, ['a'])).map(said), ['deleted ab/3'])
  assert.ok(s.known.has('1') && s.known.has('2'))
})

/* ---------- What is followed ---------- */

test('sync, system and half-written files are ignored', () => {
  for (const n of ['.debris', '.git', '.svn']) assert.ok(R.ignoredDir(n), n)
  for (const n of ['.megaignore', 'Thumbs.db', 'desktop.ini', '.DS_Store', '~$brief.docx', 'x.tmp', 'x.CRDOWNLOAD', 'x.part']) assert.ok(R.ignoredFile(n), n)
  for (const n of ['a.png', 'template', 'part.fbx']) assert.ok(!R.ignoredFile(n), n)
})

test('engine caches are ignored only beside their project', () => {
  assert.deepEqual(R.cacheDirs(['Saved', 'Content', 'Ember.uproject', 'DerivedDataCache']).sort(), ['deriveddatacache', 'saved'])
  assert.deepEqual(R.cacheDirs(['Saved', 'Content']), [])
  assert.deepEqual(R.cacheDirs(['Assets', 'ProjectSettings', 'Library', 'Logs']).sort(), ['library', 'logs'])
  assert.deepEqual(R.cacheDirs(['Assets', 'Library']), [])
})

test('files that become ignored leave without a change', () => {
  const s = start({ 1: 'Saved/log', 2: 'a' })
  R.forget(s, ['Saved'])
  assert.deepEqual(until(s, look({ 2: 'a' })), [])
})

/* ---------- Where a folder may be ---------- */

const ctx = { home: 'C:\\Users\\Me', windows: 'C:\\Windows', data: 'C:\\Users\\Me\\AppData\\Roaming\\Daykey', linked: ['D:\\Mega\\Ember'] }
test('folders that are refused, and why', () => {
  const no = (p) => R.refuse(p, ctx)
  assert.equal(no('D:\\'), 'drive')
  assert.equal(no('c:\\users\\me'), 'home')
  assert.equal(no('C:\\Users'), 'home')
  assert.equal(no('C:\\Windows\\Temp'), 'windows')
  assert.equal(no('c:\\users\\me\\appdata\\roaming\\daykey\\x'), 'data')
  assert.equal(no('C:\\Users\\Me\\AppData'), 'data')
  assert.equal(no('d:\\mega\\ember'), 'linked')
  assert.equal(no('D:\\Mega'), 'linked')
  assert.equal(no('D:\\Mega\\Ember\\Textures'), 'linked')
  assert.equal(no('\\\\server\\share\\x'), 'volume')
  assert.equal(no('D:\\Mega\\Ember 2'), null)
  assert.equal(no('C:\\Users\\Me\\MEGA\\Ember'), null)
})

test('the same folder moved keeps at least half of its paths', () => {
  const known = look({ 1: 'a', 2: 'b', 3: 'c', 4: 'd' }).files
  assert.ok(R.sameFolder(known, look({ 8: 'A', 9: 'b' }).files))
  assert.ok(!R.sameFolder(known, look({ 9: 'b' }).files))
  assert.ok(R.sameFolder(new Map(), look({}).files))
})

test('after a move, files are matched by path and ids start over', () => {
  const s = start({ 1: 'a', 2: 'b', 3: 'c' })
  const l = look({ 11: 'a', 12: 'b|2', 13: 'd' })
  R.rebase(s, l.files)
  assert.deepEqual(until(s, l).map(said).sort(), ['added d', 'deleted c', 'version b'])
})

/* ---------- Entries ---------- */

const ch = (kind, path, x = {}) => ({ kind, path, id: 'i' + path, size: 1, mtime: 1, ...x })
const T = Date.parse('2026-11-29T12:00:00Z')

test('ten of the same change in one folder are one entry', () => {
  const nine = Array.from({ length: 9 }, (_, i) => ch('added', `f/${i}`))
  assert.equal(R.addEntries([], nine, T).length, 9)
  const ten = R.addEntries([], [...nine, ch('added', 'f/9')], T)
  assert.equal(ten.length, 1)
  assert.equal(ten[0].count, 10)
  assert.equal(ten[0].names.length, 10)
})

test('a slow render gathers into one entry, and a late one starts again', () => {
  let e = []
  for (let i = 0; i < 40; i++) e = R.addEntries(e, [ch('added', `f/${i}`)], T + i * 60000)
  assert.equal(e.length, 1)
  assert.equal(e[0].count, 40)
  assert.equal(Date.parse(e[0].at), T + 39 * 60000)
  e = R.addEntries(e, [ch('added', 'f/late')], T + 39 * 60000 + 600001)
  assert.equal(e.length, 2)
  assert.equal(e[0].path, 'f/late')
})

test('a batch counts a file saved twice once, and lists 500 names at most', () => {
  let e = R.addEntries([], Array.from({ length: 12 }, (_, i) => ch('version', `f/${i}`)), T)
  e = R.addEntries(e, [ch('version', 'f/3')], T + 1000)
  assert.equal(e[0].count, 12)
  e = R.addEntries([], Array.from({ length: 700 }, (_, i) => ch('added', `f/${i}`)), T)
  assert.equal(e[0].names.length, 500)
  assert.equal(e[0].count, 700)
})

test('renames and folder moves are never gathered into a batch that loses where they came from', () => {
  const e = R.addEntries([], Array.from({ length: 12 }, (_, i) => ch('renamed', `f/${i}`, { from: `f/old${i}` })), T)
  assert.equal(e.length, 1)
  assert.deepEqual([e[0].names[0].path, e[0].names[0].from], ['f/0', 'f/old0'])
  const d = R.addEntries([], Array.from({ length: 12 }, (_, i) => ch('folderRenamed', `n${i}`, { from: `o${i}`, count: 3 })), T)
  assert.equal(d.length, 12)
})

test('newest first, 5,000 at most, and nothing older than 90 days', () => {
  let e = R.addEntries([], [ch('added', 'old')], T - 91 * 86400000)
  e = R.addEntries(e, [ch('added', 'a'), ch('deleted', 'b')], T)
  assert.deepEqual(e.map((x) => x.path).sort(), ['a', 'b'])
  let big = []
  for (let i = 0; i < 5010; i++) big.push({ id: 'e' + i, at: new Date(T).toISOString(), kind: 'added', path: `d${i}/x`, file: 'f' })
  assert.equal(R.addEntries(big, [ch('added', 'q/z')], T).length, 5000)
})

test('changes found at the start are kept apart from ones seen happening', () => {
  const e = R.addEntries([], [...Array.from({ length: 10 }, (_, i) => ch('added', `f/${i}`, { closed: true })), ...Array.from({ length: 10 }, (_, i) => ch('added', `f/n${i}`))], T)
  assert.equal(e.length, 2)
  assert.deepEqual(e.map((x) => !!x.closed).sort(), [false, true])
})

/* ---------- Opening and copying ---------- */

test('programs and scripts are known by their last extension, whatever the case', () => {
  for (const n of ['a.exe', 'A.BAT', 'x.png.lnk', 'x.ps1', 'x.py', 'x.url', 'x.exe ', 'x.exe.', 'x.msi', 'x.hta', 'x.scr', 'x.js', 'x.jar', 'x.reg', 'x.appref-ms', 'x.chm', 'x.msix', 'x.iso', 'x.pyc', 'x.pyo', 'x.pyzw', 'x.psc1', 'x.xbap', 'x.diagpkg', 'x.msu', 'x.vsix', 'x.sh', 'x.ahk', 'x.rb', 'x.pl', 'x.wsc', 'x.jsx', 'x.mzp', 'x.rdp']) assert.ok(R.isProgram(n), n)
  for (const n of ['a.png', 'a.uproject', 'a.blend', 'a.exe.png', 'a.uasset', 'exe', 'a.json', 'a.ma']) assert.ok(!R.isProgram(n), n)
})

test('a folder name made from an asset cannot leave the folder or be a device', () => {
  assert.equal(R.folderName('NS_Fireball'), 'NS_Fireball')
  assert.equal(R.folderName('..'), 'Untitled')
  assert.equal(R.folderName('a/b\\c'), 'a b c')
  assert.equal(R.folderName('con'), '_con')
  assert.equal(R.folderName('COM1.x'), '_COM1.x')
  assert.equal(R.folderName('end. '), 'end')
})

test('numbered names for a copy', () => {
  assert.equal(R.numbered('a.png', 1), 'a.png')
  assert.equal(R.numbered('a.png', 2), 'a (2).png')
  assert.equal(R.numbered('.env', 2), '.env (2)')
  assert.equal(R.numbered('a.tar.gz', 3), 'a.tar (3).gz')
})

test('fifty thousand files settle quickly', () => {
  const n = 50000
  const s = start(Object.fromEntries(Array.from({ length: n }, (_, i) => [i, `d${i % 100}/${i}`])))
  const after = look(Object.fromEntries(Array.from({ length: n }, (_, i) => [i + n, `d${i % 100}/${i}|2|2`])))
  const t = Date.now()
  R.settle(s, after, 0)
  const { changes } = R.settle(s, after, 3000)
  assert.equal(changes.length, n)
  R.addEntries([], changes, T)
  assert.ok(Date.now() - t < 5000, `${Date.now() - t} ms`)
})

test('an old file kept aside waits for the new one that is still being written', () => {
  const s = start({ 1: 'a' })
  R.settle(s, look({ 1: 'old' }), 0)
  assert.deepEqual(R.settle(s, look({ 1: 'old', 2: 'a|2' }), 3000).changes, [])
  assert.deepEqual(until(s, look({ 1: 'old', 2: 'a|2' }), 6000).map(said).sort(), ['added old', 'version a'])
})

/* ---------- Found in review ---------- */

/** Several looks, 3 seconds apart, then the last one until it settles. */
const through = (state, ...looks) => {
  const out = []
  let t = 0
  for (const l of looks) { out.push(...R.settle(state, l, t).changes); t += 3000 }
  return [...out, ...until(state, looks.at(-1), t)].map(said).sort()
}

test('files that come back in parts after a mass disappearance were never deleted', () => {
  const all = many(60, 'a')
  const part = Object.fromEntries(Object.entries(all).slice(0, 50))
  const s = start(all)
  for (let t = 0; t <= 12000; t += 3000) assert.deepEqual(R.settle(s, look({}), t).changes, [])
  for (let t = 13000; t < 40000; t += 3000) assert.deepEqual(R.settle(s, look(part), t).changes, [])
  assert.deepEqual(until(s, look(all), 40000), [])
})

test('sixty files downloaded again elsewhere, five at a time, are sixty moves', () => {
  const s = start(Object.fromEntries(Array.from({ length: 60 }, (_, i) => [i, `a/${i}|5|${i}`])))
  const out = []
  for (let n = 0; n <= 60; n += 5) out.push(...R.settle(s, look(Object.fromEntries(Array.from({ length: n }, (_, i) => [1000 + i, `b/${i}|5|${i}`]))), n * 600).changes)
  out.push(...until(s, look(Object.fromEntries(Array.from({ length: 60 }, (_, i) => [1000 + i, `b/${i}|5|${i}`]))), 40000))
  assert.deepEqual(out.filter((c) => c.kind === 'deleted' || c.kind === 'added'), [])
  assert.ok(out.every((c) => c.kind === 'moved' || c.kind === 'folderMoved' || c.kind === 'folderRenamed'))
})

test('a file that is there is never reported as deleted', () => {
  const s = start({ 1: 'doc', 2: 'new' })
  const out = through(s, look({ 1: 'old', 2: 'doc' }), look({ 2: 'doc' }))
  assert.ok(!out.includes('deleted doc'), out.join())
  assert.ok(out.includes('renamed new > doc'))
})

test('a rolling backup beside a file is not a deletion on every save', () => {
  assert.deepEqual(run({ 1: 'doc.skp|5', 2: 'doc.skb|4' }, { 1: 'doc.skb|5', 3: 'doc.skp|6' }), ['version doc.skb', 'version doc.skp'])
})

test('whatever order things happen in, the words match the disk', () => {
  // A seeded shuffle of renames, replace-saves, deletions and additions, looked at in the middle.
  let seed = 7
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n) }
  for (let round = 0; round < 4000; round++) {
    const names = ['a', 'b', 'c', 'd']
    const disk = new Map()
    let id = 1
    for (const n of names.slice(0, 3)) disk.set(n, [String(id++), 1])
    const snap = () => look(Object.fromEntries([...disk].map(([p, [i, v]]) => [i, `${p}|${v}|${v}`])))
    const s = R.blankState(snap().files)
    const out = []
    let t = 0
    for (let step = 0; step < 6; step++) {
      const p = names[rnd(4)], q = names[rnd(4)], what = rnd(4)
      if (what === 0 && disk.has(p) && p !== q) { disk.set(q, disk.get(p)); disk.delete(p) }
      else if (what === 1) disk.delete(p)
      else if (what === 2) disk.set(p, [String(id++), 2 + step])
      else if (disk.has(p)) disk.set(p, [disk.get(p)[0], 20 + step])
      t += [0, 1500, 3000, 4000][rnd(4)]
      const l = snap()
      const r = R.settle(s, l, t)
      for (const c of r.changes) {
        const there = disk.has(c.path)
        if (c.kind === 'deleted') assert.ok(!there, `round ${round}: deleted ${c.path} which is there`)
        else assert.ok(there, `round ${round}: ${c.kind} ${c.path} which is not there`)
      }
      const kinds = new Map()
      for (const c of r.changes) kinds.set(c.path, [...(kinds.get(c.path) || []), c.kind])
      for (const [k, v] of kinds) assert.ok(!(v.includes('deleted') && v.length > 1), `round ${round}: ${k} ${v}`)
      out.push(...r.changes)
    }
    const end = until(s, snap(), t + 3000)
    for (const c of end) assert.equal(disk.has(c.path), c.kind !== 'deleted', `round ${round}: ${c.kind} ${c.path}`)
    assert.deepEqual([...s.known.values()].map((f) => f.path).sort(), [...disk.keys()].sort(), `round ${round}`)
  }
})

test('ten saves of one file stay ten rows, not a batch of one', () => {
  let e = []
  for (let i = 0; i < 12; i++) e = R.addEntries(e, [ch('version', 'boss.blend')], T + i * 30000)
  assert.equal(e.length, 12)
  e = []
  for (let i = 0; i < 2; i++) e = R.addEntries(e, Array.from({ length: 5 }, (_, n) => ch('version', `f/${n}`)), T + i * 30000)
  assert.equal(e.length, 10)
})

test('frames rendered again and again are counted once, past 500 too', () => {
  let e = []
  for (let i = 0; i < 3; i++) e = R.addEntries(e, Array.from({ length: 600 }, (_, n) => ch('version', `f/${n}`)), T + i * 60000)
  assert.equal(e.length, 1)
  assert.equal(e[0].count, 600)
  assert.equal(e[0].names.length, 500)
})

test('a batch keeps its id when more joins it, and each file its own time', () => {
  let e = R.addEntries([], Array.from({ length: 12 }, (_, n) => ch('added', `f/${n}`)), T)
  const id = e[0].id
  e = R.addEntries(e, [ch('added', 'f/12')], T + 60000)
  assert.equal(e[0].id, id)
  assert.equal(e[0].names.find((n) => n.path === 'f/0').t, T)
  assert.equal(e[0].names.find((n) => n.path === 'f/12').t, T + 60000)
})

test('hundreds of renamed folders are named quickly', () => {
  const s = start(Object.fromEntries(Array.from({ length: 50000 }, (_, i) => [i, `shot_${i % 500}/${i}`])))
  const after = look(Object.fromEntries(Array.from({ length: 50000 }, (_, i) => [i, `sh_${i % 500}/${i}`])))
  R.settle(s, after, 0)
  const t = Date.now()
  const { changes } = R.settle(s, after, 3000)
  assert.ok(Date.now() - t < 1500, `${Date.now() - t} ms`)
  assert.equal(changes.length, 500)
  const t2 = Date.now()
  R.addEntries([], Array.from({ length: 50000 }, (_, i) => ch('deleted', `d${i % 5000}/${i}`)), T)
  assert.ok(Date.now() - t2 < 1000, `${Date.now() - t2} ms`)
})

test('a folder that cannot be read and whose parent was renamed loses nothing', () => {
  const s = start({ 1: 'a/p/1', 2: 'a/2' })
  const l = { ...look({ 2: 'z/2' }, ['z/p']), dirs: new Set(['', 'z']) }
  assert.deepEqual(until(s, l).map(said), ['moved a/2 > z/2'])
  const back = { ...look({ 1: 'z/p/1', 2: 'z/2' }), dirs: new Set(['', 'z', 'z/p']) }
  assert.deepEqual(until(s, back, 1e6).map(said), ['moved a/p/1 > z/p/1'])
})

test('a replace-save that changes the case of a name is a new version', () => {
  assert.deepEqual(run({ 1: 'Foo.png' }, { 2: 'foo.png|2' }), ['version foo.png'])
})

test('a new id alone is worth saving', () => {
  const s = start({ 1: 'a' })
  R.settle(s, look({ 2: 'a' }), 0)
  const r = R.settle(s, look({ 2: 'a' }), 3000)
  assert.deepEqual([r.changes, r.dirty], [[], true])
  assert.deepEqual([...r.ids], [['1', '2']])
})
