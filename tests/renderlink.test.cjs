const test = require('node:test')
const assert = require('node:assert')
const { clean, fillScript } = require('../electron/renderlink.cjs')

test('clean accepts paused', () => {
  assert.deepStrictEqual(clean({ event: 'paused', job: 'a' }), { event: 'paused', job: 'a' })
})

test('fillScript fills port and token', () => {
  const out = fillScript('DEFAULT_PORT = "__PORT__"\nDEFAULT_TOKEN = "__TOKEN__"\n', { port: 47615, token: 'abc' })
  assert.ok(out.includes('DEFAULT_PORT = "47615"'))
  assert.ok(out.includes('DEFAULT_TOKEN = "abc"'))
  assert.ok(!out.includes('__PORT__'))
})
