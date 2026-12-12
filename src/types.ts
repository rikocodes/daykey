export type TapeColor = 'yellow' | 'orange' | 'blue' | 'white' | 'green' | 'red' | 'pink' | 'violet'

export interface Show {
  id: string
  name: string
  client: string
  tape: TapeColor
  dayRate: number
  currency: string
  hoursPerDay: number
  archived?: boolean
  /** How this one is invoiced, remembered from the last invoice. */
  billing?: BillingTerms
}

export type InvoiceMode = 'day' | 'hour' | 'shot'

export interface BillingTerms {
  mode: InvoiceMode
  /** How a worked day is counted: as logged, rounded up to half days, or any work is a full day. */
  rounding: 'exact' | 'half' | 'full'
  /** Hours past a day's length are billed at the hourly rate times this. 0 turns overtime off. */
  overtime: number
  /** Kit or box rental per day worked. */
  kitFee: number
  taxPct: number
  /** The client's name and address as printed on the invoice. */
  billTo: string
}

export interface InvoiceLine {
  label: string
  qty: number
  unit: string
  rate: number
  amount: number
}

export interface Invoice {
  id: string
  number: string
  showId: string
  issued: string // yyyy-MM-dd
  due: string
  periodFrom: string
  periodTo: string
  currency: string
  lines: InvoiceLine[]
  taxPct: number
  billTo: string
  note: string
}

/** Your own details, printed on every invoice. */
export interface Business {
  from: string
  payment: string
}

/** A stretch of work seen in a 3D or compositing app, waiting for you to add or dismiss it. */
export interface ActivityBlock {
  id: string
  app: string
  title: string
  showId: string | null
  shotId: string | null
  start: string
  end: string
  state: 'new' | 'added' | 'dismissed'
}

export type ShotStatus = 'notStarted' | 'wip' | 'review' | 'cbb' | 'final' | 'hold' | 'omit'

export interface Version {
  n: number
  date: string // ISO
  note: string
}

export interface Shot {
  id: string
  showId: string
  kind: 'shot' | 'asset'
  code: string
  sequence: string
  task: string
  frameStart: number
  frameEnd: number
  fps: number
  status: ShotStatus
  versions: Version[]
  due: string | null // yyyy-MM-dd
  notes: string
  files?: Attachment[]
  /** Bid: hours this shot or asset was estimated at. */
  estimate?: number
}

export interface Subtask {
  id: string
  title: string
  done: boolean
}

export interface Task {
  id: string
  title: string
  done: boolean
  date: string | null // scheduled / due day, yyyy-MM-dd
  time: string | null // HH:mm
  /** Estimate: how much work it is. */
  minutes: number
  /** How long its box on the calendar is, once you've set that. Until then the estimate decides. */
  blockMin?: number
  priority: 0 | 1 | 2 | 3
  showId: string | null
  shotId: string | null
  subtasks: Subtask[]
  notes: string
  createdAt: string
  completedAt: string | null
  /** Set when the task was imported from a connected app. */
  source?: TaskSource
  files?: Attachment[]
  /** Comes back on this rhythm: finishing it creates the next one. Needs a date. */
  repeat?: Repeat
  /** Minutes before the task is due to send a reminder. Due means its time, or 09:00 when it only has a date. */
  remind?: number
  /** The reminder moment already shown, so it isn't sent twice. */
  reminded?: string
  /** On a finished repeating task: the next one it created, so unticking can take it back. */
  spawn?: { id: string; repeat: Repeat }
}

export type Repeat = 'daily' | 'weekdays' | 'weekly' | 'biweekly' | 'monthly'

/** A file linked to a task, shot or note: uploaded to a connected cloud, or a path on this computer. */
export interface Attachment {
  id: string
  where: 'gdrive' | 'mega' | 'local'
  /** The storage connection it lives in. Not set for local files and share links. */
  connId?: string
  /** Drive file id, MEGA node id, or the local path. */
  ref: string
  name: string
  size: number
  url?: string
  /** A share link that was pasted in. It opens in the browser, with no connection needed. */
  linked?: boolean
  addedAt: string
}

export interface BackupSettings {
  /** Storage connection backups go to. */
  connId: string | null
  daily: boolean
  last: string | null
}

export interface TaskSource {
  connId: string
  extId: string
  key?: string
  url?: string
  /** Due date the remote app last reported, so local rescheduling isn't overwritten. */
  due: string | null
  /** The task's status in the app it came from, as that app names it. */
  status?: string
  /** The status Daykey handed the task in with, in the form sync reports it. A different one later means a retake. */
  handedIn?: string
  /** When Daykey handed it in, so a sync already under way can't undo it. */
  handedInAt?: string
}

