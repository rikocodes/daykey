// Hold the app open until pending work is done, then let it quit.
function quitAfter(app, done) {
  let finished = false
  app.on('will-quit', (e) => {
    if (finished) return
    e.preventDefault()
    // Asked for again on a later turn: while Electron is still announcing this quit it ignores a new one.
    done().then(() => setImmediate(() => {
      finished = true
      app.quit()
    }))
  })
}

module.exports = { quitAfter }
