const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createTeam } = require('../electron/teamfolder.cjs')

const win = process.platform === 'win32'
const it = (name, fn) => test(name, { skip: !win && 'Windows only' }, async (t) => {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'daykey-team-')))
  const teams = []
  const box = {
    base, opened: [], revealed: [], time: Date.parse('2026-11-29T12:00:00Z'),
    root: path.join(base, 'Ember'), data: path.join(base, 'data'),
    p: (...x) => path.join(box.root, ...x),
    write: (rel, text = 'x') => { fs.mkdirSync(path.dirname(box.p(rel)), { recursive: true }); fs.writeFileSync(box.p(rel), text) },
    team: (over = {}) => {
      const made = createTeam({
        dir: box.data, home: path.join(base, 'home'), windows: 'C:\\Windows', volume: async () => true, auto: false, now: () => box.time, mono: () => box.time,
        openPath: async (p) => { box.opened.push(p); return '' }, reveal: (p) => box.revealed.push(p), onChange: () => {}, ...over,
      })
      teams.push(made)
      return made
    },
    /** Looks until nothing waits. */
    look: async (m, id = 's') => { for (let i = 0; i < 40; i++) { const r = await m.look(id); box.time += 3000; if (!r.pending) return } },
    list: (m, id = 's') => m.get(id, 100).entries.map((e) => `${e.kind} ${e.from ? e.from + ' > ' : ''}${e.path}${e.count ? ' x' + e.count : ''}`).sort(),
  }
  fs.mkdirSync(box.root, { recursive: true })
  fs.mkdirSync(box.data, { recursive: true })
  try {
    await fn(box, t)
  } finally {
    for (const m of teams) m.close()
    fs.rmSync(base, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 })
  }
})

const linked = async (b, over) => {
  const m = b.team(over)
  m.setActive(['s'])
  assert.deepEqual(await m.link('s', b.root), { ok: true })
  return m
}

it('the first look is the starting point', async (b) => {
  b.write('a.png')
  const m = await linked(b)
  await b.look(m)
  assert.deepEqual(b.list(m), [])
  assert.equal(m.get('s', 10).status, 'ok')
})

it('additions, edits, replace-saves, renames, moves and deletions on a real folder', async (b) => {
  for (const n of ['edit', 'save', 'ren', 'mov', 'del']) b.write(`${n}.txt`, n)
  const m = await linked(b)
  b.write('new.txt')
  fs.appendFileSync(b.p('edit.txt'), 'more')
  fs.writeFileSync(b.p('save.tmp'), 'saved again')
  fs.renameSync(b.p('save.tmp'), b.p('save.txt'))
  fs.renameSync(b.p('ren.txt'), b.p('renamed.txt'))
  fs.mkdirSync(b.p('sub'))
  fs.renameSync(b.p('mov.txt'), b.p('sub', 'mov.txt'))
  fs.unlinkSync(b.p('del.txt'))
  await b.look(m)
  assert.deepEqual(b.list(m), ['added new.txt', 'deleted del.txt', 'moved mov.txt > sub/mov.txt', 'renamed ren.txt > renamed.txt', 'version edit.txt', 'version save.txt'])
})

it('a renamed folder is one entry', async (b) => {
  for (let i = 0; i < 4; i++) b.write(`Textures/${i}.png`)
  const m = await linked(b)
  fs.renameSync(b.p('Textures'), b.p('Maps'))
  await b.look(m)
  assert.deepEqual(b.list(m), ['folderRenamed Textures > Maps x4'])
  assert.equal(m.get('s', 10).entries[0].here, 'Maps')
})

it('changes made while Daykey was closed are found, once, and say so', async (b) => {
  b.write('a.txt')
  const m = await linked(b)
  m.close()
  b.write('b.txt')
  const again = b.team()
  again.setActive(['s'])
  await b.look(again)
  assert.deepEqual(b.list(again), ['added b.txt'])
  assert.equal(again.get('s', 10).entries[0].closed, true)
  b.write('c.txt')
  await b.look(again)
  assert.ok(!again.get('s', 10).entries.find((e) => e.path === 'c.txt').closed)
  again.close()
  const third = b.team()
  third.setActive(['s'])
  await b.look(third)
  assert.deepEqual(b.list(third), ['added b.txt', 'added c.txt'])
})

