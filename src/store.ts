import { create } from 'zustand'
import { useShallow } from 'zustand/react/shallow'
import type { RunningWait, UnrealStatus, Wait } from './types'
import type { ActivityBlock, Attachment, BillingTerms, Business, CalEvent, Connection, Data, ExtEvent, GuideStep, Invoice, Note, Profile, RenderJob, Shot, Show, Task, TimeEntry, View } from './types'
import { conn, errorText, google, isStorage, providerById, storage, type GCalendar, type GEvent, type LocalFile } from './lib/connections'
import { format, parseISO } from 'date-fns'
import { dayKey } from './lib/util'
import { nextDate } from './lib/repeat'
import { applyRenderEvent, type RenderEvent } from './lib/renderLink'
import { addWait } from './lib/waits'
import { handInError, noChoiceMessage, resolveChoice } from './lib/handIn'
import { linkedShow, mergeRemoteTasks, relinkShow } from './lib/assigned'
import { addSample, type Sample } from './lib/activity'
import { achieved, guideNow } from './lib/guide'
import { emptyData } from './lib/sample'
import type { TeamBridge } from './lib/team'
import { uid } from './lib/util'

export type LoadResult = { status: 'ok'; data: Data } | { status: 'missing' | 'unreadable' | 'newer' }

export type UpdateCode = 'offline' | 'notfound' | 'signature' | 'manifest' | 'mismatch' | 'disk' | 'blocked'

export interface UpdateState {
  status: 'unavailable' | 'idle' | 'checking' | 'current' | 'available' | 'downloading' | 'ready' | 'error'
  version?: string
  notes?: string[]
  received?: number
  total?: number
  during?: 'check' | 'download' | 'install'
  code?: UpdateCode
  auto: boolean
  checkedAt: string | null
  announce?: boolean
}

export type ToastAction = { label: string; run: () => void }

export interface RenderLinkState {
  enabled: boolean
  listening: boolean
  port: number
  token: string
  error: 'inuse' | 'failed' | null
}

/** The Flamenco Manager Daykey reads, as the main process reports it. */
export interface FlamencoState {
  address: string | null
  connected: boolean
  version?: string
  error?: 'badaddress' | 'unreachable' | 'lost'
  /** The tidied address a failed connect tried. */
  tried?: string
}

declare global {
  interface Window {
    dailies?: {
      load: () => Promise<LoadResult>
      revealData: () => Promise<void>
      loaded: () => Promise<void>
      save: (d: Data) => Promise<boolean>
      dataPath: () => Promise<string>
      appInfo?: () => Promise<{ version: string; electron: string; windows: string }>
      notify: (title: string, body: string) => Promise<void>
      platform: string
      invoice?: { pdf: (html: string, name: string) => Promise<{ ok: boolean; cancelled?: boolean }> }
      renderLink?: {
        get: () => Promise<RenderLinkState>
        set: (enabled: boolean) => Promise<RenderLinkState>
        saveAddon: () => Promise<{ ok: boolean; cancelled?: boolean }>
        saveUnreal: (project: string | null) => Promise<{ ok: boolean; cancelled?: boolean }>
        onEvent: (cb: (ev: RenderEvent) => void) => () => void
      }
      update?: {
        get: () => Promise<UpdateState>
        check: () => Promise<void>
        download: () => Promise<void>
        cancel: () => Promise<void>
        install: () => Promise<{ ok: boolean; code?: UpdateCode }>
        setAuto: (on: boolean) => Promise<void>
        onState: (cb: (s: UpdateState) => void) => () => void
      }
      team?: TeamBridge
      activity?: {
        set: (enabled: boolean) => Promise<{ ok: boolean }>
        onSample: (cb: (s: Sample) => void) => () => void
      }
      flamenco?: {
        get: () => Promise<FlamencoState>
        connect: (address: string) => Promise<FlamencoState>
        disconnect: () => Promise<FlamencoState>
        onStatus: (cb: (s: FlamencoState) => void) => () => void
      }
      unreal?: {
        set: (enabled: boolean, project: string | null) => Promise<{ ok: boolean }>
        pick: () => Promise<{ path?: string; cancelled?: boolean }>
        onStatus: (cb: (s: UnrealStatus | null) => void) => () => void
        onRunning: (cb: (w: RunningWait | null) => void) => () => void
        onEnded: (cb: (w: Wait) => void) => () => void
      }
    }
  }
}

const LS_KEY = 'dailies-data'

/** Why saving is off: the file on disk is one Daykey must not replace. */
export type Locked = 'unreadable' | 'newer'

/** The browser preview's version of electron/datafile.cjs. */
function readStored(): LoadResult {
  const text = localStorage.getItem(LS_KEY)
  if (text === null) return { status: 'missing' }
  try {
    const data = JSON.parse(text)
    if (data?.version === 1) return { status: 'ok', data }
    if (data?.version > 1) return { status: 'newer' }
  } catch {
    /* falls through */
  }
  return { status: 'unreadable' }
}

async function loadData(): Promise<{ data: Data; locked: Locked | null }> {
  let found: LoadResult
  try {
    found = window.dailies ? await window.dailies.load() : readStored()
  } catch {
    found = { status: 'unreadable' }
  }
  if (found.status === 'ok') {
    // Old builds shipped demo content; a workspace still holding it starts fresh.
    return { data: found.data.sample ? emptyData() : { ...emptyData(), ...found.data }, locked: null }
  }
  return { data: emptyData(), locked: found.status === 'missing' ? null : found.status }
}

