const test = require('node:test')
const assert = require('node:assert')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

const python = ['python', 'python3', 'py'].find((cmd) => spawnSync(cmd, ['--version']).status === 0)
const dir = path.join(__dirname, '..', 'integrations', 'unreal')

test('the Unreal script helpers work without Unreal', { skip: !python && 'Python not installed' }, () => {
  const code = [
    'import sys, json',
    `sys.path.insert(0, ${JSON.stringify(dir)})`,
    'import daykey_render_link as d',
    "print(json.dumps([d.payload('frame','SEQ_Intro','r1',120,30,2.5), d.payload('done','a','r1',None,None,None),",
    '  d.sec_per_frame(60,0), d.sec_per_frame(60,30), d.should_send(5,5,10,0), d.should_send(6,5,1,0), d.should_send(6,5,2,0)]))',
  ].join('\n')
  const r = spawnSync(python, ['-I', '-B', '-c', code], { encoding: 'utf8' })
  assert.strictEqual(r.status, 0, r.stderr)
  assert.deepStrictEqual(JSON.parse(r.stdout), [
    { event: 'frame', job: 'SEQ_Intro', id: 'r1', frames: 120, done: 30, secPerFrame: 2.5 },
    { event: 'done', job: 'a', id: 'r1' },
    null,
    2.0,
    false,
    false,
    true,
  ])
})

const run = (scenario) => {
  const r = spawnSync(python, ['-I', '-B', path.join(__dirname, 'fixtures', 'fake_unreal_queue.py'), scenario, dir], { encoding: 'utf8' })
  assert.strictEqual(r.status, 0, r.stderr)
  return JSON.parse(r.stdout.trim().split(/\r?\n/).pop())
}

test('the Unreal script reports every job in a queue', { skip: !python && 'Python not installed' }, () => {
  assert.deepStrictEqual(run('queue'), [['start', 'SEQ_A'], ['frame', 'SEQ_A'], ['done', 'SEQ_A'], ['start', 'SEQ_B']])
})

test('a cancelled Unreal render is reported as cancelled', { skip: !python && 'Python not installed' }, () => {
  assert.deepStrictEqual(run('cancel'), [['start', 'SEQ_C'], ['frame', 'SEQ_C'], ['cancelled', 'SEQ_C']])
})
