// Runs real Electron: how quitting behaves is decided by Electron itself.
const test = require('node:test')
const assert = require('node:assert')
const path = require('node:path')
const { spawn } = require('node:child_process')
const electron = require('electron')
const { tempDir } = require('./fixtures/temp.cjs')

function run(how) {
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  const userData = tempDir('quit')
  const child = spawn(electron, [path.join(__dirname, 'fixtures', 'quit-main.cjs'), how, userData], { env, stdio: 'ignore' })
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.kill()
      resolve('still running')
    }, 15000)
    child.on('exit', () => {
      clearTimeout(timer)
      resolve('exited')
    })
  })
}

test('app.quit() with a window open ends the process', async () => {
  assert.strictEqual(await run('quit'), 'exited')
})

test('closing the last window ends the process', async () => {
  assert.strictEqual(await run('close'), 'exited')
})
