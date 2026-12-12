const { app, BrowserWindow, clipboard, dialog, ipcMain, nativeTheme, Notification, powerMonitor, safeStorage, shell } = require('electron')
const crypto = require('node:crypto')
const connectors = require('./connectors.cjs')
const google = require('./google.cjs')
const storage = require('./storage.cjs')
const renderlink = require('./renderlink.cjs')
const flamenco = require('./flamenco.cjs')
const activity = require('./activity.cjs')
const unreal = require('./unreal.cjs')
const datafile = require('./datafile.cjs')
const { createTeam } = require('./teamfolder.cjs')
const { quitAfter } = require('./quit.cjs')
const { createMarkers } = require('./started.cjs')
const { createUpdater } = require('./update.cjs')
const { REPO, PUBLIC_KEYS } = require('./update-config.cjs')
const { spawn } = require('node:child_process')
const path = require('node:path')
const fs = require('node:fs')

// Tests run against a throwaway data folder, never the real one.
if (process.env.DAILIES_USER_DATA) app.setPath('userData', process.env.DAILIES_USER_DATA)
else {
  // Daykey was called Dailies. Data saved under that name stays where it is: the sign-in keys
  // are tied to the folder, so nothing is moved. (Tests point DAILIES_APP_DATA at a scratch folder.)
  const base = process.env.DAILIES_APP_DATA || app.getPath('appData')
  const former = path.join(base, 'dailies')
  if (fs.existsSync(path.join(former, 'dailies-data.json'))) app.setPath('userData', former)
  else if (process.env.DAILIES_APP_DATA) app.setPath('userData', path.join(base, 'Daykey'))
}

// One Daykey per data folder: two would save over each other.
const primary = app.requestSingleInstanceLock()
const markers = createMarkers(app.getPath('temp'))
markers.add(process.argv)
app.on('second-instance', (_e, argv) => {
  markers.add(argv)
  if (!mainWindow) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
})

const DATA_FILE = () => path.join(app.getPath('userData'), 'dailies-data.json')
const SECRETS_FILE = () => path.join(app.getPath('userData'), 'dailies-connections.json')
const devUrl = process.env.VITE_DEV_SERVER_URL

nativeTheme.themeSource = 'dark'

let mainWindow = null
const toPage = (channel, payload) => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload)
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: '#141413',
    title: 'Daykey',
    icon: path.join(__dirname, 'icon.ico'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#141413', symbolColor: '#b9b6ac', height: 36 },
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  })

  mainWindow = win
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null
    activity.stop()
  })
  win.once('ready-to-show', () => win.show())
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })

  if (devUrl) win.loadURL(devUrl)
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
}

ipcMain.handle('data:load', () => datafile.readData(DATA_FILE()))
ipcMain.handle('data:save', (_e, data) => datafile.writeData(DATA_FILE(), data))
ipcMain.handle('data:reveal', () => shell.showItemInFolder(DATA_FILE()))
ipcMain.handle('app:loaded', () => markers.loaded())

// A save sent as the window closes is still being written; let it finish before leaving.
quitAfter(app, datafile.idle)

// Held until dismissed: a notification that gets garbage-collected loses its click handler.
const liveNotifications = new Set()
ipcMain.handle('notify', (e, { title, body }) => {
  if (!Notification.isSupported()) return
  const n = new Notification({ title, body, silent: false })
  liveNotifications.add(n)
  n.on('click', () => {
    const win = BrowserWindow.fromWebContents(e.sender)
    if (!win || win.isDestroyed()) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  })
  n.on('close', () => liveNotifications.delete(n))
  n.show()
})

ipcMain.handle('data:path', () => DATA_FILE())
ipcMain.handle('app:info', () => ({ version: app.getVersion(), electron: process.versions.electron, windows: require('node:os').release() }))

/* Connected apps. Tokens, passwords and private calendar addresses are kept
   in their own file, encrypted with the Windows account (DPAPI) when available.
   The page only ever sees a connection id. */