it('quitting before a change settles reports it at the next start, once', async (b) => {
  const m = await linked(b)
  b.write('a.txt')
  await m.look('s')
  m.close()
  const again = b.team()
  again.setActive(['s'])
  await b.look(again)
  assert.deepEqual(b.list(again), ['added a.txt'])
})

it('a folder that goes away says nothing was deleted, and picks up where it was', async (b) => {
  for (let i = 0; i < 30; i++) b.write(`f/${i}.exr`)
  const m = await linked(b)
  fs.renameSync(b.root, b.root + ' gone')
  await b.look(m)
  assert.equal(m.get('s', 10).status, 'missing')
  assert.deepEqual(b.list(m), [])
  fs.renameSync(b.root + ' gone', b.root)
  b.write('f/new.exr')
  await b.look(m)
  assert.equal(m.get('s', 10).status, 'ok')
  assert.deepEqual(b.list(m), ['added f/new.exr'])
})

it('the same folder chosen somewhere else keeps its history and compares', async (b) => {
  for (let i = 0; i < 6; i++) b.write(`${i}.txt`)
  const m = await linked(b)
  b.write('early.txt')
  await b.look(m)
  const next = path.join(b.base, 'Moved here')
  fs.cpSync(b.root, next, { recursive: true, preserveTimestamps: true })
  fs.writeFileSync(path.join(next, 'late.txt'), 'x')
  assert.deepEqual(await m.link('s', next), { ok: true })
  await b.look(m)
  assert.deepEqual(b.list(m), ['added early.txt', 'added late.txt'])
})

it('a different folder is a new starting point and keeps the history', async (b) => {
  for (let i = 0; i < 6; i++) b.write(`${i}.txt`)
  const m = await linked(b)
  b.write('early.txt')
  await b.look(m)
  const next = path.join(b.base, 'Other')
  fs.mkdirSync(next)
  fs.writeFileSync(path.join(next, 'else.txt'), 'x')
  assert.deepEqual(await m.link('s', next), { ok: true })
  await b.look(m)
  assert.deepEqual(b.list(m), ['added early.txt'])
})

it('a new volume with other files asks before it goes on', async (b) => {
  for (let i = 0; i < 6; i++) b.write(`${i}.txt`)
  let dev = 1n
  const m = await linked(b, { devOf: () => dev })
  dev = 2n
  for (let i = 0; i < 6; i++) fs.unlinkSync(b.p(`${i}.txt`))
  b.write('other.txt')
  await b.look(m)
  assert.equal(m.get('s', 10).status, 'different')
  assert.deepEqual(b.list(m), [])
  await m.adopt('s')
  await b.look(m)
  assert.equal(m.get('s', 10).status, 'ok')
  assert.deepEqual(b.list(m), [])
})

it('cache folders, .debris and half-written files stay out, even if the project file blinks', async (b) => {
  b.write('Ember.uproject')
  b.write('Content/a.uasset')
  b.write('Saved/Logs/x.log')
  b.write('.debris/tmp/y')
  const m = await linked(b)
  fs.renameSync(b.p('Ember.uproject'), path.join(b.base, 'aside'))
  b.write('Saved/Logs/z.log')
  b.write('half.tmp')
  await b.look(m)
  assert.deepEqual(b.list(m), ['deleted Ember.uproject'])
})

it('links and junctions are not followed', async (b) => {
  const other = path.join(b.base, 'secret')
  fs.mkdirSync(other)
  fs.writeFileSync(path.join(other, 's.txt'), 'x')
  const m = await linked(b)
  fs.symlinkSync(other, b.p('way-out'), 'junction')
  await b.look(m)
  assert.deepEqual(b.list(m), [])
})