async function write(d: Data) {
  if (window.dailies) await window.dailies.save(d)
  else localStorage.setItem(LS_KEY, JSON.stringify(d))
}

let saveTimer: number | undefined
let saveFailed = false

function persist() {
  window.clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => {
    flushSave().then(
      () => { saveFailed = false },
      () => {
        if (!saveFailed) useStore.getState().notify('Daykey couldn’t save your changes. Check your data file and free space.')
        saveFailed = true
      },
    )
  }, 250)
}

/** Write what is on screen now. Resolves once it is on disk; rejects if it could not be written. */
export async function flushSave(): Promise<void> {
  window.clearTimeout(saveTimer)
  saveTimer = undefined
  const s = useStore.getState()
  if (!s.ready || s.locked) return
  const out = {} as Record<string, unknown>
  for (const k of DATA_KEYS) out[k] = s[k]
  await write(out as unknown as Data)
}

// A change made just before the window closes is still written.
window.addEventListener('beforeunload', () => {
  if (saveTimer !== undefined) flushSave().catch(() => {})
})

type Patch<T> = Partial<T> & { id: string }

export type SettingsSection = 'profile' | 'workspace' | 'apps' | 'links' | 'data' | 'about'

export interface ExtState {
  events: ExtEvent[]
  syncedAt: string | null
  error: string | null
  syncing: boolean
  /** Google only: the account's calendars. */
  calendars?: GCalendar[]
  /** Cloud storage only: space used and available, in bytes. */
  storage?: { used: number; total: number }
}

/** Something that can hold attachments. */
export type FileTarget = { kind: 'task' | 'shot' | 'note'; id: string }

/** An upload in progress, or a MEGA file being downloaded to open. */
export interface Transfer {
  id: string
  kind: 'upload' | 'open'
  target?: FileTarget
  name: string
  sent: number
  total: number
}

export interface ExtDraft {
  title: string
  start: string
  end: string
  allDay: boolean
}

const gid = (connId: string, e: GEvent) => `${connId}:${e.cal}:${e.ref}`
const fromGoogle = (connId: string, e: GEvent): ExtEvent => ({ ...e, id: gid(connId, e), connId })
const googleBody = (e: ExtDraft) =>
  e.allDay
    ? { summary: e.title, start: { date: dayKey(parseISO(e.start)) }, end: { date: dayKey(parseISO(e.end)) } }
    : { summary: e.title, start: { dateTime: e.start }, end: { dateTime: e.end } }

const EXT_KEY = 'dailies-ext-cache'
const DAY = 86400000

function loadExtCache(): Record<string, ExtState> {
  try {
    const raw = JSON.parse(localStorage.getItem(EXT_KEY) || '{}') as Record<string, { events: ExtEvent[]; syncedAt: string | null; calendars?: GCalendar[]; storage?: ExtState['storage'] }>
    return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, { events: v.events ?? [], syncedAt: v.syncedAt ?? null, calendars: v.calendars, storage: v.storage, error: null, syncing: false }]))
  } catch {
    return {}
  }
}

interface UI {
  view: View
  selectedShotId: string | null
  selectedNoteId: string | null
  paletteOpen: boolean
  quickAddOpen: boolean
  /** What quick add opens with. Read once. */
  quickAddText: string
  showFilter: string | null
  toast: { id: number; text: string; undo?: () => void; action?: ToastAction } | null
  settings: SettingsSection | null
  ext: Record<string, ExtState>
  transfers: Record<string, Transfer>
  backingUp: boolean
  backupError: string | null
}

interface Store extends Data, UI {
  ready: boolean
  locked: Locked | null
  init: () => Promise<void>
  set: (p: Partial<UI>) => void
  go: (v: View) => void
  notify: (text: string, undo?: () => void, action?: ToastAction) => void
  reset: () => void
  setProfile: (p: Profile) => void

  /** Start the getting started guide, from the beginning. */
  startGuide: () => void
  skipGuideStep: (step: GuideStep) => void
  /** Put the guide away. Quiet once it has ended, since there is nothing left to undo. */
  hideGuide: (quiet?: boolean) => void

  addConnection: (c: Connection) => void
  updateConnection: (p: Patch<Connection>) => void
  /** Link a task app or tracker to a show. Its tasks without a show, or still on the old link, move to it. */
  linkConnectionShow: (id: string, showId: string | null) => void
  /** Kitsu, ftrack, Jira: the status ticking a task sets there. Null goes back to the suggestion. */
  setHandIn: (id: string, pick: { id: string; name: string } | null) => void
  removeConnection: (id: string) => Promise<void>
  syncConnection: (id: string) => Promise<void>
  syncAll: (olderThanMs?: number) => void
  saveExtEvent: (extId: string, next: ExtDraft) => Promise<boolean>
  deleteExtEvent: (extId: string) => Promise<boolean>
  createGoogleEvent: (connId: string, calendarId: string, draft: ExtDraft) => Promise<string | null>

  attachFiles: (target: FileTarget, dest: string, files: LocalFile[]) => Promise<void>
  /** Copy files into the project's team folder, then attach the copies. */
  copyToTeam: (target: FileTarget, project: string, files: LocalFile[]) => Promise<void>
  /** Attach files that are already in a cloud. Ones the target has are skipped. */
  addAttachments: (target: FileTarget, atts: Omit<Attachment, 'id' | 'addedAt'>[]) => void
  removeAttachment: (target: FileTarget, attId: string) => void
  openAttachment: (att: Attachment) => Promise<void>
  backupNow: (manual: boolean) => Promise<boolean>
  restoreBackup: (connId: string, ref: string, label: string) => Promise<boolean>

