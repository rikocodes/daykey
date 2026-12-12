import test from 'node:test'
import assert from 'node:assert'
import { groupTasks } from '../src/lib/taskGroups.ts'

const t = (id: string, date: string | null) => ({ id, date })
const names = (groups: [string, { id: string }[]][]) => groups.filter(([, l]) => l.length).map(([n, l]) => [n, l.map((x) => x.id)])

test('midweek, each task lands in the group for its day', () => {
  // Wednesday 25 November; the week ends on Sunday 29.
  const days = { today: '2026-11-25', tomorrow: '2026-11-26', weekEnd: '2026-11-29' }
  const tasks = [t('a', '2026-11-24'), t('b', '2026-11-25'), t('c', '2026-11-26'), t('d', '2026-11-27'), t('e', '2026-11-29'), t('f', '2026-11-30'), t('g', null)]
  assert.deepStrictEqual(names(groupTasks(tasks, days)), [
    ['Overdue', ['a']], ['Today', ['b']], ['Tomorrow', ['c']], ['Later this week', ['d', 'e']], ['Later', ['f']], ['Someday', ['g']],
  ])
})

test('on Sunday, tomorrow is past the end of the week and still listed once', () => {
  const days = { today: '2026-11-29', tomorrow: '2026-11-30', weekEnd: '2026-11-29' }
  assert.deepStrictEqual(names(groupTasks([t('a', '2026-11-30'), t('b', '2026-12-01')], days)), [['Tomorrow', ['a']], ['Later', ['b']]])
})

test('on Saturday, tomorrow is the last day of the week and listed once', () => {
  const days = { today: '2026-11-28', tomorrow: '2026-11-29', weekEnd: '2026-11-29' }
  assert.deepStrictEqual(names(groupTasks([t('a', '2026-11-29'), t('b', '2026-11-30')], days)), [['Tomorrow', ['a']], ['Later', ['b']]])
})
