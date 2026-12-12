import test from 'node:test'
import assert from 'node:assert'
import { handInError, noChoiceMessage, resolveChoice } from '../src/lib/handIn.ts'

test('handInError copy for each code', () => {
  assert.strictEqual(handInError('forbidden', 'Kitsu', 'WFA'), 'Kitsu didn’t let you set WFA. Your studio may not allow it. Change it there')
  assert.strictEqual(handInError('network', 'Kitsu', 'WFA'), 'Couldn’t reach Kitsu. Set WFA there yourself')
  assert.strictEqual(handInError('invalid', 'Jira', 'In Review'), 'Jira wants more details for this step. Finish it there')
  assert.strictEqual(handInError('notransition', 'Jira', 'In Review', 'FX-12'), 'Jira can’t move FX-12 to In Review from its current step. Move it there')
  assert.strictEqual(handInError('notransition', 'Jira', 'In Review'), 'Jira can’t move this issue to In Review from its current step. Move it there')
  assert.strictEqual(handInError('auth', 'ftrack', 'Pending Review'), 'ftrack didn’t accept the saved sign-in. Reconnect it in Settings')
  assert.strictEqual(handInError('server', 'ftrack', 'Pending Review'), 'ftrack didn’t take the change. Set Pending Review there yourself')
})

test('noChoiceMessage points to Settings', () => {
  assert.strictEqual(noChoiceMessage('Northlight'), 'Ticked here only. Choose what ticking sets for Northlight in Settings')
})

test('resolveChoice prefers the pick, then the suggestion', () => {
  const options = [{ id: 'a', name: 'WIP' }, { id: 'b', name: 'WFA' }]
  assert.deepStrictEqual(resolveChoice({ id: 'a', name: 'WIP' }, { ok: true }), { id: 'a', name: 'WIP' })
  assert.deepStrictEqual(resolveChoice(undefined, { ok: true, options, suggested: 'b' }), { id: 'b', name: 'WFA' })
})

test('resolveChoice is null when the fetch failed or there is no suggestion', () => {
  assert.strictEqual(resolveChoice(undefined, { ok: false }), null)
  assert.strictEqual(resolveChoice(undefined, { ok: true, options: [{ id: 'a', name: 'WIP' }], suggested: null }), null)
  assert.strictEqual(resolveChoice(undefined, { ok: true, options: [], suggested: 'gone' }), null)
})