it('two names for one file do not flicker', async (b) => {
  b.write('a.txt')
  fs.linkSync(b.p('a.txt'), b.p('b.txt'))
  const m = await linked(b)
  await b.look(m)
  await b.look(m)
  assert.deepEqual(b.list(m), [])
})

it('folders that are refused', async (b) => {
  const m = await linked(b)
  m.setActive(['s', 't'])
  assert.deepEqual(await m.link('t', b.root), { ok: false, error: 'linked' })
  fs.mkdirSync(b.p('in'))
  assert.deepEqual(await m.link('t', b.p('in')), { ok: false, error: 'linked' })
  assert.deepEqual(await m.link('t', path.join(b.base, 'nope')), { ok: false, error: 'missing' })
  b.write('file.txt')
  assert.deepEqual(await m.link('t', b.p('file.txt')), { ok: false, error: 'missing' })
  assert.deepEqual(await m.link('../x', b.base), { ok: false, error: 'project' })
  const far = b.team({ dir: path.join(b.base, 'data2'), volume: async () => false })
  far.setActive(['s'])
  fs.mkdirSync(path.join(b.base, 'data2'))
  assert.deepEqual(await far.link('s', b.root), { ok: false, error: 'volume' })
  const small = b.team({ dir: path.join(b.base, 'data2'), max: 1 })
  small.setActive(['s'])
  b.write('two.txt')
  assert.deepEqual(await small.link('s', b.root), { ok: false, error: 'toomany' })
})

it('a junction to a linked folder is the same folder', async (b) => {
  const m = await linked(b)
  m.setActive(['s', 't'])
  const alias = path.join(b.base, 'alias')
  fs.symlinkSync(b.root, alias, 'junction')
  assert.deepEqual(await m.link('t', alias), { ok: false, error: 'linked' })
})

it('an archived project is not followed and gives its folder up', async (b) => {
  const m = await linked(b)
  m.setActive(['t'])
  assert.deepEqual(m.list(), [])
  assert.deepEqual(await m.link('t', b.root), { ok: true })
  m.setActive(['s', 't'])
  assert.deepEqual(m.list().map((x) => x.id), ['t'])
})

it('past the limit it stops, and later goes on comparing', async (b) => {
  b.write('1.txt')
  const m = await linked(b, { max: 2 })
  b.write('2.txt')
  b.write('3.txt')
  await b.look(m)
  assert.equal(m.get('s', 10).status, 'toomany')
  assert.deepEqual(b.list(m), [])
  fs.unlinkSync(b.p('3.txt'))
  await b.look(m)
  assert.equal(m.get('s', 10).status, 'ok')
  assert.deepEqual(b.list(m), ['added 2.txt'])
})

it('an unreadable history is set aside and starts again', async (b) => {
  b.write('a.txt')
  const m = await linked(b)
  m.close()
  const f = path.join(b.data, 'team', 's.json')
  fs.writeFileSync(f, '{"version":1,"known":[[')
  const again = b.team()
  again.setActive(['s'])
  await b.look(again)
  assert.equal(again.get('s', 10).restarted, true)
  assert.deepEqual(b.list(again), [])
  assert.ok(fs.readdirSync(path.join(b.data, 'team')).some((n) => n.startsWith('s.unreadable')))
  b.write('b.txt')
  await b.look(again)
  assert.deepEqual(b.list(again), ['added b.txt'])
})

it('a missing history file is a new starting point, not hundreds of additions', async (b) => {
  b.write('a.txt')
  const m = await linked(b)
  m.close()
  fs.unlinkSync(path.join(b.data, 'team', 's.json'))
  const again = b.team()
  again.setActive(['s'])
  await b.look(again)
  assert.deepEqual(b.list(again), [])
})

it('remove forgets everything, undo brings it back, and the files stay', async (b) => {
  b.write('a.txt')
  const m = await linked(b)
  b.write('b.txt')
  await b.look(m)
  m.unlink('s')
  assert.deepEqual(m.list(), [])
  assert.ok(!fs.existsSync(path.join(b.data, 'team', 's.json')))
  m.undo('s')
  assert.deepEqual(b.list(m), ['added b.txt'])
  await b.look(m)
  assert.deepEqual(b.list(m), ['added b.txt'])
  m.unlink('s')
  assert.ok(fs.existsSync(b.p('a.txt')))
})