async function readSecrets() {
  try {
    return JSON.parse(await fs.promises.readFile(SECRETS_FILE(), 'utf8'))
  } catch {
    return {}
  }
}
async function writeSecrets(all) {
  const file = SECRETS_FILE()
  await fs.promises.mkdir(path.dirname(file), { recursive: true })
  await fs.promises.writeFile(file + '.tmp', JSON.stringify(all), 'utf8')
  await fs.promises.rename(file + '.tmp', file)
}
function seal(obj) {
  const raw = JSON.stringify(obj)
  return safeStorage.isEncryptionAvailable() ? { enc: safeStorage.encryptString(raw).toString('base64') } : { plain: raw }
}
function unseal(rec) {
  if (!rec) return null
  return JSON.parse(rec.enc ? safeStorage.decryptString(Buffer.from(rec.enc, 'base64')) : rec.plain)
}

ipcMain.handle('conn:connect', async (_e, { provider, secret }) => {
  const res = await connectors.run(provider, 'connect', secret)
  if (!res.ok) return res
  const id = crypto.randomUUID()
  const all = await readSecrets()
  all[id] = { provider, ...seal(secret) }
  await writeSecrets(all)
  return { ...res, id }
})

ipcMain.handle('conn:sync', async (_e, { id }) => {
  const rec = (await readSecrets())[id]
  if (!rec) return { ok: false, error: 'missing' }
  if (rec.provider === 'gcal') {
    const client = google.loadClient(app.getPath('userData'))
    if (!client) return { ok: false, error: 'noclient' }
    return google.run(() => google.sync({ id, secret: unseal(rec), client }))
  }
  if (storage.PROVIDERS[rec.provider]) {
    return google.run(async () => {
      const { p, ctx } = await storageCtx(id)
      return { kind: 'storage', ...(await p.info(ctx)) }
    })
  }
  return connectors.run(rec.provider, 'sync', unseal(rec))
})

/* Google Calendar sign-in (two-way). */
ipcMain.handle('google:available', () => !!google.loadClient(app.getPath('userData')))

ipcMain.handle('google:signIn', async (e, opts) => {
  const kind = opts && opts.kind === 'drive' ? 'drive' : 'calendar'
  const client = google.loadClient(app.getPath('userData'))
  if (!client) return { ok: false, error: 'noclient' }
  const open = process.env.DAILIES_OAUTH_NO_BROWSER === '1' ? (url) => fetch(url).then(() => {}) : (url) => shell.openExternal(url)
  const res = await google.run(() => google.signIn(client, open, kind))
  const win = BrowserWindow.fromWebContents(e.sender)
  if (win) {
    if (win.isMinimized()) win.restore()
    win.focus()
  }
  if (!res.ok) return res
  const provider = kind === 'drive' ? 'gdrive' : 'gcal'
  const all = await readSecrets()
  // Signing in again with an account that is already connected refreshes that connection
  // instead of adding a second copy of it.
  const email = String(res.secret.email || '').toLowerCase()
  const same = email && Object.keys(all).find((k) => {
    if (all[k].provider !== provider) return false
    try {
      return String(unseal(all[k]).email || '').toLowerCase() === email
    } catch {
      return false
    }
  })
  const id = same || crypto.randomUUID()
  all[id] = { provider, ...seal(res.secret) }
  await writeSecrets(all)
  if (same) {
    google.forget(id)
    storage.forget(id)
  }
  return { ok: true, id, account: res.secret.email, existing: !!same }
})

ipcMain.handle('google:cancel', () => google.cancel())

ipcMain.handle('google:mutate', async (_e, { id, op }) => {
  const rec = (await readSecrets())[id]
  if (!rec) return { ok: false, error: 'missing' }
  const client = google.loadClient(app.getPath('userData'))
  if (!client) return { ok: false, error: 'noclient' }
  return google.run(() => google.mutate({ id, secret: unseal(rec), client }, op))
})

ipcMain.handle('conn:complete', async (_e, { id, extId, choice }) => {
  const rec = (await readSecrets())[id]
  if (!rec) return { ok: false, error: 'missing' }
  return connectors.run(rec.provider, 'complete', unseal(rec), extId, choice)
})

