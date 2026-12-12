import { test } from 'node:test'
import assert from 'node:assert/strict'
import { changeText, entryTitle, refusalText, timeline, type TeamEntry, type TeamItem } from '../src/lib/team.ts'

const e = (at: string, x: Partial<TeamEntry> = {}): TeamEntry => ({ id: at, at, kind: 'added', path: 'a', here: 'a', program: false, ...x })
const dayOf = (iso: string) => iso.slice(0, 10)
const flat = (items: TeamItem[]) => items.map((i) => (i.type === 'entry' ? i.e.at.slice(11, 16) : i.type === 'day' ? i.day : 'NEW'))

test('changes in words', () => {
  assert.equal(changeText({ kind: 'renamed', path: 'b.png', from: 'a.png' }), 'Renamed from a.png')
  assert.equal(changeText({ kind: 'moved', path: 'x/a.png', from: 'Textures/a.png' }), 'Moved from Textures')
  assert.equal(changeText({ kind: 'moved', path: 'x/a.png', from: 'a.png' }), 'Moved from the top folder')
  assert.equal(changeText({ kind: 'movedRenamed', path: 'x/b', from: 'y/a' }), 'Moved from y, was a')
  assert.equal(changeText({ kind: 'folderRenamed', path: 'Maps', from: 'Textures', count: 4 }), 'Folder renamed from Textures')
  assert.equal(changeText({ kind: 'renamed', path: 'b', count: 12 }), 'Renamed')
})

test('titles', () => {
  assert.equal(entryTitle({ kind: 'added', path: 'f/flip_0001.exr', count: 1200 }), 'flip_0001.exr and 1,199 more')
  assert.equal(entryTitle({ kind: 'added', path: 'f/a.png' }), 'a.png')
  assert.equal(entryTitle({ kind: 'folderMoved', path: 'x/Maps', count: 4 }), 'Maps')
})

test('every refusal says something of its own', () => {
  const codes = ['drive', 'home', 'windows', 'data', 'linked', 'volume', 'toomany', 'missing', undefined] as const
  assert.equal(new Set(codes.map((c) => refusalText(c, 'project'))).size, codes.length)
})

test('a heading for each day, and the line under what is new', () => {
  const list = [e('2026-11-29T14:00:00Z'), e('2026-11-29T11:00:00Z'), e('2026-11-28T09:00:00Z')]
  assert.deepEqual(flat(timeline(list, '2026-11-29T12:00:00Z', dayOf)), ['2026-11-29', '14:00', 'NEW', '11:00', '2026-11-28', '09:00'])
  assert.deepEqual(flat(timeline(list, '2026-11-28T20:00:00Z', dayOf)), ['2026-11-29', '14:00', '11:00', 'NEW', '2026-11-28', '09:00'])
})

test('no line when nothing is new, or when everything is', () => {
  const list = [e('2026-11-29T14:00:00Z')]
  assert.deepEqual(flat(timeline(list, '2026-11-29T15:00:00Z', dayOf)), ['2026-11-29', '14:00'])
  assert.deepEqual(flat(timeline(list, '2026-11-29T10:00:00Z', dayOf)), ['2026-11-29', '14:00'])
  assert.deepEqual(timeline([], '2026-11-29T10:00:00Z', dayOf), [])
})