it('clear drops every link and history', async (b) => {
  const m = await linked(b)
  m.clear()
  assert.deepEqual(m.list(), [])
  const again = b.team()
  again.setActive(['s'])
  assert.deepEqual(again.list(), [])
})

/* ---------- Opening ---------- */

const entry = (m, p) => m.get('s', 100).entries.find((e) => e.path === p)

it('a row opens the file where it is now', async (b) => {
  const m = await linked(b)
  b.write('a.png')
  await b.look(m)
  const e = entry(m, 'a.png')
  fs.renameSync(b.p('a.png'), b.p('b.png'))
  await b.look(m)
  assert.equal(entry(m, 'a.png').here, 'b.png')
  assert.deepEqual(await m.open('s', e.id), { ok: true })
  assert.deepEqual(b.opened, [b.p('b.png')])
})

it('a program is shown in its folder instead', async (b) => {
  const m = await linked(b)
  b.write('setup.EXE')
  await b.look(m)
  assert.equal(entry(m, 'setup.EXE').program, true)
  assert.deepEqual(await m.open('s', entry(m, 'setup.EXE').id), { ok: true, revealed: true })
  assert.deepEqual([b.opened, b.revealed], [[], [b.p('setup.EXE')]])
})

it('nothing outside the folder opens, whatever is asked', async (b) => {
  const m = await linked(b)
  b.write('sub/a.txt')
  await b.look(m)
  const e = entry(m, 'sub/a.txt')
  for (const name of ['../../secret.txt', 'C:/Windows/win.ini', '..\\x', 'nope.txt']) assert.equal((await m.open('s', e.id, name)).ok, false, name)
  assert.equal((await m.open('s', 'made-up')).ok, false)
  // The folder it was in is swapped for a junction that leads out.
  const other = path.join(b.base, 'secret')
  fs.mkdirSync(other)
  fs.writeFileSync(path.join(other, 'a.txt'), 'x')
  fs.rmSync(b.p('sub'), { recursive: true })
  fs.symlinkSync(other, b.p('sub'), 'junction')
  assert.equal((await m.open('s', e.id)).ok, false)
  assert.deepEqual(b.opened, [])
})

it('a file that is gone does not open', async (b) => {
  const m = await linked(b)
  b.write('a.txt')
  await b.look(m)
  const e = entry(m, 'a.txt')
  fs.unlinkSync(b.p('a.txt'))
  assert.deepEqual(await m.open('s', e.id), { ok: false, error: 'nofile' })
  await b.look(m)
  assert.equal(entry(m, 'a.txt').here, null)
})

it('a batch lists its names and opens one of them', async (b) => {
  const m = await linked(b)
  for (let i = 0; i < 12; i++) b.write(`f/${i}.exr`)
  await b.look(m)
  const [e] = m.get('s', 10).entries
  assert.equal(e.count, 12)
  assert.equal(e.names, undefined)
  assert.deepEqual(m.names('s', e.id).map((n) => n.path).slice(0, 3), ['f/0.exr', 'f/1.exr', 'f/2.exr'])
  assert.deepEqual(await m.open('s', e.id, 'f/7.exr'), { ok: true })
  assert.deepEqual(b.opened, [b.p('f', '7.exr')])
})

/* ---------- Attached files ---------- */

it('an attached file knows its latest change until it is opened', async (b) => {
  b.write('a.png')
  const m = await linked(b)
  assert.deepEqual(m.files([b.p('a.png'), 'D:\\else.png']), { [b.p('a.png')]: { project: 's', change: null } })
  fs.appendFileSync(b.p('a.png'), 'x')
  await b.look(m)
  const up = b.p('a.png').toUpperCase()
  assert.equal(m.files([up])[up].change.kind, 'version')
  b.time += 1000
  assert.deepEqual(await m.openPath(b.p('a.png')), { ok: true })
  assert.equal(m.files([b.p('a.png')])[b.p('a.png')].change, null)
})

