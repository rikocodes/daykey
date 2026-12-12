// A minimal Electron app using the real quit handling. argv: <how to quit> <user data folder>
const { app, BrowserWindow } = require('electron')
const { quitAfter } = require('../../electron/quit.cjs')

const [how, userData] = process.argv.slice(-2)
app.setPath('userData', userData)
quitAfter(app, () => Promise.resolve())
app.on('window-all-closed', () => app.quit())
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false })
  await win.loadURL('data:text/html,ok')
  setImmediate(() => (how === 'quit' ? app.quit() : win.close()))
})
