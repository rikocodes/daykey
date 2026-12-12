const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const made = []
// Each test file is a process of its own, so this runs once its tests are done. On failure too.
process.on('exit', () => {
  for (const dir of made) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
    } catch {
      /* something a test started still has it open */
    }
  }
})

/** A throwaway folder, removed when the test file ends. */
function tempDir(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `daykey-${name}-`))
  made.push(dir)
  return dir
}

module.exports = { tempDir }