it('openPath leaves files outside the folder to the caller', async (b) => {
  const m = await linked(b)
  assert.equal(await m.openPath(path.join(b.base, 'x.exe')), null)
  b.write('x.bat')
  assert.deepEqual(await m.openPath(b.p('x.bat')), { ok: true, revealed: true })
  // Reached through a junction from outside, it is still the team's file.
  const alias = path.join(b.base, 'alias')
  fs.symlinkSync(b.root, alias, 'junction')
  assert.deepEqual(await m.openPath(path.join(alias, 'x.bat')), { ok: true, revealed: true })
  assert.deepEqual(b.opened, [])
})

/* ---------- Copying in ---------- */

it('copies go in a folder named after the asset and never over a file', async (b) => {
  const m = await linked(b)
  const src = path.join(b.base, 'ref.png')
  fs.writeFileSync(src, 'one')
  const a = await m.copy('s', 'NS_Fireball', [src])
  assert.deepEqual(a.files.map((f) => f.path), [b.p('NS_Fireball', 'ref.png')])
  fs.writeFileSync(src, 'two')
  const c = await m.copy('s', 'NS_Fireball', [src])
  assert.equal(c.files[0].name, 'ref (2).png')
  assert.equal(fs.readFileSync(b.p('NS_Fireball', 'ref.png'), 'utf8'), 'one')
  assert.equal(fs.readFileSync(b.p('NS_Fireball', 'ref (2).png'), 'utf8'), 'two')
})

it('copying to the folder itself, a file already in it, and one that is missing', async (b) => {
  const m = await linked(b)
  b.write('here.png')
  const src = path.join(b.base, 'ref.png')
  fs.writeFileSync(src, 'one')
  const r = await m.copy('s', null, [src, b.p('here.png'), path.join(b.base, 'nope.png')])
  assert.deepEqual(r.files.map((f) => f.path), [b.p('ref.png'), b.p('here.png')])
  assert.deepEqual(r.failed, ['nope.png'])
})

it('a copy cannot leave the folder through a name or a junction', async (b) => {
  const m = await linked(b)
  const src = path.join(b.base, 'ref.png')
  fs.writeFileSync(src, 'one')
  const r = await m.copy('s', '..\\..', [src])
  assert.ok(r.files[0].path.startsWith(b.root + path.sep))
  const other = path.join(b.base, 'secret')
  fs.mkdirSync(other)
  fs.symlinkSync(other, b.p('NS_X'), 'junction')
  const out = await m.copy('s', 'NS_X', [src])
  assert.deepEqual([out.files, fs.readdirSync(other)], [[], []])
})

/* ---------- On its own ---------- */

it('it notices by itself', async (b) => {
  let hits = 0
  const m = await linked(b, { auto: true, now: Date.now, mono: undefined, onChange: () => hits++ })
  b.write('a.txt')
  for (let i = 0; i < 100 && !m.get('s', 10).entries.length; i++) await new Promise((r) => setTimeout(r, 200))
  assert.deepEqual(b.list(m), ['added a.txt'])
  assert.ok(hits > 0)
})

it('5,000 files', async (b) => {
  for (let i = 0; i < 5000; i++) { if (i % 100 === 0) fs.mkdirSync(b.p(`d${i / 100}`)); fs.writeFileSync(b.p(`d${Math.floor(i / 100)}`, `${i}`), 'x') }
  const m = await linked(b)
  b.write('d3/extra')
  await b.look(m)
  assert.deepEqual(b.list(m), ['added d3/extra'])
  assert.equal(m.get('s', 10).files, 5001)
})

it('a project file that arrives later takes its caches out without a word', async (b) => {
  b.write('Saved/x.log')
  b.write('a.txt')
  const m = await linked(b)
  b.write('Ember.uproject')
  await b.look(m)
  assert.deepEqual(b.list(m), ['added Ember.uproject'])
})

/* ---------- Found in review ---------- */

