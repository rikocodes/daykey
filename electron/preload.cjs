const { contextBridge, ipcRenderer, webUtils } = require('electron')

const listen = (channel, cb) => {
  const h = (_e, p) => cb(p)
  ipcRenderer.on(channel, h)
  return () => ipcRenderer.removeListener(channel, h)
}

contextBridge.exposeInMainWorld('dailies', {
  load: () => ipcRenderer.invoke('data:load'),
  save: (data) => ipcRenderer.invoke('data:save', data),
  dataPath: () => ipcRenderer.invoke('data:path'),
  revealData: () => ipcRenderer.invoke('data:reveal'),
  loaded: () => ipcRenderer.invoke('app:loaded'),
  appInfo: () => ipcRenderer.invoke('app:info'),
  notify: (title, body) => ipcRenderer.invoke('notify', { title, body }),
  platform: process.platform,
  invoice: {
    pdf: (html, name) => ipcRenderer.invoke('invoice:pdf', { html, name }),
  },
  renderLink: {
    get: () => ipcRenderer.invoke('link:get'),
    set: (enabled) => ipcRenderer.invoke('link:set', { enabled }),
    saveAddon: () => ipcRenderer.invoke('link:addon'),
    saveUnreal: (project) => ipcRenderer.invoke('link:unreal', { project }),
    onEvent: (cb) => listen('render:event', cb),
  },
  flamenco: {
    get: () => ipcRenderer.invoke('flamenco:get'),
    connect: (address) => ipcRenderer.invoke('flamenco:connect', { address }),
    disconnect: () => ipcRenderer.invoke('flamenco:disconnect'),
    onStatus: (cb) => listen('flamenco:status', cb),
  },
  activity: {
    set: (enabled) => ipcRenderer.invoke('activity:set', { enabled }),
    onSample: (cb) => listen('activity:sample', cb),
  },
  unreal: {
    set: (enabled, project) => ipcRenderer.invoke('unreal:set', { enabled, project }),
    pick: () => ipcRenderer.invoke('unreal:pick'),
    onStatus: (cb) => listen('unreal:status', cb),
    onRunning: (cb) => listen('unreal:running', cb),
    onEnded: (cb) => listen('unreal:ended', cb),
  },
  team: {
    active: (ids) => ipcRenderer.invoke('team:active', { ids }),
    list: () => ipcRenderer.invoke('team:list'),
    get: (id, limit) => ipcRenderer.invoke('team:get', { id, limit }),
    names: (id, entry) => ipcRenderer.invoke('team:names', { id, entry }),
    choose: (id) => ipcRenderer.invoke('team:choose', { id }),
    remove: (id) => ipcRenderer.invoke('team:remove', { id }),
    undo: (id) => ipcRenderer.invoke('team:undo', { id }),
    adopt: (id) => ipcRenderer.invoke('team:adopt', { id }),
    seen: (id) => ipcRenderer.invoke('team:seen', { id }),
    look: (id) => ipcRenderer.invoke('team:look', { id }),
    open: (id, entry, name) => ipcRenderer.invoke('team:open', { id, entry, name }),
    show: (id, entry, name) => ipcRenderer.invoke('team:show', { id, entry, name }),
    path: (id, entry, name) => ipcRenderer.invoke('team:path', { id, entry, name }),
    files: (paths) => ipcRenderer.invoke('team:files', { paths }),
    copy: (id, sub, paths) => ipcRenderer.invoke('team:copy', { id, sub, paths }),
    clear: () => ipcRenderer.invoke('team:clear'),
    onChanged: (cb) => listen('team:changed', cb),
  },
  update: {
    get: () => ipcRenderer.invoke('update:get'),
    check: () => ipcRenderer.invoke('update:check'),
    download: () => ipcRenderer.invoke('update:download'),
    cancel: () => ipcRenderer.invoke('update:cancel'),
    install: () => ipcRenderer.invoke('update:install'),
    setAuto: (on) => ipcRenderer.invoke('update:auto', { on }),
    onState: (cb) => listen('update:state', cb),
  },
  conn: {
    connect: (provider, secret) => ipcRenderer.invoke('conn:connect', { provider, secret }),
    sync: (id) => ipcRenderer.invoke('conn:sync', { id }),
    complete: (id, extId, choice) => ipcRenderer.invoke('conn:complete', { id, extId, choice }),
    statuses: (id) => ipcRenderer.invoke('conn:statuses', { id }),
    remove: (id) => ipcRenderer.invoke('conn:remove', { id }),
    clear: () => ipcRenderer.invoke('conn:clear'),
  },
  google: {
    available: () => ipcRenderer.invoke('google:available'),
    signIn: (kind) => ipcRenderer.invoke('google:signIn', { kind }),
    cancel: () => ipcRenderer.invoke('google:cancel'),
    mutate: (id, op) => ipcRenderer.invoke('google:mutate', { id, op }),
  },
  mega: {
    connect: (creds) => ipcRenderer.invoke('mega:connect', creds),
  },
  files: {
    pick: () => ipcRenderer.invoke('files:pick'),
    /** Paths of files dropped on the window. */
    describe: (files) => ipcRenderer.invoke('files:describe', Array.from(files || []).map((f) => webUtils.getPathForFile(f)).filter(Boolean)),
    upload: (connId, file, folder, uploadId) => ipcRenderer.invoke('files:upload', { connId, file, folder, uploadId }),
    open: (att, openId) => ipcRenderer.invoke('files:open', { where: att.where, connId: att.connId, ref: att.ref, name: att.name, openId, link: att.linked ? att.url : undefined }),
    list: (connId, opts) => ipcRenderer.invoke('files:list', { connId, folder: opts.folder, q: opts.q, fresh: opts.fresh }),
    reveal: (ref) => ipcRenderer.invoke('files:reveal', { ref }),
    onProgress: (cb) => {
      const h = (_e, p) => cb(p)
      ipcRenderer.on('files:progress', h)
      return () => ipcRenderer.removeListener('files:progress', h)
    },
  },
  backup: {
    run: (connId, data) => ipcRenderer.invoke('backup:run', { connId, data }),
    list: (connId) => ipcRenderer.invoke('backup:list', { connId }),
    read: (connId, ref) => ipcRenderer.invoke('backup:read', { connId, ref }),
  },
})
