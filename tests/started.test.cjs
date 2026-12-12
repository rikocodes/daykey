const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const path = require('node:path')
const { tokenFrom, markerPath, createMarkers } = require('../electron/started.cjs')
const { tempDir } = require('./fixtures/temp.cjs')

const A = 'a'.repeat(32)
const B = '0123456789abcdef0123456789abcdef'
const temp = () => tempDir('started-test')

test('reads a well-formed token', () => {
  assert.strictEqual(tokenFrom(['Daykey.exe', '--flag', `--update-token=${B}`]), B)
})

test('ignores anything else', () => {
  for (const argv of [[], ['--update-token='], [`--update-token=${'a'.repeat(31)}`], [`--update-token=${'A'.repeat(32)}`], [`--update-token=..\\..\\${A}`], [`--update-token=${A}x`], [`update-token=${A}`]]) {
    assert.strictEqual(tokenFrom(argv), null, JSON.stringify(argv))
  }
})

test('the marker stays inside the temp folder', () => {
  assert.strictEqual(markerPath('C:\\Temp', A), path.join('C:\\Temp', `daykey-started-${A}`))
})

test('markers wait for the data to load, then are written', () => {
  const dir = temp()
  const markers = createMarkers(dir)
  markers.add([`--update-token=${A}`])
  assert.deepStrictEqual(fs.readdirSync(dir), [])
  markers.loaded()
  assert.deepStrictEqual(fs.readdirSync(dir), [`daykey-started-${A}`])
})

test('a second launch after loading gets its marker at once', () => {
  const dir = temp()
  const markers = createMarkers(dir)
  markers.loaded()
  markers.add([`--update-token=${B}`])
  assert.deepStrictEqual(fs.readdirSync(dir), [`daykey-started-${B}`])
})

test('a second launch before loading is kept too', () => {
  const dir = temp()
  const markers = createMarkers(dir)
  markers.add([`--update-token=${A}`])
  markers.add([`--update-token=${B}`])
  markers.add(['Daykey.exe'])
  markers.loaded()
  assert.strictEqual(fs.readdirSync(dir).length, 2)
})