it('a program attached from the folder is not run once its project is archived, or before anything is active', async (b) => {
  const m = await linked(b)
  b.write('x.exe')
  m.setActive([])
  assert.deepEqual(await m.openPath(b.p('x.exe')), { ok: true, revealed: true })
  m.close()
  const again = b.team()
  assert.deepEqual(await again.openPath(b.p('x.exe')), { ok: true, revealed: true })
  assert.deepEqual(b.opened, [])
})

it('a program reached through a junction inside the folder is not run', async (b) => {
  const m = await linked(b)
  const other = path.join(b.base, 'other')
  fs.mkdirSync(other)
  fs.writeFileSync(path.join(other, 'x.bat'), 'x')
  fs.symlinkSync(other, b.p('way'), 'junction')
  const r = await m.openPath(b.p('way', 'x.bat'))
  assert.ok(r && (r.revealed || !r.ok))
  assert.deepEqual(b.opened, [])
})

it('a history file that is only locked is waited for, never replaced', async (b) => {
  b.write('a.txt')
  const m = await linked(b)
  b.write('b.txt')
  await b.look(m)
  m.close()
  const f = path.join(b.data, 'team', 's.json')
  const before = fs.readFileSync(f, 'utf8')
  const read = fs.readFileSync
  fs.readFileSync = (p, ...x) => { if (p === f) throw Object.assign(new Error('busy'), { code: 'EBUSY' }); return read(p, ...x) }
  let again
  try {
    again = b.team()
    again.setActive(['s'])
    b.write('c.txt')
    await again.look('s')
    b.time += 3000
    await again.look('s')
    assert.equal(again.get('s', 10).status, 'looking')
  } finally {
    fs.readFileSync = read
  }
  assert.equal(fs.readFileSync(f, 'utf8'), before)
  await b.look(again)
  assert.deepEqual(b.list(again), ['added b.txt', 'added c.txt'])
  assert.equal(again.get('s', 10).restarted, false)
})

it('a links file that is only locked is not replaced', async (b) => {
  const m = await linked(b)
  m.close()
  const f = path.join(b.data, 'dailies-team.json')
  const before = fs.readFileSync(f, 'utf8')
  const read = fs.readFileSync
  fs.readFileSync = (p, ...x) => { if (p === f) throw Object.assign(new Error('busy'), { code: 'EBUSY' }); return read(p, ...x) }
  let again
  try {
    again = b.team()
    again.setActive(['s', 't'])
    const other = path.join(b.base, 'Other')
    fs.mkdirSync(other)
    await again.link('t', other)
  } finally {
    fs.readFileSync = read
  }
  assert.equal(fs.readFileSync(f, 'utf8'), before)
  again.setActive(['s'])
  assert.deepEqual(again.list().map((x) => x.id), ['s'])
})

it('an attached file does not change again because a sibling joined its batch', async (b) => {
  const m = await linked(b)
  for (let i = 0; i < 12; i++) b.write(`f/${i}.exr`)
  await b.look(m)
  b.time += 1000
  await m.openPath(b.p('f', '0.exr'))
  b.write('f/12.exr')
  await b.look(m)
  assert.equal(m.get('s', 5).entries[0].count, 13)
  assert.equal(m.files([b.p('f', '0.exr')])[b.p('f', '0.exr')].change, null)
  assert.ok(m.files([b.p('f', '12.exr')])[b.p('f', '12.exr')].change)
})

it('rows and batch names follow a replace-save and a rename', async (b) => {
  const m = await linked(b)
  b.write('a.png')
  for (let i = 0; i < 12; i++) b.write(`f/${i}.exr`)
  await b.look(m)
  fs.writeFileSync(b.p('a.tmp'), 'again')
  fs.renameSync(b.p('a.tmp'), b.p('a.png'))
  await b.look(m)
  fs.renameSync(b.p('a.png'), b.p('b.png'))
  fs.renameSync(b.p('f'), b.p('g'))
  await b.look(m)
  b.write('a.png')
  await b.look(m)
  const rows = m.get('s', 50).entries
  assert.equal(rows.find((e) => e.kind === 'added' && e.path === 'a.png' && e.here === 'b.png')?.here, 'b.png')
  const batch = rows.find((e) => e.kind === 'added' && e.count === 12)
  assert.equal(m.names('s', batch.id)[3].here, 'g/3.exr')
  assert.deepEqual(await m.open('s', batch.id, 'f/3.exr'), { ok: true })
})

