// Team folders, as the page sees them. electron/teamfolder.cjs does the looking.

export type TeamKind = 'added' | 'version' | 'renamed' | 'moved' | 'movedRenamed' | 'folderRenamed' | 'folderMoved' | 'deleted'
export type TeamStatus = 'looking' | 'ok' | 'missing' | 'different' | 'toomany'
export type TeamError = 'missing' | 'drive' | 'home' | 'windows' | 'data' | 'linked' | 'volume' | 'toomany' | 'project'

export interface TeamSummary { id: string; folder: string; status: TeamStatus; seenAt: string; latest: string | null }
export interface TeamEntry {
  id: string
  at: string
  kind: TeamKind
  /** Relative to the folder. The first file's, for a batch. */
  path: string
  from?: string
  /** Files in a batch, or in a folder that moved. */
  count?: number
  mtime?: number
  /** Found when Daykey started. */
  closed?: boolean
  /** Where the file is now, or null when it is gone. */
  here: string | null
  program: boolean
}
export interface TeamName { path: string; from?: string; here: string | null; program: boolean }
export interface TeamData {
  id: string
  folder: string
  status: TeamStatus
  linkedAt: string
  seenAt: string
  restarted: boolean
  max: number
  files: number
  total: number
  entries: TeamEntry[]
}
export interface TeamFile { project: string; change: { kind: TeamKind; at: string; closed?: boolean } | null }
type Done = { ok: boolean; error?: string; revealed?: boolean }

export interface TeamBridge {
  active: (ids: string[]) => Promise<void>
  list: () => Promise<TeamSummary[]>
  get: (id: string, limit: number) => Promise<TeamData | null>
  names: (id: string, entry: string) => Promise<TeamName[]>
  choose: (id: string) => Promise<{ ok: boolean; cancelled?: boolean; error?: TeamError }>
  remove: (id: string) => Promise<{ ok: boolean }>
  undo: (id: string) => Promise<{ ok: boolean }>
  adopt: (id: string) => Promise<{ ok: boolean }>
  seen: (id: string) => Promise<void>
  look: (id: string) => Promise<void>
  open: (id: string, entry: string, name?: string) => Promise<Done>
  show: (id: string, entry?: string, name?: string) => Promise<Done>
  path: (id: string, entry: string, name?: string) => Promise<Done>
  files: (paths: string[]) => Promise<Record<string, TeamFile>>
  copy: (id: string, sub: string | null, paths: string[]) => Promise<{ ok: boolean; error?: string; files: { path: string; name: string; size: number }[]; failed: string[] }>
  clear: () => Promise<{ ok: boolean }>
  onChanged: (cb: (e: { id: string | null }) => void) => () => void
}

export const baseName = (p: string) => p.slice(p.lastIndexOf('/') + 1)
export const folderOf = (p: string) => p.slice(0, Math.max(0, p.lastIndexOf('/')))
const placed = (dir: string) => dir || 'the top folder'

/** What happened, in words. */
export function changeText(e: { kind: TeamKind; path: string; from?: string; count?: number }): string {
  const batch = !!e.count && !e.kind.startsWith('folder')
  switch (e.kind) {
    case 'added': return 'Added'
    case 'version': return batch ? 'New versions' : 'New version'
    case 'deleted': return 'Deleted'
    case 'renamed': return batch ? 'Renamed' : `Renamed from ${baseName(e.from ?? '')}`
    case 'moved': return batch ? 'Moved here' : `Moved from ${placed(folderOf(e.from ?? ''))}`
    case 'movedRenamed': return batch ? 'Moved here and renamed' : `Moved from ${placed(folderOf(e.from ?? ''))}, was ${baseName(e.from ?? '')}`
    case 'folderRenamed': return `Folder renamed from ${baseName(e.from ?? '')}`
    case 'folderMoved': return `Folder moved from ${placed(folderOf(e.from ?? ''))}`
  }
}

/** The short form, beside an attached file. */
export const changeWord = (kind: TeamKind): string => ({
  added: 'Added', version: 'New version', deleted: 'Deleted', renamed: 'Renamed', moved: 'Moved', movedRenamed: 'Moved', folderRenamed: 'Moved', folderMoved: 'Moved',
})[kind]

export function entryTitle(e: { path: string; count?: number; kind: TeamKind }): string {
  if (!e.count || e.kind.startsWith('folder')) return baseName(e.path)
  return `${baseName(e.path)} and ${(e.count - 1).toLocaleString('en-US')} more`
}

export function refusalText(code: TeamError | undefined, noun: string): string {
  switch (code) {
    case 'drive': return 'That’s a whole drive. Choose a folder on it.'
    case 'home': return 'That folder holds everything you have. Choose one inside it.'
    case 'windows': return 'That’s part of Windows. Choose another folder.'
    case 'data': return 'Daykey keeps its own data in there. Choose another folder.'
    case 'linked': return `Another ${noun} already follows that folder, or one around or inside it.`
    case 'volume': return 'Daykey can only follow a folder on this computer’s own NTFS drives, not a network or cloud drive.'
    case 'toomany': return 'That folder has more than 50,000 files. Choose a smaller one inside it.'
    case 'missing': return 'Daykey can’t open that folder. Check that it’s still there.'
    default: return 'Daykey couldn’t link that folder. Try again.'
  }
}

export type TeamItem = { type: 'day'; day: string } | { type: 'new'; since: string } | { type: 'entry'; e: TeamEntry }

/** Entries with a heading for each day, and a line under what is new since `since`. Newest first. */
export function timeline(entries: TeamEntry[], since: string, dayOf: (iso: string) => string): TeamItem[] {
  const out: TeamItem[] = []
  const fresh = entries.filter((e) => e.at > since).length
  let day = ''
  entries.forEach((e, i) => {
    // Above the next day's heading when it falls between two days.
    if (i > 0 && i === fresh) out.push({ type: 'new', since })
    const d = dayOf(e.at)
    if (d !== day) out.push({ type: 'day', day: (day = d) })
    out.push({ type: 'entry', e })
  })
  return out
}
