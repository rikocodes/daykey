/* Unreal waits: find the project open in Unreal Editor, read the new lines of its editor log,
   and turn the shader countdown into waits. Windows only. It only ever reads one file,
   the open project's Saved/Logs/<Project>.log, and sends nothing anywhere. */
const fs = require('node:fs')
const path = require('node:path')
const { spawn } = require('node:child_process')
const { StringDecoder } = require('node:string_decoder')
const ulog = require('./unreal-log.cjs')

const SCAN_MS = 15000
const POLL_MS = 2000
/** More than this arriving between two polls is skipped to its end; it can't be a live countdown. */
const MAX_READ = 4 * 1024 * 1024

/** The absolute .uproject path in an editor's command line, or null. */
function projectFromCommandLine(cmd) {
  const tokens = String(cmd || '').match(/"[^"]*"|\S+/g) || []
  for (const raw of tokens) {
    const t = raw.replace(/^"|"$/g, '')
    if (/\.uproject$/i.test(t)) return /^([a-z]:[\\/]|[\\/]{2})/i.test(t) ? t : null
  }
  return null
}

const projectName = (uproject) => path.win32.basename(uproject).replace(/\.uproject$/i, '')
const logPathFor = (uproject) => path.win32.join(path.win32.dirname(uproject), 'Saved', 'Logs', `${projectName(uproject)}.log`)

/** Reads only what was added to a file since the last poll. A shorter file means a new log.
    It starts at the end of a file that already exists, unless `fromStart`; a file that appears later is read from its start. */
class Tailer {
  constructor(file, { fromStart = false } = {}) {
    this.file = file
    this.offset = fromStart ? 0 : null
    this.decoder = new StringDecoder('utf8')
    this.rest = ''
  }

  exists() {
    return fs.existsSync(this.file)
  }

  poll() {
    let size
    try {
      size = fs.statSync(this.file).size
    } catch {
      // Not there yet: when it appears, it's a new log, so read it from the start.
      if (this.offset === null) this.offset = 0
      return []
    }
    if (this.offset === null) {
      this.offset = size
      return []
    }
    if (size < this.offset) {
      this.offset = 0
      this.rest = ''
      this.decoder = new StringDecoder('utf8')
    }
    if (size === this.offset) return []
    if (size - this.offset > MAX_READ) {
      this.offset = size - MAX_READ
      this.rest = ''
    }
    let buf = Buffer.alloc(size - this.offset)
    let fd
    try {
      fd = fs.openSync(this.file, 'r')
      buf = buf.subarray(0, fs.readSync(fd, buf, 0, buf.length, this.offset))
    } catch {
      return []
    } finally {
      if (fd !== undefined) fs.closeSync(fd)
    }
    this.offset += buf.length
    const parts = (this.rest + this.decoder.write(buf)).split(/\r?\n/)
    this.rest = parts.pop()
    return parts
  }
}

/** Command lines of running Unreal editors, or null when Windows couldn't be asked, so nothing is assumed closed. */
function listCommandLines() {
  if (process.platform !== 'win32') return Promise.resolve([])
  const script = `[Console]::OutputEncoding = [Text.Encoding]::UTF8; Get-CimInstance Win32_Process -Filter "Name='UnrealEditor.exe' OR Name='UE4Editor.exe'" | ForEach-Object { $_.CommandLine }`
  return new Promise((resolve) => {
    let out = ''
    const proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] })
    let timedOut = false
    const timer = setTimeout(() => { timedOut = true; proc.kill() }, 10000)
    proc.stdout.setEncoding('utf8')
    proc.stdout.on('data', (d) => { out += d })
    // 'close' waits for stdout to drain; 'exit' doesn't.
    proc.on('close', (code) => {
      clearTimeout(timer)
      resolve(timedOut || code !== 0 ? null : out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean))
    })
    proc.on('error', () => { clearTimeout(timer); resolve(null) })
  })
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

function createWatcher({ listCommandLines: list = listCommandLines, fallbackProject = null, onStatus, onRunning, onEnded, now = Date.now }) {
  let fallback = fallbackProject
  let uproject = null
  let editorOpen = false
  let tailer = null
  let state = ulog.initial()
  let lastSeen = null
  let sentStatus
  let sentRunning
  let timers = []
  let scanning = false
  let firstScan = true

  /** A log stamp on this computer's clock. Unreal stamps UTC by default, but can be set to local time:
      a stamp hours off from now is shifted by the offset, rounded to 15 minutes (time zones' smallest step). */
  const onOurClock = (at) => {
    if (at == null) return now()
    const off = now() - at
    return Math.abs(off) > 120000 ? at + Math.round(off / 900000) * 900000 : at
  }

  const status = () => {
    const s = uproject
      ? { project: projectName(uproject), ...(tailer && !tailer.exists() ? { error: 'nolog' } : {}) }
      : { project: null, ...(editorOpen ? { error: 'noproject' } : {}) }
    if (lastSeen) s.lastSeen = lastSeen
    return s
  }
  const emit = (ended) => {
    for (const w of ended) onEnded(w)
    const r = ulog.running(state)
    if (!same(r, sentRunning)) onRunning((sentRunning = r))
    const s = status()
    if (!same(s, sentStatus)) onStatus((sentStatus = s))
  }

  async function _scan() {
    if (scanning) return
    scanning = true
    try {
      const cmds = await list()
      // Windows couldn't be asked (busy, timed out): change nothing rather than call the editor closed.
      if (cmds === null) return
      const editorWasOpen = editorOpen
      editorOpen = cmds.length > 0
      let found = cmds.map(projectFromCommandLine).find(Boolean) || null
      // The picked project stands in when the editor names none, or names one whose log can't be found.
      if (fallback && editorOpen && (!found || !fs.existsSync(logPathFor(found)))) found = fallback
      let ended = []
      if (found !== uproject) {
        ended = ulog.close(state, 'stopped').ended
        state = ulog.initial()
        uproject = found
        // An editor that opened while watching has a fresh log: read it from the top, so its startup compile counts.
        const fromStart = !firstScan && !editorWasOpen
        tailer = found ? new Tailer(logPathFor(found), { fromStart }) : null
        if (!fromStart) tailer?.poll()
      }
      firstScan = false
      emit(ended)
    } finally {
      scanning = false
    }
  }

  function _poll() {
    if (!tailer) return
    const ended = []
    for (const line of tailer.poll()) {
      const ev = ulog.parseLine(line)
      if (!ev) continue
      const at = onOurClock(ev.at)
      const r = ulog.step(state, { left: ev.left, at }, projectName(uproject))
      state = r.state
      ended.push(...r.ended)
      lastSeen = { left: ev.left, at: new Date(at).toISOString() }
    }
    const r = ulog.tick(state, now())
    state = r.state
    ended.push(...r.ended)
    emit(ended)
  }

  return {
    start() {
      if (timers.length) return
      firstScan = true
      _scan()
      timers = [setInterval(_scan, SCAN_MS), setInterval(_poll, POLL_MS)]
    },
    stop() {
      for (const t of timers) clearInterval(t)
      timers = []
      state = ulog.close(state, 'off').state
      uproject = null
      tailer = null
      editorOpen = false
      sentRunning = null
      onRunning(null)
    },
    setFallback(p) {
      fallback = p || null
    },
    /** Send the current state again, for a page that just loaded. */
    resend() {
      onStatus((sentStatus = status()))
      onRunning((sentRunning = ulog.running(state)))
    },
    _scan,
    _poll,
  }
}

module.exports = { projectFromCommandLine, logPathFor, projectName, Tailer, createWatcher, listCommandLines }
