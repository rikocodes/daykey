const test = require('node:test')
const assert = require('node:assert')
const { listMega, isCloudLink } = require('../electron/storage.cjs')

// Nodes the way megajs builds them: linked to a parent, listed by id.
function account() {
  const s = { files: {} }
  const add = (nodeId, name, parent, over = {}) => {
    const n = { nodeId, name, parent, directory: false, size: 10, timestamp: 1700000000, ...over }
    if (n.directory) n.children = []
    s.files[nodeId] = n
    if (parent) parent.children.push(n)
    return n
  }
  const dir = (id, name, parent) => add(id, name, parent, { directory: true })
  s.root = dir('ROOT', 'Cloud Drive')
  s.trash = dir('BIN', 'Rubbish Bin')
  const refs = dir('D1', 'Refs', s.root)
  const fire = dir('D2', 'Fire', refs)
  add('F1', 'b.png', s.root)
  add('F2', 'a10.png', s.root)
  add('F3', 'a2.png', s.root)
  add('F4', 'explosion_ref.mov', fire, { size: 5000 })
  add('F5', 'old explosion.mov', s.trash)
  return { s, add, dir, refs, fire }
}

test('listMega: folders first, names in natural order', () => {
  const r = listMega(account().s, {})
  assert.deepStrictEqual(r.items.map((x) => x.name), ['Refs', 'a2.png', 'a10.png', 'b.png'])
  assert.deepStrictEqual(r.items[0], { id: 'D1', name: 'Refs', dir: true, size: 0, at: new Date(1700000000000).toISOString() })
  assert.deepStrictEqual(r.path, [])
  assert.strictEqual(r.more, 0)
})

test('listMega: inside a folder, with the way back', () => {
  const r = listMega(account().s, { folder: 'D2' })
  assert.deepStrictEqual(r.path, [{ id: 'D1', name: 'Refs' }, { id: 'D2', name: 'Fire' }])
  assert.deepStrictEqual(r.items.map((x) => [x.name, x.size]), [['explosion_ref.mov', 5000]])
})

test('listMega: search covers the whole account except the bin, and says where a match is', () => {
  const r = listMega(account().s, { q: 'EXPLO' })
  assert.deepStrictEqual(r.items.map((x) => [x.id, x.in]), [['F4', 'Refs / Fire']])
})

test('listMega: a folder that is gone is reported, and the bin can’t be browsed', () => {
  assert.throws(() => listMega(account().s, { folder: 'NOPE' }), (e) => e.code === 'notfound')
  assert.throws(() => listMega(account().s, { folder: 'BIN' }), (e) => e.code === 'notfound')
  assert.throws(() => listMega(account().s, { folder: 'F1' }), (e) => e.code === 'notfound')
})

test('listMega: names MEGA can’t decrypt are left out', () => {
  const { s, add } = account()
  add('F9', null, s.root)
  assert.ok(!listMega(s, {}).items.some((x) => x.id === 'F9'))
})

test('listMega: a long list is cut, and says how much is missing', () => {
  const { s, add } = account()
  for (let i = 0; i < 600; i++) add('X' + i, `frame.${i}.exr`, s.root)
  const r = listMega(s, {})
  assert.strictEqual(r.items.length, 500)
  assert.strictEqual(r.more, 104)
})

test('isCloudLink: only https on Google Drive, Docs and MEGA', () => {
  for (const u of ['https://drive.google.com/file/d/x/view', 'https://docs.google.com/document/d/x', 'https://mega.nz/file/x#k', 'https://mega.co.nz/#!x!k']) assert.strictEqual(isCloudLink(u), true, u)
  for (const u of ['http://drive.google.com/x', 'https://drive.google.com.evil.com/', 'https://u:p@drive.google.com/x', 'https://drive.google.com:8443/x', 'file:///c:/x.exe', 'javascript:1', '', null, undefined, {}]) assert.strictEqual(isCloudLink(u), false, String(u))
})
