// How an updated Daykey tells the installer that it opened: it leaves a marker file
// named after a token the installer passed on the command line.
const fs = require('node:fs')
const path = require('node:path')

// Strictly hex, so the token can never steer where the file is written.
const ARG = /^--update-token=([0-9a-f]{32})$/

const tokenFrom = (argv) => argv.map((a) => ARG.exec(a)).find(Boolean)?.[1] ?? null

const markerPath = (tempDir, token) => path.join(tempDir, `daykey-started-${token}`)

/** Tokens wait until the data has loaded; later ones are answered at once. */
function createMarkers(tempDir) {
  const waiting = new Set()
  let ready = false
  const write = () => {
    for (const token of waiting) {
      try {
        fs.writeFileSync(markerPath(tempDir, token), 'ok')
      } catch {
        /* the installer then treats the update as failed and restores the old version */
      }
    }
    waiting.clear()
  }
  return {
    add(argv) {
      const token = tokenFrom(argv)
      if (token) waiting.add(token)
      if (ready) write()
    },
    loaded() {
      ready = true
      write()
    },
  }
}

module.exports = { tokenFrom, markerPath, createMarkers }
