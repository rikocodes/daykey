// The getting started guide: what to do next, and what counts as doing it.
// Type imports only, so the tests can load this file in plain Node.
import type { Guide, GuideStep, RenderJob, RunningTimer, Shot, Task, View } from '../types'
import type { Industry, Modules } from './roles'

/** The part of the store the guide watches. */
export interface GuideState {
  tasks: Task[]
  shots: Shot[]
  renders: RenderJob[]
  timer: RunningTimer | null
  paletteOpen: boolean
}

/** The steps a role has, in order. A tracker stands in for renders: one pipeline step is enough. */
export function guideSteps(m: Modules): GuideStep[] {
  const steps: GuideStep[] = ['task', 'time']
  if (m.tracker !== 'none') steps.push('track')
  else if (m.renders) steps.push('render')
  if (m.time) steps.push('timer')
  steps.push('find')
  return steps
}

export function guideNow(g: Guide, m: Modules): { step: GuideStep | null; at: number; total: number } {
  const steps = guideSteps(m)
  const left = steps.filter((s) => !g.done.includes(s) && !g.skipped.includes(s))
  return { step: left[0] ?? null, at: Math.min(steps.length, steps.length - left.length + 1), total: steps.length }
}

/** The steps one change completed. Work that arrived on its own (synced, repeated, reported) doesn't count. */
export function achieved(prev: GuideState, next: GuideState): GuideStep[] {
  const out: GuideStep[] = []
  if (next.tasks !== prev.tasks) {
    const before = new Map(prev.tasks.map((t) => [t.id, t]))
    const spawned = new Set(next.tasks.map((t) => t.spawn?.id))
    if (next.tasks.some((t) => !before.has(t.id) && !t.source && !spawned.has(t.id))) out.push('task')
    const placed = next.tasks.some((t) => {
      const was = before.get(t.id)
      return was && !t.source && t.date && t.time && (t.date !== was.date || t.time !== was.time)
    })
    if (placed) out.push('time')
  }
  const added = <T extends { id: string }>(a: T[], b: T[]) => {
    if (a === b) return []
    const ids = new Set(a.map((x) => x.id))
    return b.filter((x) => !ids.has(x.id))
  }
  if (added(prev.shots, next.shots).length) out.push('track')
  if (added(prev.renders, next.renders).some((r) => !r.link)) out.push('render')
  if (next.timer !== prev.timer) out.push('timer')
  if (next.paletteOpen && !prev.paletteOpen) out.push('find')
  return out
}

/** The control to ring: the next one to press. */
export type GuideRing = 'new' | 'project' | 'timer' | 'search' | 'calendar' | 'tasks' | 'shots' | 'renders'

export interface GuideCard {
  title: string
  body: string
  action?: { label: string; run: 'new' | 'project' | 'apps' | 'search' | View; keys?: string }
  ring: GuideRing | null
}

export interface GuideContext {
  industry: Industry
  modules: Modules
  project: string
  trackerLabel: string
  item: string
  view: View
  hasProject: boolean
  timerOn: boolean
  hasCalendar: boolean
  /** The calendar shows its Unscheduled list. Narrow windows hide it. */
  tray: boolean
  /** The task to put on the calendar: the newest open one, or null. */
  task: { date: string | null; time: string | null } | null
}

const EXAMPLE: Record<Industry, string> = {
  games: 'Fix flipbook timing today !2',
  film: 'Fix hair matte today !2',
  other: 'Fix title timing today !2',
}

export const guideExample = (industry: Industry) => EXAMPLE[industry]

/** What the card says. A null step is the ending. */
export function guideCard(step: GuideStep | null, c: GuideContext): GuideCard {
  const project = c.project.toLowerCase()
  const items = `${c.item[0].toUpperCase()}${c.item.slice(1)}s`
  const addProject = (why: string) => ({ body: `${why}, so add one first.`, action: { label: `Add a ${project}`, run: 'project' as const }, ring: 'project' as const })
  const open = (view: 'calendar' | 'tasks' | 'shots' | 'renders', label: string) =>
    c.view === view ? { ring: null } : { action: { label: `Open ${label}`, run: view }, ring: view }

  switch (step) {
    case 'task':
      return {
        title: 'Add a task in one line',
        // The priority stays on the day's line, so the example reads as one thing to type.
        body: `Type “${guideExample(c.industry).replace(' !', '\u00a0!')}”. Daykey reads the day and the priority.`,
        action: { label: 'New', run: 'new', keys: 'Ctrl N' },
        ring: 'new',
      }
    case 'time': {
      const title = 'Give your task a time'
      if (!c.task) return { title: 'Give a task a time', body: 'Nothing is open right now, so add a task first.', action: { label: 'New', run: 'new', keys: 'Ctrl N' }, ring: 'new' }
      if (!c.task.date && !c.tray) return { title, body: 'Open it in Tasks and set a date and time. Then it’s on your calendar.', ...open('tasks', 'Tasks') }
      if (!c.task.date) return { title, body: 'Drag it from Unscheduled onto an hour. Or open it in Tasks and set a date and time.', ...open('calendar', 'Calendar') }
      if (!c.task.time) return { title, body: 'Drag it from the all-day row onto an hour. Or open the task and set its time.', ...open('calendar', 'Calendar') }
      return { title: 'Move it on the calendar', body: 'Drag your task to another hour. Or open the task and change its time.', ...open('calendar', 'Calendar') }
    }
    case 'track': {
      const title = `Track your first ${c.item}`
      if (!c.hasProject) return { title, ...addProject(`${items} belong to a ${project}`) }
      const keeps = c.modules.tracker === 'shots' ? 'frame range, status, versions and due date' : 'status, versions and due date'
      return { title, body: `Press Add ${c.item}. Each one keeps its ${keeps}.`, ...open('shots', c.trackerLabel) }
    }
    case 'render':
      return { title: 'Plan a render', body: 'Enter its frames and time per frame to see when it finishes, then queue it.', ...open('renders', 'Render queue') }
    case 'timer': {
      const title = 'Time your work'
      if (!c.hasProject) return { title, ...addProject(`Hours go to a ${project}`) }
      if (c.timerOn) return { title, body: 'The timer is running. Stop it below, or press Ctrl T, and the time is logged.', ring: null }
      return { title, body: `Press Start timer below, or Ctrl T. ${c.modules.billing ? 'The hours you log are ready to invoice.' : `The hours go to the ${project} you pick.`}`, ring: 'timer' }
    }
    case 'find':
      return { title: 'Find anything', body: 'Search your work, jump to a view or run a command, all from the keyboard.', action: { label: 'Search', run: 'search', keys: 'Ctrl K' }, ring: 'search' }
    case null: {
      const running = c.timerOn ? ' Your timer is still running. Ctrl T stops it.' : ''
      return c.hasCalendar
        ? { title: 'You know the basics', body: `To see this again, search for “guide”.${running}`, ring: null }
        : { title: 'You know the basics', body: `Next, connect a calendar to see meetings beside your tasks.${running}`, action: { label: 'Connect a calendar', run: 'apps' }, ring: null }
    }
  }
}