ipcMain.handle('conn:statuses', async (_e, { id }) => {
  const rec = (await readSecrets())[id]
  if (!rec) return { ok: false, error: 'missing' }
  return connectors.run(rec.provider, 'statuses', unseal(rec))
})

ipcMain.handle('conn:remove', async (_e, { id }) => {
  const all = await readSecrets()
  delete all[id]
  await writeSecrets(all)
  google.forget(id)
  storage.forget(id)
  return { ok: true }
})

/* ---------- Cloud storage: Google Drive and MEGA ---------- */

async function storageCtx(id) {
  const rec = (await readSecrets())[id]
  if (!rec) throw new google.GError('missing')
  const p = storage.PROVIDERS[rec.provider]
  if (!p) throw new google.GError('unsupported')
  const ctx = { id, secret: unseal(rec) }
  if (rec.provider === 'gdrive') {
    ctx.client = google.loadClient(app.getPath('userData'))
    if (!ctx.client) throw new google.GError('noclient')
  }
  return { p, ctx, provider: rec.provider }
}

ipcMain.handle('mega:connect', async (_e, creds) =>
  google.run(async () => {
    const { secret } = await storage.megaLogin(creds || {})
    const id = crypto.randomUUID()
    const all = await readSecrets()
    all[id] = { provider: 'mega', ...seal(secret) }
    await writeSecrets(all)
    return { id, account: secret.email }
  }),
)

async function describe(paths) {
  const out = []
  for (const p of paths || []) {
    const st = await fs.promises.stat(p).catch(() => null)
    if (st && st.isFile()) out.push({ path: p, name: path.basename(p), size: st.size })
  }
  return out
}

ipcMain.handle('files:pick', async (e) => {
  // Tests can't click through the system file dialog.
  if (process.env.DAILIES_TEST_PICK) return describe(process.env.DAILIES_TEST_PICK.split(path.delimiter))
  const win = BrowserWindow.fromWebContents(e.sender)
  const r = await dialog.showOpenDialog(win, { title: 'Attach files', properties: ['openFile', 'multiSelections'] })
  return r.canceled ? [] : describe(r.filePaths)
})

ipcMain.handle('files:describe', (_e, paths) => describe(Array.isArray(paths) ? paths.slice(0, 50) : []))

ipcMain.handle('files:upload', async (e, { connId, file, folder, uploadId }) =>
  google.run(async () => {
    const st = await fs.promises.stat(file).catch(() => null)
    if (!st || !st.isFile()) throw new google.GError('nofile')
    const { p, ctx } = await storageCtx(connId)
    const send = (sent, total) => { if (!e.sender.isDestroyed()) e.sender.send('files:progress', { uploadId, sent, total }) }
    const out = await p.upload(ctx, {
      name: path.basename(file),
      size: st.size,
      mime: storage.mimeOf(file),
      folder: [storage.ROOT, ...(folder || []).map(storage.safeName)],
      body: () => fs.createReadStream(file),
      onProgress: send,
    })
    return { file: out }
  }),
)

ipcMain.handle('files:list', async (_e, { connId, folder, q, fresh }) =>
  google.run(async () => {
    const { p, ctx } = await storageCtx(connId)
    if (!p.list) throw new google.GError('unsupported')
    return p.list(ctx, { folder, q, fresh })
  }),
)

ipcMain.handle('files:open', async (e, { where, connId, ref, name, openId, link }) =>
  google.run(async () => {
    // A share link: no connection behind it, only an address to open.
    if (link) {
      if (!storage.isCloudLink(link)) throw new google.GError('nofile')
      await shell.openExternal(link)
      return {}
    }
    if (where === 'local') {
      const st = await fs.promises.stat(ref).catch(() => null)
      if (!st) throw new google.GError('nofile')
      // A team folder's files come from other people, so a program there isn't run.
      const theirs = team && (await team.openPath(ref))
      if (theirs) {
        if (!theirs.ok) throw new google.GError(theirs.error)
        return { revealed: !!theirs.revealed }
      }
      const err = await shell.openPath(ref)
      if (err) throw new google.GError('noapp', err)
      return {}
    }
    const { p, ctx } = await storageCtx(connId)
    const onProgress = (sent, total) => { if (!e.sender.isDestroyed()) e.sender.send('files:progress', { uploadId: openId, sent, total }) }
    await p.open(ctx, ref, name, { openExternal: (u) => shell.openExternal(u), openPath: (f) => shell.openPath(f), onProgress })
    return {}
  }),
)