  /** What the Unreal watcher sees right now. Not saved. */
  unreal: UnrealStatus | null
  unrealRunning: RunningWait | null
  unrealEnded: (w: Wait) => void

  addShow: (s: Omit<Show, 'id'>) => string
  updateShow: (p: Patch<Show>) => void

  addTask: (t: Partial<Task> & { title: string }) => string
  updateTask: (p: Patch<Task>) => void
  toggleTask: (id: string) => void
  removeTask: (id: string) => void

  addShot: (s: Partial<Shot> & { code: string; showId: string }) => string
  updateShot: (p: Patch<Shot>) => void
  addVersion: (shotId: string, note: string) => void
  removeShot: (id: string) => void

  addEvent: (e: Omit<CalEvent, 'id'>) => string
  updateEvent: (p: Patch<CalEvent>) => void
  removeEvent: (id: string) => void

  addRender: (r: Partial<RenderJob> & { name: string; frames: number; secPerFrame: number }) => string
  updateRender: (p: Patch<RenderJob>) => void
  removeRender: (id: string) => void

  startTimer: (showId: string, shotId: string | null, note?: string) => void
  stopTimer: () => void
  addTime: (e: Omit<TimeEntry, 'id'>) => void
  removeTime: (id: string) => void

  createInvoice: (inv: Invoice, entryIds: string[], terms: BillingTerms, business: Business) => void
  removeInvoice: (id: string) => void
  renderEvent: (ev: RenderEvent) => void
  activitySample: (s: Sample) => void
  updateActivity: (p: Patch<ActivityBlock>) => void
  addActivity: (ids: string[]) => void

  addNote: (n?: Partial<Note>) => string
  updateNote: (p: Patch<Note>) => void
  removeNote: (id: string) => void
}

const DATA_KEYS: (keyof Data)[] = ['version', 'profile', 'shows', 'shots', 'tasks', 'events', 'renders', 'time', 'timer', 'notes', 'connections', 'backup', 'sample', 'invoices', 'business', 'tracking', 'activity', 'unrealWatch', 'unrealProject', 'waits', 'guide']

/** What a backup holds: everything except connected apps, whose sign-ins only exist on this computer. */
const BACKUP_KEYS = DATA_KEYS.filter((k) => !['connections', 'backup', 'tracking', 'activity', 'unrealWatch', 'unrealProject', 'waits', 'guide'].includes(k))

const filesOf = (s: Data, t: FileTarget): Attachment[] => {
  const list = t.kind === 'task' ? s.tasks : t.kind === 'shot' ? s.shots : s.notes
  return (list as { id: string; files?: Attachment[] }[]).find((x) => x.id === t.id)?.files ?? []
}

/** Uploads land in Daykey/<project>, and shots get a folder of their own. */
function folderFor(s: Data, t: FileTarget): string[] {
  const showName = (id: string | null | undefined) => s.shows.find((x) => x.id === id)?.name
  if (t.kind === 'shot') {
    const shot = s.shots.find((x) => x.id === t.id)
    return [showName(shot?.showId), shot?.code].filter(Boolean) as string[]
  }
  const item = (t.kind === 'task' ? s.tasks : s.notes).find((x) => x.id === t.id)
  return [showName(item?.showId)].filter(Boolean) as string[]
}

const patchList = <T extends { id: string }>(list: T[], p: Patch<T>) => list.map((x) => (x.id === p.id ? { ...x, ...p } : x))

const TRACKERS = new Set(['kitsu', 'ftrack', 'jira'])

/** Set a ticked tracker task to the connection's hand-in status, and remember what was set. */
async function handIn(c: Connection, extId: string, taskId: string) {
  const { notify, set } = useStore.getState()
  const app = providerById(c.provider).name
  const choice = resolveChoice(c.handIn, c.handIn ? { ok: true } : await conn.statuses(c.id))
  if (!choice) {
    notify(noChoiceMessage(c.name), undefined, { label: 'Settings', run: () => set({ settings: 'apps' }) })
    return
  }
  const r = await conn.complete(c.id, extId, choice.id)
  const tasks = useStore.getState().tasks
  const t = tasks.find((x) => x.id === taskId)
  if (!r.ok) {
    notify(handInError(r.error, app, choice.name, t?.source?.key))
    return
  }
  // Still ticked? Then remember the status, in the form sync will report it.
  if (t?.done && t.source) {
    useStore.setState({ tasks: tasks.map((x) => (x.id === taskId ? { ...x, source: { ...x.source!, handedIn: r.status || choice.name, handedInAt: new Date().toISOString() } } : x)) })
  }
}

let toastSeq = 0