export type EventKind = 'meeting' | 'dailies' | 'review' | 'delivery'

export interface CalEvent {
  id: string
  title: string
  start: string // ISO
  end: string // ISO
  kind: EventKind
  showId: string | null
}

export type RenderStatus = 'queued' | 'rendering' | 'paused' | 'done' | 'failed' | 'cancelled'

export interface RenderJob {
  id: string
  name: string
  showId: string | null
  shotId: string | null
  frames: number
  framesDone: number // frames confirmed at `syncedAt`
  secPerFrame: number
  machines: number
  status: RenderStatus
  syncedAt: string | null // ISO, when framesDone was last confirmed / render started
  createdAt: string
  note: string
  /** Set when a renderer reports to this job through the render link. */
  link?: { key: string; seen: string }
}

export interface TimeEntry {
  id: string
  showId: string
  shotId: string | null
  start: string
  end: string
  note: string
  /** The invoice this entry was billed on. */
  invoiceId?: string
}

export interface RunningTimer {
  showId: string
  shotId: string | null
  start: string
  note: string
}

export interface Note {
  id: string
  title: string
  body: string
  showId: string | null
  updatedAt: string
  files?: Attachment[]
}

export interface Profile {
  name: string
  roleId: string
  workMode: 'freelance' | 'studio' | 'both'
  modules: { tracker: 'shots' | 'assets' | 'none'; renders: boolean; time: boolean; billing: boolean }
  /** Square photo as a data URL, 256 px. */
  avatar?: string
  createdAt: string
}

export type ProviderId = 'gcal' | 'google' | 'outlook' | 'icloud' | 'ics' | 'todoist' | 'linear' | 'jira' | 'kitsu' | 'ftrack' | 'gdrive' | 'mega'

export interface Connection {
  id: string
  provider: ProviderId
  /** Name the user gave it, e.g. "Studio" or "Personal". */
  name: string
  /** Account or calendar name the service reported. */
  account: string
  tape: TapeColor
  addedAt: string
  /** Google calendars the user turned off in Daykey. */
  hidden?: string[]
  /** Task apps and trackers: the show this connection's tasks belong to. */
  showId?: string | null
  /** Kitsu, ftrack and Jira: the status ticking a task sets there. Unset means Daykey's suggestion. */
  handIn?: { id: string; name: string }
}

/** A read-only event from a connected calendar. Not saved with your data. */
export interface ExtEvent {
  id: string
  connId: string
  title: string
  start: string
  end: string
  allDay: boolean
  location: string
  /** Google Calendar only: which calendar and event this is, and whether Daykey may change it. */
  cal?: string
  calName?: string
  ref?: string
  editable?: boolean
  recurring?: boolean
  link?: string
}

/** A shader compile Daykey saw in the open Unreal project's editor log. */
export interface Wait {
  id: string
  app: 'unreal'
  kind: 'shaders'
  project: string
  start: string
  end: string
  total: number
  left: number
  state: 'done' | 'stopped'
}

/** The compile in progress, as the desktop app reports it. Not saved. */
export type RunningWait = Omit<Wait, 'end' | 'state'> & { end: null; state: 'running' }

/** What the Unreal watcher sees. Not saved. */
export interface UnrealStatus {
  project: string | null
  error?: 'nolog' | 'noproject'
  lastSeen?: { left: number; at: string }
}

export interface Data {
  version: 1
  profile: Profile | null
  shows: Show[]
  shots: Shot[]
  tasks: Task[]
  events: CalEvent[]
  renders: RenderJob[]
  time: TimeEntry[]
  timer: RunningTimer | null
  notes: Note[]
  connections: Connection[]
  backup: BackupSettings
  sample: boolean
  invoices: Invoice[]
  business: Business
  /** Watch which file is open in 3D apps. Off until turned on. */
  tracking: boolean
  activity: ActivityBlock[]
  /** Watch the open Unreal project's log for shader compiles. Off until turned on. */
  unrealWatch: boolean
  /** A .uproject picked by hand, used when the editor's command line names none. */
  unrealProject: string | null
  waits: Wait[]
  /** The getting started guide's progress. Null when it isn't running. */
  guide: Guide | null
}

export type GuideStep = 'task' | 'time' | 'track' | 'render' | 'timer' | 'find'

export interface Guide {
  done: GuideStep[]
  skipped: GuideStep[]
}

export type View = 'today' | 'calendar' | 'tasks' | 'assigned' | 'shots' | 'renders' | 'time' | 'notes' | 'team'