ipcMain.handle('files:reveal', async (_e, { ref }) => {
  const st = await fs.promises.stat(ref).catch(() => null)
  if (!st) return { ok: false, error: 'nofile' }
  shell.showItemInFolder(ref)
  return { ok: true }
})

ipcMain.handle('backup:run', async (_e, { connId, data }) =>
  google.run(async () => {
    const { ctx, provider } = await storageCtx(connId)
    const { file, pruned } = await storage.backup(provider, ctx, data)
    return { file, pruned }
  }),
)

ipcMain.handle('backup:list', async (_e, { connId }) =>
  google.run(async () => {
    const { p, ctx } = await storageCtx(connId)
    return { backups: await p.listBackups(ctx) }
  }),
)

ipcMain.handle('backup:read', async (_e, { connId, ref }) =>
  google.run(async () => {
    const { p, ctx } = await storageCtx(connId)
    const buf = await p.read(ctx, ref)
    try {
      return { data: JSON.parse(buf.toString('utf8')) }
    } catch {
      throw new google.GError('format')
    }
  }),
)

ipcMain.handle('conn:clear', async () => {
  await writeSecrets({})
  return { ok: true }
})

/* ---------- Invoices as PDF ---------- */

const fileName = (s, ext) => (String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\.+$/, '').trim().slice(0, 120) || 'Daykey') + (String(s || '').toLowerCase().endsWith(ext) ? '' : ext)

/** Ask where to save. Tests name a folder instead of clicking through the dialog. */
async function savePath(sender, name, title, filter, dir = app.getPath('documents')) {
  if (process.env.DAILIES_TEST_SAVE) return path.join(process.env.DAILIES_TEST_SAVE, name)
  const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(sender), { title, defaultPath: path.join(dir, name), filters: [filter] })
  return r.canceled ? null : r.filePath
}

ipcMain.handle('invoice:pdf', async (e, { html, name }) => {
  if (typeof html !== 'string' || html.length > 1_000_000) return { ok: false }
  const base = fileName(String(name).replace(/\.pdf$/i, ''), '.pdf')
  const file = await savePath(e.sender, base, 'Save invoice', { name: 'PDF', extensions: ['pdf'] })
  if (!file) return { ok: false, cancelled: true }
  const tmp = path.join(app.getPath('temp'), `daykey-invoice-${crypto.randomUUID()}.html`)
  const page = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true } })
  try {
    await fs.promises.writeFile(tmp, html, 'utf8')
    await page.loadFile(tmp)
    await fs.promises.writeFile(file, await page.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true }))
    return { ok: true }
  } catch {
    return { ok: false }
  } finally {
    page.destroy()
    fs.promises.unlink(tmp).catch(() => {})
  }
})

/* ---------- Render link ---------- */

const LINK_FILE = () => path.join(app.getPath('userData'), 'dailies-render-link.json')
let linkServer = null
let linkError = null

function linkConfig() {
  let saved = {}
  try {
    saved = JSON.parse(fs.readFileSync(LINK_FILE(), 'utf8'))
  } catch {
    /* not set up yet */
  }
  const config = {
    enabled: !!saved.enabled,
    port: Number.isInteger(saved.port) && saved.port > 1023 && saved.port < 65536 ? saved.port : renderlink.DEFAULT_PORT,
    token: typeof saved.token === 'string' && saved.token.length >= 32 ? saved.token : crypto.randomBytes(24).toString('hex'),
  }
  if (config.token !== saved.token) writeLinkConfig(config)
  return config
}
function writeLinkConfig(config) {
  fs.mkdirSync(path.dirname(LINK_FILE()), { recursive: true })
  fs.writeFileSync(LINK_FILE(), JSON.stringify(config), 'utf8')
}

