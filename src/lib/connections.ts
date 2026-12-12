import type { Attachment, ProviderId } from '../types'

export type ProviderGroup = 'calendar' | 'tasks' | 'pipeline' | 'storage'
export type ConnErrorCode = 'auth' | 'notfound' | 'network' | 'format' | 'server' | 'unsupported' | 'missing' | 'desktop' | 'denied' | 'timeout' | 'cancelled' | 'noclient' | 'forbidden' | 'mfa' | 'full' | 'apioff' | 'blocked' | 'nofile' | 'noapp' | 'notransition' | 'invalid'

export interface ProviderField {
  key: string
  label: string
  placeholder: string
  type?: 'password' | 'url' | 'email' | 'text'
}

export interface Provider {
  id: ProviderId
  name: string
  group: ProviderGroup
  /** What it brings into Daykey, one line. */
  line: string
  /** Where to find the value to paste. */
  steps: string[]
  link?: { label: string; href: string }
  fields: ProviderField[]
  /** Ticking a task in Daykey changes it there too: done in Todoist and Linear, the hand-in status in trackers. */
  writesBack?: boolean
  /** Not listed on its own; reached from another provider's connect screen. */
  hidden?: boolean
}

const feedField = (placeholder: string): ProviderField => ({ key: 'url', label: 'Calendar address', placeholder, type: 'password' })

export const PROVIDERS: Provider[] = [
  {
    id: 'gcal', name: 'Google Calendar', group: 'calendar', line: 'Your events, two-way', hidden: true,
    steps: [], fields: [],
  },
  {
    id: 'google', name: 'Google Calendar', group: 'calendar', line: 'Your events, read-only',
    steps: ['In Google Calendar, open Settings and pick your calendar on the left', 'Under Integrate calendar, copy Secret address in iCal format', 'Paste it below'],
    link: { label: 'Open Google Calendar settings', href: 'https://calendar.google.com/calendar/r/settings' },
    fields: [feedField('https://calendar.google.com/calendar/ical/…/basic.ics')],
  },
  {
    id: 'outlook', name: 'Outlook', group: 'calendar', line: 'Your events, read-only',
    steps: ['In Outlook on the web, open Settings, then Calendar, then Shared calendars', 'Under Publish a calendar, choose a calendar and Can view all details, then Publish', 'Copy the ICS link and paste it below'],
    link: { label: 'Open Outlook calendar settings', href: 'https://outlook.office.com/calendar/options/calendar/SharedCalendars' },
    fields: [feedField('https://outlook.office365.com/owa/calendar/…/calendar.ics')],
  },
  {
    id: 'icloud', name: 'Apple iCloud Calendar', group: 'calendar', line: 'Your events, read-only',
    steps: ['In the Calendar app or on iCloud.com, open the share options for a calendar', 'Turn on Public Calendar and copy the link', 'Paste it below. Links that start with webcal work too'],
    fields: [feedField('webcal://p01-caldav.icloud.com/published/2/…')],
  },
  {
    id: 'ics', name: 'Other calendar feed', group: 'calendar', line: 'Any ICS or webcal address, read-only',
    steps: ['Copy the subscription address of any calendar that offers one: Fastmail, Proton, a studio schedule, a holiday calendar', 'Paste it below'],
    fields: [feedField('https://…/calendar.ics')],
  },
  {
    id: 'todoist', name: 'Todoist', group: 'tasks', line: 'Open tasks. Done syncs back', writesBack: true,
    steps: ['In Todoist, open Settings, then Integrations, then Developer', 'Copy your API token and paste it below'],
    link: { label: 'Open Todoist integrations', href: 'https://app.todoist.com/app/settings/integrations/developer' },
    fields: [{ key: 'token', label: 'API token', placeholder: 'Paste your API token', type: 'password' }],
  },
  {
    id: 'linear', name: 'Linear', group: 'tasks', line: 'Issues assigned to you. Done syncs back', writesBack: true,
    steps: ['In Linear, open Settings, then Security & access', 'Under Personal API keys, create a key with read and write access', 'Paste it below'],
    link: { label: 'Open Linear security settings', href: 'https://linear.app/settings/account/security' },
    fields: [{ key: 'key', label: 'Personal API key', placeholder: 'lin_api_…', type: 'password' }],
  },
  {
    id: 'jira', name: 'Jira', group: 'tasks', line: 'Open issues assigned to you. Ticking moves them on', writesBack: true,
    steps: ['Create an API token on your Atlassian account page', 'Enter your Jira site, the email you sign in with, and the token'],
    link: { label: 'Create an Atlassian API token', href: 'https://id.atlassian.com/manage-profile/security/api-tokens' },
    fields: [
      { key: 'site', label: 'Jira site', placeholder: 'yourstudio.atlassian.net', type: 'url' },
      { key: 'email', label: 'Email', placeholder: 'you@studio.com', type: 'email' },
      { key: 'token', label: 'API token', placeholder: 'Paste your API token', type: 'password' },
    ],
  },
  {
    id: 'kitsu', name: 'Kitsu', group: 'pipeline', line: 'Shot and asset tasks assigned to you. Ticking hands them in', writesBack: true,
    steps: ['Enter the address you open Kitsu at, and the email and password you sign in with', 'Daykey stores them encrypted on this computer and only sends them to your Kitsu server'],
    fields: [
      { key: 'server', label: 'Kitsu address', placeholder: 'https://kitsu.yourstudio.com', type: 'url' },
      { key: 'email', label: 'Email', placeholder: 'you@studio.com', type: 'email' },
      { key: 'password', label: 'Password', placeholder: 'Your Kitsu password', type: 'password' },
    ],
  },
  {
    id: 'ftrack', name: 'ftrack', group: 'pipeline', line: 'Tasks assigned to you. Ticking hands them in', writesBack: true,
    steps: ['In ftrack, open your profile, then Security settings', 'Create a personal API key and paste it below with your username'],
    fields: [
      { key: 'server', label: 'ftrack address', placeholder: 'https://yourstudio.ftrackapp.com', type: 'url' },
      { key: 'user', label: 'Username', placeholder: 'Your ftrack username', type: 'text' },
      { key: 'key', label: 'API key', placeholder: 'Paste your API key', type: 'password' },
    ],
  },
  {
    id: 'gdrive', name: 'Google Drive', group: 'storage', line: 'Upload files to tasks, shots and notes, and back up Daykey',
    steps: [], fields: [],
  },
  {
    id: 'mega', name: 'MEGA', group: 'storage', line: 'Upload files to tasks, shots and notes, and back up Daykey. End-to-end encrypted',
    steps: ['Enter the email and password you sign in to MEGA with'],
    fields: [
      { key: 'email', label: 'Email', placeholder: 'you@studio.com', type: 'email' },
      { key: 'password', label: 'Password', placeholder: 'Your MEGA password', type: 'password' },
    ],
  },
]

