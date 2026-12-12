const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const path = require('node:path')
const { readData, writeData, backupData, idle } = require('../electron/datafile.cjs')
const { tempDir } = require('./fixtures/temp.cjs')

function scratch(content) {
  const dir = tempDir('data')
  const file = path.join(dir, 'dailies-data.json')
  if (content !== undefined) fs.writeFileSync(file, content)
  return { dir, file }
}

test('missing file', async () => {
  assert.deepStrictEqual(await readData(scratch().file), { status: 'missing' })
})

test('empty file is unreadable', async () => {
  assert.deepStrictEqual(await readData(scratch('').file), { status: 'unreadable' })
})

test('broken or non-object JSON is unreadable', async () => {
  for (const bad of ['{', 'null', '[]', '{}', '"x"', '{"version":"1"}', '{"version":0}']) {
    assert.strictEqual((await readData(scratch(bad).file)).status, 'unreadable', bad)
  }
})

test('a path that cannot be read as a file is unreadable, not missing', async () => {
  const { dir } = scratch()
  assert.strictEqual((await readData(dir)).status, 'unreadable')
})

test('higher version is newer', async () => {
  assert.deepStrictEqual(await readData(scratch('{"version":2}').file), { status: 'newer' })
})

test('BOM is accepted', async () => {
  assert.deepStrictEqual(await readData(scratch('﻿{"version":1,"tasks":[]}').file), { status: 'ok', data: { version: 1, tasks: [] } })
})

test('writeData writes and creates the folder', async () => {
  const file = path.join(scratch().dir, 'deeper', 'dailies-data.json')
  assert.strictEqual(await writeData(file, { version: 1, n: 1 }), true)
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { version: 1, n: 1 })
})

test('writeData leaves unreadable and newer files byte for byte', async () => {
  for (const content of ['{ half a fi', '', '{"version":2,"future":true}']) {
    const { file } = scratch(content)
    await assert.rejects(writeData(file, { version: 1 }))
    assert.strictEqual(fs.readFileSync(file, 'utf8'), content)
  }
})

test('overlapping writes end with the last one, and a refused write does not block the next', async () => {
  const { file } = scratch()
  const writes = Array.from({ length: 20 }, (_, n) => writeData(file, { version: 1, n }))
  await Promise.all(writes)
  assert.strictEqual(JSON.parse(fs.readFileSync(file, 'utf8')).n, 19)
  const blocked = scratch('broken').file
  await assert.rejects(writeData(blocked, { version: 1 }))
  await writeData(file, { version: 1, n: 99 })
  assert.strictEqual(JSON.parse(fs.readFileSync(file, 'utf8')).n, 99)
})

test('backupData keeps the three newest', async () => {
  const { dir, file } = scratch('{"version":1}')
  const old = new Date('2020-01-01')
  fs.utimesSync(file, old, old)
  for (const [i, v] of ['0.3.0', '0.4.0', '0.5.0', '0.6.0'].entries()) {
    await backupData(file, v)
    const when = new Date(Date.now() - (10 - i) * 60000)
    fs.utimesSync(path.join(dir, `dailies-data.before-${v}.json`), when, when)
  }
  await backupData(file, '0.7.0')
  assert.deepStrictEqual(fs.readdirSync(dir).filter((f) => f.includes('before')).sort(), [
    'dailies-data.before-0.5.0.json',
    'dailies-data.before-0.6.0.json',
    'dailies-data.before-0.7.0.json',
  ])
})

test('backupData does nothing when there is no data file', async () => {
  const { dir, file } = scratch()
  await backupData(file, '0.3.0')
  assert.deepStrictEqual(fs.readdirSync(dir), [])
})

test('idle resolves only after pending writes are on disk', async () => {
  const { file } = scratch()
  writeData(file, { version: 1, n: 7 })
  await idle()
  assert.strictEqual(JSON.parse(fs.readFileSync(file, 'utf8')).n, 7)
})
