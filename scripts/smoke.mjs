import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'

const { markerPath } = createRequire(import.meta.url)('../electron/started.cjs')

/** The built app must open and read its data before anyone is offered it. */
export async function smokeStart(exe) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'daykey-smoke-'))
  const token = crypto.randomBytes(16).toString('hex')
  const marker = markerPath(os.tmpdir(), token)
  const env = { ...process.env, DAILIES_APP_DATA: data }
  delete env.DAILIES_USER_DATA
  delete env.ELECTRON_RUN_AS_NODE
  const app = spawn(exe, [`--update-token=${token}`], { env, stdio: 'ignore' })
  try {
    for (let i = 0; i < 300 && !fs.existsSync(marker) && app.exitCode === null; i++) await new Promise((r) => setTimeout(r, 200))
    if (!fs.existsSync(marker)) throw new Error('The built app did not start. Nothing was signed.')
  } finally {
    app.kill()
    await new Promise((r) => setTimeout(r, 1500))
    fs.rmSync(marker, { force: true })
    fs.rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
  }
}