export const providerById = (id: ProviderId) => PROVIDERS.find((p) => p.id === id)!
export const isCalendar = (id: ProviderId) => providerById(id).group === 'calendar'
export const isStorage = (id: ProviderId) => providerById(id).group === 'storage'

export const GROUP_LABEL: Record<ProviderGroup, string> = {
  calendar: 'Calendars',
  tasks: 'Tasks and issues',
  pipeline: 'Production trackers',
  storage: 'Cloud storage',
}

/** What went wrong and what to do, for a failed connect or sync. */
export function errorText(code: ConnErrorCode | string, p: Provider): string {
  const cal = p.group === 'calendar'
  if (p.id === 'gcal' && code === 'auth') return 'Google signed Daykey out of this account. Disconnect it and sign in with Google again.'
  if (p.id === 'gdrive' && code === 'auth') return 'Google signed Daykey out of this Drive. Disconnect it and sign in with Google again.'
  if (p.id === 'mega' && code === 'auth') return 'MEGA ended this session. Disconnect it and sign in again.'
  switch (code) {
    case 'auth':
      return cal
        ? `${p.name} refused the address. It may have been reset. Copy a fresh one and reconnect.`
        : `${p.name} didn’t accept those details. Check them, or create a new key, and try again.`
    case 'notfound':
      return cal ? 'Nothing was found at that address. Check you copied all of it.' : `No ${p.name} was found at that address. Check the site or server name.`
    case 'format':
      return cal ? 'That address doesn’t point to a calendar. Copy the iCal or ICS link, not the page link.' : `${p.name} sent back something Daykey can’t read. Check the address.`
    case 'network':
      return `Couldn’t reach ${p.name}. Check your connection and try again.`
    case 'server':
      return `${p.name} had a problem answering. Try again in a few minutes.`
    case 'missing':
      return 'The saved sign-in for this connection is gone. Disconnect it and connect again.'
    case 'denied':
      return 'Google sign-in was cancelled. Try again and choose Allow to let Daykey see and edit your calendar.'
    case 'timeout':
      return 'Google sign-in timed out. Try again and finish the steps in your browser within five minutes.'
    case 'cancelled':
      return ''
    case 'noclient':
      return p.id === 'google' ? 'This copy of Daykey isn’t set up for Google sign-in. Use the private address below instead.' : 'This copy of Daykey isn’t set up for Google sign-in.'
    case 'forbidden':
      return `${p.name} didn’t allow that change. You may only have view access to this calendar.`
    case 'mfa':
      return 'This account uses two-step sign-in. Enter the code from your authenticator app.'
    case 'full':
      return `${p.name} is full. Free up space there, then try again.`
    case 'apioff':
      return 'The Google Drive API is off for this copy of Daykey. Turn it on in Google Cloud, then try again.'
    case 'blocked':
      return 'MEGA has blocked this account. Sign in at mega.nz to sort it out.'
    case 'nofile':
      return 'That file isn’t there any more. It may have been moved or deleted.'
    case 'noapp':
      return 'Windows has no app set up to open this kind of file.'
    case 'desktop':
      return 'Connected apps work in the Daykey desktop app.'
    default:
      return 'Something went wrong. Try again.'
  }
}