export const useStore = create<Store>((set, get) => ({
  ...emptyData(),
  ready: false,
  locked: null,
  view: 'today',
  selectedShotId: null,
  selectedNoteId: null,
  paletteOpen: false,
  quickAddOpen: false,
  quickAddText: '',
  showFilter: null,
  toast: null,
  settings: null,
  ext: {},
  transfers: {},
  backingUp: false,
  backupError: null,
  unreal: null,
  unrealRunning: null,

  init: async () => {
    const { data: d, locked } = await loadData()
    const cache = loadExtCache()
    const ext = Object.fromEntries(d.connections.filter((c) => cache[c.id]).map((c) => [c.id, cache[c.id]]))
    set({ ...d, ext, locked, ready: true })
  },
  set: (p) => set(p),
  unrealEnded: (w) => {
    set({ waits: addWait(get().waits, w, Date.now()) })
    const sec = Math.round((Date.parse(w.end) - Date.parse(w.start)) / 1000)
    const dur = sec >= 3600 ? `${Math.floor(sec / 3600)}h ${Math.floor((sec % 3600) / 60)}m` : `${Math.floor(sec / 60)}m ${sec % 60}s`
    get().notify(w.state === 'stopped' ? `Unreal closed during a shader compile in ${w.project}` : `Shaders compiled in ${w.project} · ${dur}`)
  },
  go: (view) => set({ view, paletteOpen: false }),
  notify: (text, undo, action) => set({ toast: { id: ++toastSeq, text, undo, action } }),
  reset: () => {
    conn.clear()
    window.dailies?.team?.clear().then((r) => { if (!r.ok) get().notify('Some team folder history couldn’t be erased. Close anything using it and erase again.') })
    set({ ...emptyData(), ext: {}, transfers: {}, backupError: null, settings: null, view: 'today', showFilter: null, selectedShotId: null, selectedNoteId: null })
  },
  setProfile: (profile) => set({ profile }),

  startGuide: () => set({ guide: { done: [], skipped: [] } }),
  skipGuideStep: (step) => {
    const { guide, profile } = get()
    if (!guide || !profile) return
    const next = { ...guide, skipped: [...guide.skipped, step] }
    // Skipping all of it is the same as hiding it: there is nothing to finish on.
    if (!next.done.length && !guideNow(next, profile.modules).step) get().hideGuide()
    else set({ guide: next })
  },
  hideGuide: (quiet) => {
    const guide = get().guide
    set({ guide: null })
    if (!quiet) get().notify('Guide hidden. To see it again, press Ctrl K and type “guide”', () => set({ guide }))
  },

  addConnection: (c) => {
    set({ connections: [...get().connections, c] })
    // The first cloud you connect is where backups go.
    if (isStorage(c.provider) && !get().backup.connId) set({ backup: { ...get().backup, connId: c.id } })
    get().syncConnection(c.id)
  },
  updateConnection: (p) => set({ connections: patchList(get().connections, p) }),
  setHandIn: (id, pick) => set({ connections: patchList(get().connections, { id, handIn: pick ?? undefined }) }),
  linkConnectionShow: (id, showId) => {
    const c = get().connections.find((x) => x.id === id)
    if (!c) return
    set({
      connections: patchList(get().connections, { id, showId }),
      tasks: relinkShow(get().tasks, id, c.showId ?? null, showId),
    })
  },
  removeConnection: async (id) => {
    await conn.remove(id)
    const ext = { ...get().ext }
    delete ext[id]
    set({
      connections: get().connections.filter((c) => c.id !== id),
      ext,
      // Imported tasks stay, as ordinary tasks.
      tasks: get().tasks.map((t) => (t.source?.connId === id ? { ...t, source: undefined } : t)),
    })
    if (get().backup.connId === id) {
      const next = get().connections.find((c) => isStorage(c.provider))
      set({ backup: { ...get().backup, connId: next?.id ?? null } })
    }
  },
  syncConnection: async (id) => {
    const c = get().connections.find((x) => x.id === id)
    if (!c) return
    const p = providerById(c.provider)
    const patchExt = (patch: Partial<ExtState>) => {
      const cur = get().ext[id] ?? { events: [], syncedAt: null, error: null, syncing: false }
      set({ ext: { ...get().ext, [id]: { ...cur, ...patch } } })
    }
    const startedAt = new Date().toISOString()
    patchExt({ syncing: true })
    const res = await conn.sync(id)
    if (!get().connections.some((x) => x.id === id)) return
    if (!res.ok) {
      patchExt({ syncing: false, error: errorText(res.error, p) })
      return
    }
    const now = Date.now()
    if (res.kind === 'storage') {
      patchExt({ storage: { used: res.used, total: res.total }, syncing: false, error: null, syncedAt: new Date().toISOString() })
      if (res.account && !c.account) get().updateConnection({ id, account: res.account })
      return
    }
    if (res.kind === 'events') {
      patchExt({ events: res.events.map((e) => fromGoogle(id, e)), calendars: res.calendars, syncing: false, error: null, syncedAt: new Date().toISOString() })
      return
    }
    if (res.kind === 'ics') {
      try {
        // Only calendar feeds need it, and it is a tenth of the app's code.
        const { parseIcs } = await import('./lib/ics')
        const events = parseIcs(res.text, id, new Date(now - 35 * DAY), new Date(now + 180 * DAY))
        patchExt({ events, syncing: false, error: null, syncedAt: new Date().toISOString() })
      } catch {
        patchExt({ syncing: false, error: errorText('format', p) })
      }
      return
    }
    const firstSync = !get().ext[id]?.syncedAt
    const { tasks, added, reopened } = mergeRemoteTasks(get().tasks, id, res.tasks, { showId: linkedShow(c, get().shows), makeId: uid, syncStartedAt: startedAt })
    set({ tasks })
    if (reopened.length === 1) get().notify(`“${reopened[0].title}” came back from ${c.name}: ${reopened[0].source?.status}`)
    else if (reopened.length > 1) get().notify(`${reopened.length} tasks came back from ${c.name}`)
    patchExt({ events: [], syncing: false, error: null, syncedAt: new Date().toISOString() })
    if (firstSync) {
      get().notify(added ? `Imported ${added} ${added === 1 ? 'task' : 'tasks'} from ${p.name}` : `${p.name} is connected. Nothing is assigned to you right now`)
    }
  },
  saveExtEvent: async (extId, next) => {
    const hit = Object.entries(get().ext).find(([, v]) => v.events.some((e) => e.id === extId))
    if (!hit) return false
    const [connId, st] = hit
    const prev = st.events.find((e) => e.id === extId)!
    const put = (fn: (list: ExtEvent[]) => ExtEvent[]) => {
      const cur = get().ext[connId]
      if (cur) set({ ext: { ...get().ext, [connId]: { ...cur, events: fn(cur.events) } } })
    }
    // Show the change at once; put it back if Google refuses.
    put((list) => list.map((e) => (e.id === extId ? { ...e, ...next } : e)))
    const res = await google.mutate(connId, { type: 'patch', calendarId: prev.cal!, calendarName: prev.calName, eventId: prev.ref!, body: googleBody(next) })
    if (!res.ok || !res.event) {
      put((list) => list.map((e) => (e.id === extId ? prev : e)))
      if (res.ok === false && res.error === 'notfound') {
        get().notify('That event was deleted in Google Calendar. Refreshing')
        get().syncConnection(connId)
      } else if (res.ok === false) get().notify(errorText(res.error, providerById('gcal')) || 'Google Calendar didn’t save the change')
      return false
    }
    const saved = fromGoogle(connId, { ...res.event, calName: prev.calName, recurring: prev.recurring })
    put((list) => list.map((e) => (e.id === extId ? saved : e)))
    return true
  },
  deleteExtEvent: async (extId) => {
    const hit = Object.entries(get().ext).find(([, v]) => v.events.some((e) => e.id === extId))
    if (!hit) return false
    const [connId, st] = hit
    const prev = st.events.find((e) => e.id === extId)!
    const cur = get().ext[connId]
    set({ ext: { ...get().ext, [connId]: { ...cur, events: cur.events.filter((e) => e.id !== extId) } } })
    const res = await google.mutate(connId, { type: 'delete', calendarId: prev.cal!, eventId: prev.ref! })
    if (!res.ok) {
      const now = get().ext[connId]
      if (now) set({ ext: { ...get().ext, [connId]: { ...now, events: [...now.events, prev] } } })
      get().notify(errorText(res.error, providerById('gcal')) || 'Google Calendar didn’t delete the event')
      return false
    }
    get().notify(`Deleted “${prev.title}” from Google Calendar`)
    return true
  },
  createGoogleEvent: async (connId, calendarId, draft) => {
    const cal = get().ext[connId]?.calendars?.find((c) => c.id === calendarId)
    const res = await google.mutate(connId, { type: 'insert', calendarId, calendarName: cal?.name, body: googleBody(draft) })
    if (!res.ok || !res.event) {
      if (res.ok === false) get().notify(errorText(res.error, providerById('gcal')) || 'Google Calendar didn’t add the event')
      return null
    }
    const ev = fromGoogle(connId, { ...res.event, calName: cal?.name })
    const cur = get().ext[connId] ?? { events: [], syncedAt: null, error: null, syncing: false }
    set({ ext: { ...get().ext, [connId]: { ...cur, events: [...cur.events, ev] } } })
    return ev.id
  },
  attachFiles: async (target, dest, files) => {
    const add = (att: Attachment) => {
      const patch = { id: target.id, files: [...filesOf(get(), target), att] }
      if (target.kind === 'task') get().updateTask(patch)
      else if (target.kind === 'shot') get().updateShot(patch)
      else get().updateNote(patch)
    }
    const now = () => new Date().toISOString()
    if (dest === 'local') {
      for (const f of files) add({ id: uid(), where: 'local', ref: f.path, name: f.name, size: f.size, addedAt: now() })
      return
    }
    const c = get().connections.find((x) => x.id === dest)
    if (!c) return
    const p = providerById(c.provider)
    const folder = folderFor(get(), target)
    for (const f of files) {
      const tid = uid()
      const put = (patch: Partial<Transfer> | null) => {
        const next = { ...get().transfers }
        if (patch === null) delete next[tid]
        else next[tid] = { ...(next[tid] ?? { id: tid, kind: 'upload', target, name: f.name, sent: 0, total: f.size }), ...patch }
        set({ transfers: next })
      }
      put({})
      const res = await storage.upload(c.id, f.path, folder, tid)
      put(null)
      if (!res.ok) {
        get().notify(`Couldn’t upload “${f.name}”. ${errorText(res.error, p)}`)
        continue
      }
      add({ id: uid(), where: c.provider as 'gdrive' | 'mega', connId: c.id, ref: res.file.ref, name: res.file.name, size: res.file.size, url: res.file.url, addedAt: now() })
    }
    if (files.length) get().syncConnection(c.id)
  },
  copyToTeam: async (target, project, files) => {
    const sub = target.kind === 'shot' ? get().shots.find((x) => x.id === target.id)?.code ?? null : null
    const res = await window.dailies?.team?.copy(project, sub, files.map((f) => f.path))
    if (!res) return
    if (res.files.length) get().addAttachments(target, res.files.map((f) => ({ where: 'local', ref: f.path, name: f.name, size: f.size })))
    if (!res.ok) get().notify('Couldn’t copy into the team folder. Check that it’s still there.')
    else if (res.failed.length) get().notify(`Couldn’t copy ${res.failed.length === 1 ? `“${res.failed[0]}”` : `${res.failed.length} files`} into the team folder. Check its free space, then try again.`)
  },
  addAttachments: (target, atts) => {
    const have = filesOf(get(), target)
    const fresh = atts.filter((a) => !have.some((h) => h.where === a.where && h.ref === a.ref))
    if (!fresh.length) {
      // By the name it has here, which a new link doesn't know.
      const same = have.find((h) => h.where === atts[0].where && h.ref === atts[0].ref)
      get().notify(`“${same?.name ?? atts[0].name}” is already attached`)
      return
    }
    const patch = { id: target.id, files: [...have, ...fresh.map((a) => ({ ...a, id: uid(), addedAt: new Date().toISOString() }))] }
    if (target.kind === 'task') get().updateTask(patch)
    else if (target.kind === 'shot') get().updateShot(patch)
    else get().updateNote(patch)
  },
  removeAttachment: (target, attId) => {
    const before = filesOf(get(), target)
    const att = before.find((a) => a.id === attId)
    const apply = (files: Attachment[]) => {
      if (target.kind === 'task') get().updateTask({ id: target.id, files })
      else if (target.kind === 'shot') get().updateShot({ id: target.id, files })
      else get().updateNote({ id: target.id, files })
    }
    apply(before.filter((a) => a.id !== attId))
    if (att) get().notify(`Removed “${att.name}”${att.where === 'local' ? '' : `. It’s still in ${providerById(att.where).name}`}`, () => apply([...filesOf(get(), target), att]))
  },
  openAttachment: async (att) => {
    if (att.linked) {
      const res = await storage.open(att, 'open:' + att.id)
      if (!res.ok) get().notify(`Couldn’t open “${att.name}”. Its link isn’t one Daykey can open.`)
      return
    }
    // A cloud reconnected since the upload still opens the file, as long as it's the same account.
    const c = att.where === 'local' ? undefined : get().connections.find((x) => x.id === att.connId) ?? get().connections.find((x) => x.provider === att.where)
    if (att.where !== 'local' && !c) {
      get().notify(`Connect ${providerById(att.where).name} again to open “${att.name}”`)
      return
    }
    const resolved = c ? { ...att, connId: c.id } : att
    const tid = 'open:' + att.id
    if (get().transfers[tid]) return
    if (att.where === 'mega') set({ transfers: { ...get().transfers, [tid]: { id: tid, kind: 'open', name: att.name, sent: 0, total: att.size } } })
    const res = await storage.open(resolved, tid)
    const next = { ...get().transfers }
    delete next[tid]
    set({ transfers: next })
    if (!res.ok) get().notify(`Couldn’t open “${att.name}”. ${errorText(res.error, providerById(c ? c.provider : 'gdrive'))}`)
    else if (res.revealed) get().notify(`Daykey doesn’t run programs from a team folder. “${att.name}” is shown in its folder`)
  },
  backupNow: async (manual) => {
    const { backup, connections } = get()
    const c = connections.find((x) => x.id === backup.connId)
    if (!c || get().backingUp) return false
    set({ backingUp: true })
    const s = get()
    const data: Record<string, unknown> = {}
    for (const k of BACKUP_KEYS) data[k] = s[k]
    const res = await storage.backup(c.id, { app: 'Daykey', kind: 'backup', createdAt: new Date().toISOString(), data })
    const p = providerById(c.provider)
    if (!res.ok) {
      set({ backingUp: false, backupError: errorText(res.error, p) })
      if (manual) get().notify(`Backup didn’t finish. ${errorText(res.error, p)}`)
      return false
    }
    set({ backingUp: false, backupError: null, backup: { ...get().backup, last: new Date().toISOString() } })
    if (manual) get().notify(`Backed up to ${p.name}`)
    return true
  },
  restoreBackup: async (connId, ref, label) => {
    const c = get().connections.find((x) => x.id === connId)
    if (!c) return false
    const p = providerById(c.provider)
    const res = await storage.readBackup(connId, ref)
    const raw = res.ok ? (res.data as { app?: string; data?: Partial<Data> }) : null
    if (!res.ok || !raw?.app || !['Daykey', 'Dailies'].includes(raw.app) || raw.data?.version !== 1) {
      get().notify(`Couldn’t restore that backup. ${res.ok ? 'It isn’t a Daykey backup.' : errorText(res.error, p)}`)
      return false
    }
    // What's here now is backed up first, so a restore can itself be undone.
    if (get().backup.connId && !(await get().backupNow(false))) {
      get().notify('Couldn’t back up what you have now, so nothing was restored. Try again')
      return false
    }
    const keep = { connections: get().connections, backup: get().backup, tracking: get().tracking, activity: get().activity, unrealWatch: get().unrealWatch, unrealProject: get().unrealProject, waits: get().waits, guide: get().guide }
    const restored = { ...emptyData(), ...raw.data, ...keep, sample: false } as Data
    set({ ...restored, selectedNoteId: null, selectedShotId: null, showFilter: null })
    get().notify(`Restored the backup from ${label}. What you had before is saved as the newest backup`)
    return true
  },
  syncAll: (olderThanMs = 0) => {
    const { connections, ext } = get()
    for (const c of connections) {
      const e = ext[c.id]
      if (e?.syncing) continue
      if (olderThanMs && e?.syncedAt && Date.now() - Date.parse(e.syncedAt) < olderThanMs) continue
      get().syncConnection(c.id)
    }
  },

  addShow: (s) => {
    const id = uid()
    set({ shows: [...get().shows, { ...s, id }] })
    return id
  },
  updateShow: (p) => set({ shows: patchList(get().shows, p) }),

  addTask: (t) => {
    const id = uid()
    const task: Task = {
      done: false, date: null, time: null, minutes: 0, priority: 0, showId: null, shotId: null,
      subtasks: [], notes: '', createdAt: new Date().toISOString(), completedAt: null, ...t, id,
    }
    set({ tasks: [...get().tasks, task] })
    return id
  },
  updateTask: (p) => set({ tasks: patchList(get().tasks, p) }),
  toggleTask: (id) => {
    const task = get().tasks.find((t) => t.id === id)
    if (task && !task.done && task.repeat && task.date) {
      // A repeating task stays behind as finished and hands its rhythm to the next one.
      const now = new Date().toISOString()
      const repeat = task.repeat
      const nextId = uid()
      const date = nextDate(task.date, repeat)
      const next: Task = { ...task, id: nextId, date, createdAt: now, reminded: undefined, subtasks: task.subtasks.map((s) => ({ ...s, id: uid(), done: false })) }
      set({
        tasks: [...get().tasks.map((t) => (t.id === id ? { ...t, done: true, completedAt: now, repeat: undefined, spawn: { id: nextId, repeat } } : t)), next],
      })
      get().notify(`Next “${task.title}” is on ${format(parseISO(date), 'EEE d MMM')}`, () => {
        if (get().tasks.find((t) => t.id === id)?.spawn) get().toggleTask(id)
      })
      return
    }
    if (task && task.done && task.spawn) {
      // Unticking takes the next one back, unless it has already been finished.
      const { id: nextId, repeat } = task.spawn
      const next = get().tasks.find((t) => t.id === nextId)
      const open = !next || !next.done
      set({
        tasks: get().tasks
          .filter((t) => !(open && t.id === nextId))
          .map((t) => (t.id === id ? { ...t, done: false, completedAt: null, spawn: undefined, repeat: open ? repeat : undefined } : t)),
      })
      return
    }
    set({
      tasks: get().tasks.map((t) =>
        t.id === id ? { ...t, done: !t.done, completedAt: !t.done ? new Date().toISOString() : null } : t,
      ),
    })
    // Finishing an imported task finishes it in the app it came from, where that app allows it.
    const src = task?.source
    const c = src ? get().connections.find((x) => x.id === src.connId) : undefined
    if (task && !task.done && src && c && providerById(c.provider).writesBack) {
      const name = providerById(c.provider).name
      if (!TRACKERS.has(c.provider)) {
        conn.complete(c.id, src.extId).then((r) => {
          if (!r.ok) get().notify(`Done here, but ${name} didn’t take the change. Close it there too`)
        })
      } else {
        handIn(c, src.extId, task.id)
      }
    }
    // Unticking stays here; forget the hand-in so a later tick starts fresh.
    if (task?.done && src?.handedIn) {
      set({ tasks: get().tasks.map((t) => (t.id === id && t.source ? { ...t, source: { ...t.source, handedIn: undefined, handedInAt: undefined } } : t)) })
    }
  },
  removeTask: (id) => {
    const prev = get().tasks
    const t = prev.find((x) => x.id === id)
    set({ tasks: prev.filter((x) => x.id !== id) })
    if (t) get().notify(`Deleted “${t.title}”`, () => set({ tasks: [...get().tasks, t] }))
  },

  addShot: (s) => {
    const id = uid()
    const shot: Shot = {
      kind: 'shot', sequence: '', task: 'Lighting', frameStart: 1001, frameEnd: 1100, fps: 24,
      status: 'notStarted', versions: [], due: null, notes: '', ...s, id,
    }
    set({ shots: [...get().shots, shot] })
    return id
  },
  updateShot: (p) => set({ shots: patchList(get().shots, p) }),
  addVersion: (shotId, note) =>
    set({
      shots: get().shots.map((s) =>
        s.id === shotId
          ? {
              ...s,
              status: s.status === 'notStarted' ? 'wip' : s.status,
              versions: [...s.versions, { n: (s.versions.at(-1)?.n ?? 0) + 1, date: new Date().toISOString(), note }],
            }
          : s,
      ),
    }),
  removeShot: (id) => {
    const s = get().shots.find((x) => x.id === id)
    set({ shots: get().shots.filter((x) => x.id !== id), selectedShotId: null })
    if (s) get().notify(`Deleted ${s.code}`, () => set({ shots: [...get().shots, s] }))
  },

  addEvent: (e) => {
    const id = uid()
    set({ events: [...get().events, { ...e, id }] })
    return id
  },
  updateEvent: (p) => set({ events: patchList(get().events, p) }),
  removeEvent: (id) => set({ events: get().events.filter((e) => e.id !== id) }),

  addRender: (r) => {
    const id = uid()
    const job: RenderJob = {
      showId: null, shotId: null, framesDone: 0, machines: 1, status: 'queued', syncedAt: null,
      createdAt: new Date().toISOString(), note: '', ...r, id,
    }
    set({ renders: [job, ...get().renders] })
    return id
  },
  // A change made by hand takes the job back from the renderer; its next report links it again by name.
  updateRender: (p) => set({ renders: patchList(get().renders, { link: undefined, ...p }) }),
  removeRender: (id) => set({ renders: get().renders.filter((r) => r.id !== id) }),

  startTimer: (showId, shotId, note = '') => {
    if (get().timer) get().stopTimer()
    set({ timer: { showId, shotId, note, start: new Date().toISOString() } })
  },
  stopTimer: () => {
    const t = get().timer
    if (!t) return
    const end = new Date().toISOString()
    const mins = (Date.parse(end) - Date.parse(t.start)) / 60000
    set({
      timer: null,
      time: mins >= 1 ? [...get().time, { id: uid(), showId: t.showId, shotId: t.shotId, start: t.start, end, note: t.note }] : get().time,
    })
  },
  addTime: (e) => set({ time: [...get().time, { ...e, id: uid() }] }),
  removeTime: (id) => set({ time: get().time.filter((e) => e.id !== id) }),

  createInvoice: (inv, entryIds, terms, business) => {
    // A per-shot invoice only bills the time on shots that got a price.
    const priced = new Set(inv.lines.map((l) => l.label.split(',')[0]))
    const bills = (e: TimeEntry) => entryIds.includes(e.id) && (terms.mode !== 'shot' || priced.has(get().shots.find((x) => x.id === e.shotId)?.code ?? ''))
    set({
      invoices: [...get().invoices, inv],
      time: get().time.map((e) => (bills(e) ? { ...e, invoiceId: inv.id } : e)),
      shows: patchList(get().shows, { id: inv.showId, billing: terms }),
      business,
    })
  },
  removeInvoice: (id) => {
    const inv = get().invoices.find((x) => x.id === id)
    if (!inv) return
    const freed = new Set(get().time.filter((e) => e.invoiceId === id).map((e) => e.id))
    set({ invoices: get().invoices.filter((x) => x.id !== id), time: get().time.map((e) => (freed.has(e.id) ? { ...e, invoiceId: undefined } : e)) })
    get().notify(`Deleted invoice ${inv.number}. Its hours are unbilled again`, () =>
      set({ invoices: [...get().invoices, inv], time: get().time.map((e) => (freed.has(e.id) ? { ...e, invoiceId: id } : e)) }),
    )
  },
  renderEvent: (ev) => {
    const { renders, job, before } = applyRenderEvent(get().renders, get().shots, get().shows, ev)
    if (!job) return
    set({ renders })
    if (job.status === before?.status) return
    const text = job.status === 'done' ? `${job.name} finished rendering` : job.status === 'failed' ? `${job.name} failed to render` : null
    if (text) {
      window.dailies?.notify(job.status === 'done' ? 'Render finished' : 'Render failed', job.name)
      get().notify(text)
    }
  },
  activitySample: (s) => {
    if (get().tracking) set({ activity: addSample(get().activity, s, get().shots, get().shows) })
  },
  updateActivity: (p) => set({ activity: patchList(get().activity, p) }),
  addActivity: (ids) => {
    const picked = get().activity.filter((b) => ids.includes(b.id) && b.state === 'new' && b.showId)
    if (!picked.length) return
    const entries: TimeEntry[] = picked.map((b) => ({ id: uid(), showId: b.showId!, shotId: b.shotId, start: b.start, end: b.end, note: b.app }))
    const done = new Set(picked.map((b) => b.id))
    set({ time: [...get().time, ...entries], activity: get().activity.map((b) => (done.has(b.id) ? { ...b, state: 'added' } : b)) })
    const added = new Set(entries.map((e) => e.id))
    get().notify(`Added ${entries.length} ${entries.length === 1 ? 'entry' : 'entries'} to your time`, () =>
      set({ time: get().time.filter((e) => !added.has(e.id)), activity: get().activity.map((b) => (done.has(b.id) ? { ...b, state: 'new' } : b)) }),
    )
  },

  addNote: (n = {}) => {
    const id = uid()
    set({
      notes: [{ title: '', body: '', showId: null, ...n, id, updatedAt: new Date().toISOString() }, ...get().notes],
      selectedNoteId: id,
    })
    return id
  },
  updateNote: (p) => set({ notes: patchList(get().notes, { ...p, updatedAt: new Date().toISOString() }) }),
  removeNote: (id) => {
    const n = get().notes.find((x) => x.id === id)
    set({ notes: get().notes.filter((x) => x.id !== id), selectedNoteId: null })
    // A note is the one thing here you cannot retype from memory, so its delete can be taken back like a task's.
    if (n) get().notify(`Deleted “${n.title || 'Untitled note'}”`, () => set({ notes: [...get().notes, n], selectedNoteId: n.id }))
  },
}))