async function applyLink() {
  const config = linkConfig()
  if (linkServer) {
    const old = linkServer
    linkServer = null
    old.closeAllConnections()
    await new Promise((done) => old.close(done))
  }
  linkError = null
  if (!config.enabled) return
  const server = renderlink.createServer({ port: config.port, token: config.token, onEvent: (ev) => toPage('render:event', ev) })
  await new Promise((done) => {
    server.once('error', (err) => {
      linkError = err.code === 'EADDRINUSE' ? 'inuse' : 'failed'
      done()
    })
    server.listen(config.port, '127.0.0.1', () => {
      linkServer = server
      done()
    })
  })
}

const linkState = () => ({ ...linkConfig(), listening: !!linkServer, error: linkError })

ipcMain.handle('link:get', () => linkState())
ipcMain.handle('link:set', async (_e, { enabled }) => {
  writeLinkConfig({ ...linkConfig(), enabled: !!enabled })
  await applyLink()
  return linkState()
})
ipcMain.handle('link:addon', async (e) => {
  const config = linkConfig()
  const source = await fs.promises.readFile(path.join(__dirname, '..', 'integrations', 'blender', 'daykey_render_link.py'), 'utf8')
  const file = await savePath(e.sender, 'daykey_render_link.py', 'Save the Blender add-on', { name: 'Python', extensions: ['py'] })
  if (!file) return { ok: false, cancelled: true }
  await fs.promises.writeFile(file, renderlink.fillScript(source, config), 'utf8')
  return { ok: true }
})

/** Where to offer the Unreal script: the project's Content/Python, else the project folder, else Documents. */
function unrealScriptDir(project) {
  const docs = app.getPath('documents')
  if (typeof project !== 'string' || !/\.uproject$/i.test(project)) return docs
  const isDir = (p) => {
    try {
      return fs.statSync(p).isDirectory()
    } catch {
      return false
    }
  }
  const root = path.dirname(project)
  if (!fs.existsSync(project) || !isDir(root)) return docs
  const python = path.join(root, 'Content', 'Python')
  return isDir(python) ? python : root
}

ipcMain.handle('link:unreal', async (e, { project } = {}) => {
  const config = linkConfig()
  const source = await fs.promises.readFile(path.join(__dirname, '..', 'integrations', 'unreal', 'daykey_render_link.py'), 'utf8')
  const file = await savePath(e.sender, 'daykey_render_link.py', 'Save the Unreal script', { name: 'Python', extensions: ['py'] }, unrealScriptDir(project))
  if (!file) return { ok: false, cancelled: true }
  await fs.promises.writeFile(file, renderlink.fillScript(source, config), 'utf8')
  return { ok: true }
})

/* ---------- Flamenco ---------- */

const FLAMENCO_FILE = () => path.join(app.getPath('userData'), 'dailies-flamenco.json')
let flamencoPoller = null
let flamencoState = { address: null, connected: false }

function savedFlamenco() {
  try {
    const saved = JSON.parse(fs.readFileSync(FLAMENCO_FILE(), 'utf8'))
    return flamenco.normalizeAddress(saved.address)
  } catch {
    return null
  }
}

function startFlamenco(address, version) {
  flamencoPoller?.stop()
  flamencoState = { address, connected: true, ...(version ? { version } : {}) }
  flamencoPoller = flamenco.createPoller({
    address,
    fetch,
    onEvent: (ev) => toPage('render:event', ev),
    onStatus: ({ ok }) => {
      const { error: _drop, ...rest } = flamencoState
      flamencoState = ok ? rest : { ...rest, error: 'lost' }
      toPage('flamenco:status', flamencoState)
    },
  })
  flamencoPoller.start()
}