type Res<T> = ({ ok: true } & T) | { ok: false; error: ConnErrorCode; detail?: string }
export type RemoteTask = { extId: string; key?: string; title: string; due: string | null; time: string | null; priority: number; url?: string; status?: string }
export type GCalendar = { id: string; name: string; primary: boolean; writable: boolean; selected: boolean }
export type GEvent = Omit<import('../types').ExtEvent, 'id' | 'connId'> & { ref: string; cal: string }
export type SyncPayload = { kind: 'ics'; text: string } | { kind: 'tasks'; tasks: RemoteTask[] } | { kind: 'events'; events: GEvent[]; calendars: GCalendar[] } | { kind: 'storage'; used: number; total: number; account: string }
export type GoogleOp =
  | { type: 'patch'; calendarId: string; calendarName?: string; eventId: string; body: object }
  | { type: 'insert'; calendarId: string; calendarName?: string; body: object }
  | { type: 'delete'; calendarId: string; eventId: string }

interface Bridge {
  connect: (provider: ProviderId, secret: Record<string, string>) => Promise<Res<{ id: string; account: string }>>
  sync: (id: string) => Promise<Res<SyncPayload>>
  complete: (id: string, extId: string, choice?: string) => Promise<Res<{ status?: string }>>
  statuses: (id: string) => Promise<Res<{ options: { id: string; name: string }[]; suggested: string | null }>>
  remove: (id: string) => Promise<Res<object>>
  clear: () => Promise<Res<object>>
}