useStore.subscribe((s, prev) => {
  if (!s.ready || !prev.ready) return
  if (s.ext !== prev.ext) {
    const out: Record<string, { events: ExtEvent[]; syncedAt: string | null; calendars?: GCalendar[]; storage?: ExtState['storage'] }> = {}
    for (const [k, v] of Object.entries(s.ext)) out[k] = { events: v.events, syncedAt: v.syncedAt, calendars: v.calendars, storage: v.storage }
    try {
      localStorage.setItem(EXT_KEY, JSON.stringify(out))
    } catch {
      /* the cache is optional */
    }
  }
  if (!s.locked && DATA_KEYS.some((k) => s[k] !== prev[k])) persist()
})

// What you do ticks off the guide. A restored backup swaps the profile too, and is nobody doing anything.
useStore.subscribe((s, prev) => {
  const g = s.guide
  if (!g || g !== prev.guide || s.profile !== prev.profile) return
  const done = achieved(prev, s).filter((x) => !g.done.includes(x))
  if (done.length) useStore.setState({ guide: { ...g, done: [...g.done, ...done] } })
})

/** Everything but what only overlays, toasts and the cloud show, so a view isn't drawn again when one of those changes. */
export const useData = () =>
  useStore(useShallow(({ toast, paletteOpen, quickAddOpen, quickAddText, settings, transfers, ext, backingUp, backupError, ...rest }) => rest))