ipcMain.handle('flamenco:get', () => flamencoState)
ipcMain.handle('flamenco:connect', async (_e, { address } = {}) => {
  const clean = flamenco.normalizeAddress(address)
  if (!clean) return { ...flamencoState, error: 'badaddress' }
  const check = await flamenco.checkManager(clean, fetch)
  if (!check.ok) return { ...flamencoState, error: 'unreachable', tried: clean }
  fs.mkdirSync(path.dirname(FLAMENCO_FILE()), { recursive: true })
  fs.writeFileSync(FLAMENCO_FILE(), JSON.stringify({ address: clean }), 'utf8')
  startFlamenco(clean, check.version)
  return flamencoState
})
ipcMain.handle('flamenco:disconnect', () => {
  flamencoPoller?.stop()
  flamencoPoller = null
  fs.rmSync(FLAMENCO_FILE(), { force: true })
  flamencoState = { address: null, connected: false }
  return flamencoState
})
app.on('will-quit', () => flamencoPoller?.stop())

/* ---------- Activity tracking ---------- */

ipcMain.handle('activity:set', (_e, { enabled }) => {
  if (!enabled) {
    activity.stop()
    return { ok: true }
  }
  // Five minutes without input means nobody is working, whatever is on screen.
  return { ok: activity.start((s) => toPage('activity:sample', s), () => powerMonitor.getSystemIdleTime() > 300) }
})
app.on('will-quit', () => activity.stop())

/* ---------- Unreal waits ---------- */

const took = (w) => {
  const sec = Math.round((Date.parse(w.end) - Date.parse(w.start)) / 1000)
  return sec >= 3600 ? `${Math.floor(sec / 3600)}h ${Math.floor((sec % 3600) / 60)}m` : `${Math.floor(sec / 60)}m ${sec % 60}s`
}
function notifyWait(w) {
  if (!Notification.isSupported()) return
  const n = w.state === 'stopped'
    ? new Notification({ title: 'Shader compile stopped', body: `${w.project} closed during the compile · ${took(w)} in` })
    : new Notification({ title: 'Shaders compiled', body: `${w.project} · took ${took(w)}` })
  liveNotifications.add(n)
  n.on('click', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  })
  n.on('close', () => liveNotifications.delete(n))
  n.show()
}

let unrealWatcher = null
ipcMain.handle('unreal:set', (_e, { enabled, project }) => {
  if (process.platform !== 'win32') return { ok: false }
  if (!enabled) {
    unrealWatcher?.stop()
    unrealWatcher = null
    toPage('unreal:status', null)
    return { ok: true }
  }
  if (unrealWatcher) {
    unrealWatcher.setFallback(project)
    unrealWatcher.resend()
    return { ok: true }
  }
  unrealWatcher = unreal.createWatcher({
    fallbackProject: project || null,
    onStatus: (s) => toPage('unreal:status', s),
    onRunning: (r) => toPage('unreal:running', r),
    onEnded: (w) => {
      notifyWait(w)
      toPage('unreal:ended', w)
    },
  })
  unrealWatcher.start()
  return { ok: true }
})
ipcMain.handle('unreal:pick', async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender)
  const r = await dialog.showOpenDialog(win, { title: 'Pick an Unreal project', filters: [{ name: 'Unreal project', extensions: ['uproject'] }], properties: ['openFile'] })
  return r.canceled || !r.filePaths[0] ? { cancelled: true } : { path: r.filePaths[0] }
})
app.on('will-quit', () => unrealWatcher?.stop())

/* ---------- Team folders ---------- */