/** Outside Electron (plain browser preview) only calendar feeds work, fetched directly. */
const devSecrets = new Map<string, string>()
async function fetchFeed(u: string): Promise<Res<SyncPayload>> {
  try {
    const res = await fetch(u.replace(/^webcals?:\/\//i, 'https://'))
    if (res.status === 401 || res.status === 403) return { ok: false, error: 'auth' }
    if (!res.ok) return { ok: false, error: res.status === 404 ? 'notfound' : 'server' }
    const text = await res.text()
    if (!/BEGIN:VCALENDAR/i.test(text)) return { ok: false, error: 'format' }
    return { ok: true, kind: 'ics', text }
  } catch {
    return { ok: false, error: 'network' }
  }
}
const browserBridge: Bridge = {
  async connect(provider, secret) {
    if (!isCalendar(provider)) return { ok: false, error: 'desktop' }
    const r = await fetchFeed(secret.url)
    if (!r.ok) return r
    const id = crypto.randomUUID()
    devSecrets.set(id, secret.url)
    const m = r.kind === 'ics' ? r.text.match(/^X-WR-CALNAME:(.+)$/im) : null
    return { ok: true, id, account: m ? m[1].trim() : '' }
  },
  async sync(id) {
    const u = devSecrets.get(id)
    return u ? fetchFeed(u) : { ok: false, error: 'missing' }
  },
  async complete() { return { ok: false, error: 'desktop' } },
  async statuses() { return { ok: false, error: 'desktop' } },
  async remove(id) { devSecrets.delete(id); return { ok: true } },
  async clear() { devSecrets.clear(); return { ok: true } },
}

export const conn: Bridge = (window as unknown as { dailies?: { conn?: Bridge } }).dailies?.conn ?? browserBridge

interface GoogleBridge {
  available: () => Promise<boolean>
  signIn: (kind?: 'calendar' | 'drive') => Promise<Res<{ id: string; account: string; existing?: boolean }>>
  cancel: () => Promise<void>
  mutate: (id: string, op: GoogleOp) => Promise<Res<{ event?: GEvent }>>
}

export const google: GoogleBridge = (window as unknown as { dailies?: { google?: GoogleBridge } }).dailies?.google ?? {
  available: async () => false,
  signIn: async () => ({ ok: false, error: 'desktop' }),
  cancel: async () => {},
  mutate: async () => ({ ok: false, error: 'desktop' }),
}

/* ---------- Cloud storage ---------- */

export type LocalFile = { path: string; name: string; size: number }
export type UploadedFile = { ref: string; name: string; size: number; url?: string }
export type BackupFile = { ref: string; name: string; size: number; createdAt: string }

/** A file or folder in a cloud, as its browser shows it. */
export interface CloudItem { id: string; name: string; dir: boolean; size: number; at: string | null; /** Search results: the folder it is in. */ in?: string }
export interface CloudListing { path: { id: string; name: string }[]; items: CloudItem[]; /** How many more there are than fit. */ more: number }

interface StorageBridge {
  /** MEGA only: Google Drive lets Daykey see just the files it added. */
  list: (connId: string, opts: { folder: string | null; q: string; fresh: boolean }) => Promise<Res<CloudListing>>
  megaConnect: (creds: { email: string; password: string; code?: string }) => Promise<Res<{ id: string; account: string }>>
  pick: () => Promise<LocalFile[]>
  describe: (files: File[]) => Promise<LocalFile[]>
  upload: (connId: string, file: string, folder: string[], uploadId: string) => Promise<Res<{ file: UploadedFile }>>
  open: (att: Attachment, openId: string) => Promise<Res<{ revealed?: boolean }>>
  reveal: (path: string) => Promise<Res<object>>
  onProgress: (cb: (p: { uploadId: string; sent: number; total: number }) => void) => () => void
  backup: (connId: string, data: object) => Promise<Res<{ file: UploadedFile; pruned: number }>>
  backups: (connId: string) => Promise<Res<{ backups: BackupFile[] }>>
  readBackup: (connId: string, ref: string) => Promise<Res<{ data: unknown }>>
}

type Raw = {
  mega?: { connect: StorageBridge['megaConnect'] }
  files?: Pick<StorageBridge, 'pick' | 'describe' | 'list' | 'upload' | 'open' | 'reveal' | 'onProgress'>
  backup?: { run: StorageBridge['backup']; list: StorageBridge['backups']; read: StorageBridge['readBackup'] }
}
const raw = (window as unknown as { dailies?: Raw }).dailies
const off = async () => ({ ok: false as const, error: 'desktop' as const })

export const storage: StorageBridge = raw?.files && raw.mega && raw.backup
  ? { megaConnect: raw.mega.connect, ...raw.files, backup: raw.backup.run, backups: raw.backup.list, readBackup: raw.backup.read }
  : { megaConnect: off, pick: async () => [], describe: async () => [], list: off, upload: off, open: off, reveal: off, onProgress: () => () => {}, backup: off, backups: off, readBackup: off }

export const hasDesktop = !!raw?.files

export function fmtBytes(n: number): string {
  if (!n) return '0 KB'
  const u = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)))
  const v = n / 1024 ** i
  return `${i === 0 ? v : v < 10 ? v.toFixed(1) : Math.round(v)} ${u[i]}`
}
