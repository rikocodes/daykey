// Work assigned to you in connected task apps and trackers. Type imports only,
// so the tests can load this file in plain Node.
import type { Task } from '../types'
import type { RemoteTask } from './connections'

const priorityOf = (n: number) => Math.max(0, Math.min(3, n)) as Task['priority']

/** Task apps and production trackers, as opposed to calendars and cloud storage. */
export const isWorkProvider = (group: string) => group === 'tasks' || group === 'pipeline'

/** Merge a connected app's open tasks into the list without undoing local edits. */
export function mergeRemoteTasks(
  tasks: Task[],
  connId: string,
  remote: RemoteTask[],
  opts: { showId?: string | null; makeId: () => string; now?: string; syncStartedAt?: string },
): { tasks: Task[]; added: number; reopened: Task[] } {
  const reopened: Task[] = []
  const byId = new Map(remote.map((r) => [r.extId, r]))
  const known = new Set<string>()
  const now = opts.now ?? new Date().toISOString()
  let changed = false
  const next = tasks.map((t) => {
    if (t.source?.connId !== connId) return t
    known.add(t.source.extId)
    const r = byId.get(t.source.extId)
    if (!r) {
      // Finished, removed or reassigned in the other app.
      if (t.done) return t
      changed = true
      return { ...t, done: true, completedAt: now }
    }
    let n = t
    if (r.title && r.title !== t.title) n = { ...n, title: r.title }
    if (r.due !== t.source.due) n = { ...n, date: r.due, time: r.time, source: { ...n.source!, due: r.due } }
    // The key is whatever the app sends now. Kitsu and ftrack used to send their
    // status as the key, so an old one is dropped once they stop.
    const key = r.key
    if ((r.url && r.url !== t.source.url) || key !== t.source.key || r.status !== t.source.status) {
      n = { ...n, source: { ...n.source!, url: r.url ?? t.source.url, key, status: r.status } }
    }
    // Handed in from Daykey, and the tracker now says something else: a retake, back to work.
    // A sync that began before the hand-in still carries the old status, so it doesn't count.
    const h = t.source.handedIn
    const syncAfterHandIn = !opts.syncStartedAt || !t.source.handedInAt || t.source.handedInAt <= opts.syncStartedAt
    if (t.done && h && r.status && r.status.toLowerCase() !== h.toLowerCase() && syncAfterHandIn) {
      n = { ...n, done: false, completedAt: null, source: { ...n.source!, handedIn: undefined, handedInAt: undefined } }
      reopened.push(n)
    }
    if (n !== t) changed = true
    return n
  })
  const fresh = remote.filter((r) => !known.has(r.extId))
  for (const r of fresh) {
    next.push({
      id: opts.makeId(), title: r.title, done: false, date: r.due, time: r.time, minutes: 0, priority: priorityOf(r.priority),
      showId: opts.showId ?? null, shotId: null, subtasks: [], notes: '', createdAt: now, completedAt: null,
      source: { connId, extId: r.extId, key: r.key, url: r.url, due: r.due, status: r.status },
    })
  }
  return { tasks: changed || fresh.length ? next : tasks, added: fresh.length, reopened }
}

/** Overdue first, then by date, then undated; ties go to higher priority, then title. */
export function sortAssigned(a: Task, b: Task, today: string): number {
  const rank = (t: Task) => (!t.date ? 2 : t.date < today ? 0 : 1)
  return rank(a) - rank(b) || (a.date ?? '').localeCompare(b.date ?? '') || b.priority - a.priority || a.title.localeCompare(b.title)
}

/** Give a connection's tasks its new show, leaving tasks you moved to another show by hand. */
export function relinkShow(tasks: Task[], connId: string, prev: string | null, next: string | null): Task[] {
  if (!next) return tasks
  return tasks.map((t) =>
    t.source?.connId === connId && (t.showId === null || t.showId === prev) && t.showId !== next
      ? { ...t, showId: next, shotId: null }
      : t,
  )
}

/** The show a connection's new tasks go to: none when the linked show is archived or gone. */
export function linkedShow(c: { showId?: string | null }, shows: { id: string; archived?: boolean }[]): string | null {
  if (!c.showId) return null
  return shows.some((s) => s.id === c.showId && !s.archived) ? c.showId : null
}