let team = null
function startTeam() {
  team = createTeam({
    dir: app.getPath('userData'),
    home: app.getPath('home'),
    windows: process.env.SystemRoot || 'C:\\Windows',
    onChange: (id) => toPage('team:changed', { id }),
    openPath: (p) => shell.openPath(p),
    reveal: (p) => shell.showItemInFolder(p),
  })
  app.on('browser-window-focus', () => team.focus())
  app.on('will-quit', () => team.close())
}
ipcMain.handle('team:active', (_e, { ids }) => team.setActive(ids))
ipcMain.handle('team:list', () => team.list())
ipcMain.handle('team:get', (_e, { id, limit }) => team.get(id, limit))
ipcMain.handle('team:names', (_e, { id, entry }) => team.names(id, entry))
ipcMain.handle('team:choose', async (e, { id }) => {
  let folder = process.env.DAILIES_TEST_FOLDER
  if (!folder) {
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: 'Choose a team folder', buttonLabel: 'Choose folder', properties: ['openDirectory'] })
    if (r.canceled || !r.filePaths[0]) return { ok: false, cancelled: true }
    folder = r.filePaths[0]
  }
  return team.link(id, folder)
})
ipcMain.handle('team:remove', (_e, { id }) => team.unlink(id))
ipcMain.handle('team:undo', (_e, { id }) => team.undo(id))
ipcMain.handle('team:adopt', (_e, { id }) => team.adopt(id))
ipcMain.handle('team:seen', (_e, { id }) => team.seen(id))
ipcMain.handle('team:look', (_e, { id }) => { team.look(id) })
ipcMain.handle('team:open', (_e, { id, entry, name }) => team.open(id, entry, name))
ipcMain.handle('team:show', (_e, { id, entry, name }) => team.show(id, entry, name))
ipcMain.handle('team:path', async (_e, { id, entry, name }) => {
  const r = await team.whole(id, entry, name)
  if (r.ok) clipboard.writeText(r.path)
  return { ok: r.ok, error: r.error }
})
ipcMain.handle('team:files', (_e, { paths }) => team.files(paths))
ipcMain.handle('team:copy', (_e, { id, sub, paths }) => team.copy(id, sub, paths))
ipcMain.handle('team:clear', () => team.clear())

/* ---------- Updates ---------- */

let updater = null
let installing = false

function createAppUpdater() {
  // Tests point the feed at this computer; the keys it must be signed with cannot be changed.
  const base = process.env.DAILIES_UPDATE_FEED
  updater = createUpdater({
    currentVersion: app.getVersion(),
    dir: path.join(app.getPath('userData'), 'updates'),
    settingsFile: path.join(app.getPath('userData'), 'updates.json'),
    base,
    publicKeys: PUBLIC_KEYS,
    fetch,
    available: app.isPackaged && !!(REPO || base) && PUBLIC_KEYS.length > 0,
    onState: (s) => toPage('update:state', s),
  })
}

function startUpdateChecks() {
  updater.clean()
  setTimeout(() => updater.maybeAutoCheck(), 30000)
  setInterval(() => updater.maybeAutoCheck(), 3600e3)
}

ipcMain.handle('update:get', () => updater.state())
ipcMain.handle('update:check', () => updater.check({ manual: true }))
ipcMain.handle('update:download', () => updater.download())
ipcMain.handle('update:cancel', () => updater.cancel())
ipcMain.handle('update:auto', (_e, { on }) => updater.setAuto(on))
ipcMain.handle('update:install', async () => {
  if (installing) return { ok: true }
  installing = true
  try {
    const installer = await updater.verifyReady()
    await datafile.idle()
    await datafile.backupData(DATA_FILE(), app.getVersion())
    await new Promise((resolve, reject) => {
      const child = spawn(installer, ['--update', '--wait-pid', String(process.pid)], { cwd: path.dirname(installer), detached: true, stdio: 'ignore' })
      child.once('error', reject)
      child.once('spawn', () => {
        child.unref()
        resolve()
      })
    })
    setImmediate(() => app.quit())
    return { ok: true }
  } catch (e) {
    installing = false
    // verifyReady reports its own failures; a backup or a launch that failed is reported here.
    const code = e.code === 'mismatch' ? 'mismatch' : e.code === 'ENOSPC' ? 'disk' : 'blocked'
    updater.fail(code)
    return { ok: false, code }
  }
})

app.setAppUserModelId('app.dailies.planner')
app.whenReady().then(() => {
  if (!primary) return app.quit()
  createAppUpdater()
  startTeam()
  createWindow()
  startUpdateChecks()
  applyLink()
  const flamencoAddress = savedFlamenco()
  if (flamencoAddress) startFlamenco(flamencoAddress)
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