it('files that could not be read at the start are taken in without a word', async (b) => {
  b.write('p/1.txt')
  b.write('2.txt')
  const readdir = fs.promises.readdir
  fs.promises.readdir = (p, ...x) => (p === b.p('p') ? Promise.reject(Object.assign(new Error('no'), { code: 'EACCES' })) : readdir(p, ...x))
  let m
  try {
    m = await linked(b)
    await b.look(m)
  } finally {
    fs.promises.readdir = readdir
  }
  m.close()
  const again = b.team()
  again.setActive(['s'])
  await b.look(again)
  assert.deepEqual(b.list(again), [])
  b.write('p/3.txt')
  await b.look(again)
  assert.deepEqual(b.list(again), ['added p/3.txt'])
})

it('a folder that was away starts its waiting over when it is back', async (b) => {
  for (let i = 0; i < 25; i++) b.write(`f/${i}`)
  const m = await linked(b)
  fs.rmSync(b.p('f'), { recursive: true })
  await m.look('s')
  fs.renameSync(b.root, b.root + ' gone')
  await m.look('s')
  b.time += 3600000
  fs.renameSync(b.root + ' gone', b.root)
  await m.look('s')
  assert.deepEqual(b.list(m), [])
})

it('Use this folder forgets the old folder’s caches, and waits for a look that works', async (b) => {
  b.write('Assets/a')
  b.write('ProjectSettings/p')
  b.write('Library/x')
  let dev = 1n
  const m = await linked(b, { devOf: () => dev })
  dev = 2n
  fs.rmSync(b.root, { recursive: true })
  b.write('other/1')
  b.write('Library/brick.png')
  await b.look(m)
  assert.equal(m.get('s', 10).status, 'different')
  fs.renameSync(b.root, b.root + ' gone')
  await m.adopt('s')
  fs.renameSync(b.root + ' gone', b.root)
  await b.look(m)
  assert.equal(m.get('s', 10).status, 'different')
  await m.adopt('s')
  await b.look(m)
  b.write('Library/wood.png')
  await b.look(m)
  assert.deepEqual(b.list(m), ['added Library/wood.png'])
  assert.equal(m.get('s', 10).files, 3)
})

it('Change keeps what is new and since when', async (b) => {
  for (let i = 0; i < 4; i++) b.write(`${i}`)
  const m = await linked(b)
  const { seenAt, linkedAt } = m.get('s', 1)
  b.time += 60000
  const next = path.join(b.base, 'Next')
  fs.cpSync(b.root, next, { recursive: true, preserveTimestamps: true })
  await m.link('s', next)
  assert.deepEqual([m.get('s', 1).seenAt, m.get('s', 1).linkedAt], [seenAt, linkedAt])
})

it('nothing is copied into a folder that isn’t the right one', async (b) => {
  for (let i = 0; i < 4; i++) b.write(`${i}`)
  let dev = 1n
  const m = await linked(b, { devOf: () => dev })
  dev = 2n
  for (let i = 0; i < 4; i++) fs.unlinkSync(b.p(`${i}`))
  b.write('other')
  await b.look(m)
  const src = path.join(b.base, 'ref.png')
  fs.writeFileSync(src, 'x')
  assert.equal((await m.copy('s', null, [src])).ok, false)
})

it('clear leaves nothing behind, and goes on past a file it cannot remove', async (b) => {
  const m = await linked(b)
  m.setActive(['s', 't'])
  const other = path.join(b.base, 'Other')
  fs.mkdirSync(other)
  await m.link('t', other)
  fs.writeFileSync(path.join(b.data, 'dailies-team.unreadable-1.json'), '{}')
  const rm = fs.rmSync
  let stuck = path.join(b.data, 'team', 's.json')
  fs.rmSync = (p, ...x) => { if (p === stuck) throw Object.assign(new Error('busy'), { code: 'EPERM' }); return rm(p, ...x) }
  let r
  try { r = m.clear() } finally { fs.rmSync = rm }
  assert.equal(r.ok, false)
  assert.deepEqual(fs.readdirSync(b.data).filter((n) => n.startsWith('dailies-team')), [])
  stuck = ''
  assert.equal(m.clear().ok, true)
  assert.ok(!fs.existsSync(path.join(b.data, 'team')))
  assert.deepEqual(await m.link('s', b.root), { ok: false, error: 'project' })
})

it('removing a folder while another is being chosen wins', async (b) => {
  b.write('a')
  const m = await linked(b)
  const other = path.join(b.base, 'Other')
  fs.mkdirSync(other)
  const p = m.link('s', other)
  m.unlink('s')
  assert.equal((await p).ok, false)
  assert.deepEqual(m.list(), [])
})

it('removing a folder while a file in it opens does no harm', async (b) => {
  const m = await linked(b, { openPath: async () => { m2.unlink('s'); return '' } })
  const m2 = m
  b.write('a.txt')
  assert.deepEqual(await m.openPath(b.p('a.txt')), { ok: true })
})

it('deleting one of two names for a file is a deletion', async (b) => {
  b.write('a.txt')
  fs.linkSync(b.p('a.txt'), b.p('b.txt'))
  const m = await linked(b)
  fs.unlinkSync(b.p('a.txt'))
  await b.look(m)
  assert.deepEqual(b.list(m), ['deleted a.txt'])
})

it('a project brought back later in the day was not closed', async (b) => {
  const m = await linked(b)
  m.setActive([])
  b.time += 3600000
  b.write('a.txt')
  m.setActive(['s'])
  await b.look(m)
  assert.equal(m.get('s', 5).entries[0].closed, undefined)
})

it('the clock being set back stops nothing', async (b) => {
  let wall = b.time
  const m = await linked(b, { now: () => wall })
  b.write('a.txt')
  await m.look('s')
  wall -= 3600000
  b.time += 3000
  await m.look('s')
  assert.deepEqual(b.list(m), ['added a.txt'])
})

it('a swapped folder is watched again', async (b) => {
  const m = await linked(b, { auto: true, now: Date.now, mono: undefined })
  await new Promise((r) => setTimeout(r, 4000))
  fs.renameSync(b.root, b.root + ' old')
  fs.mkdirSync(b.root)
  await m.look('s')
  await new Promise((r) => setTimeout(r, 3000))
  b.write('a.txt')
  for (let i = 0; i < 100 && !m.get('s', 10).entries.length; i++) await new Promise((r) => setTimeout(r, 200))
  assert.deepEqual(b.list(m), ['added a.txt'])
})

it('a download in progress causes no looking', async (b) => {
  let looks = 0
  const m = await linked(b, { auto: true, now: Date.now, mono: undefined, onLook: () => looks++ })
  await new Promise((r) => setTimeout(r, 2500))
  b.write('big.crdownload')
  b.write('.git/x')
  await new Promise((r) => setTimeout(r, 6000))
  const after = looks
  for (let i = 0; i < 10; i++) { fs.appendFileSync(b.p('big.crdownload'), 'x'.repeat(1000)); fs.appendFileSync(b.p('.git', 'x'), 'y'); await new Promise((r) => setTimeout(r, 300)) }
  await new Promise((r) => setTimeout(r, 2500))
  assert.equal(looks, after)
})

it('a folder that is back hours after the start did not change while Daykey was closed', async (b) => {
  const m = await linked(b)
  m.close()
  fs.renameSync(b.root, b.root + ' gone')
  const again = b.team()
  again.setActive(['s'])
  await again.look('s')
  b.time += 5 * 3600000
  fs.renameSync(b.root + ' gone', b.root)
  b.write('a.txt')
  await b.look(again)
  assert.deepEqual(b.list(again), ['added a.txt'])
  assert.equal(again.get('s', 5).entries[0].closed, undefined)
})
