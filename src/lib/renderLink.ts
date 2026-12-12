import type { RenderJob, Shot, Show } from '../types'

/** What a renderer sends to the render link. Already type-checked by the main process. */
export interface RenderEvent {
  event: 'start' | 'frame' | 'paused' | 'done' | 'failed' | 'cancelled'
  job: string
  id?: string
  frames?: number
  /** Frames finished so far, not the frame number. */
  done?: number
  secPerFrame?: number
  machines?: number
  note?: string
  /** Only update the row already linked to this id; never match a planned job by name. */
  linkedOnly?: boolean
}

const OPEN = new Set(['queued', 'rendering', 'paused'])

/** Apply one report to the queue. Returns the new queue and the job it touched. */
export function applyRenderEvent(renders: RenderJob[], shots: Shot[], shows: Show[], ev: RenderEvent, now = new Date()): { renders: RenderJob[]; job: RenderJob | null; before: RenderJob | null } {
  const key = ev.id || ev.job
  const iso = now.toISOString()
  // A report belongs to the job already linked to this key, else to a planned job of the same name.
  const before =
    renders.find((r) => r.link?.key === key && OPEN.has(r.status)) ??
    (ev.linkedOnly ? undefined : renders.find((r) => !r.link && r.name.toLowerCase() === ev.job.toLowerCase() && OPEN.has(r.status))) ??
    null
  const ending = ev.event === 'done' || ev.event === 'failed' || ev.event === 'cancelled'
  if (!before && (ending || ev.event === 'paused' || ev.linkedOnly)) return { renders, job: null, before }
  const lower = ev.job.toLowerCase()
  const shot = [...shots].sort((a, b) => b.code.length - a.code.length).find((s) => s.code.length >= 3 && lower.includes(s.code.toLowerCase()))
  const base: RenderJob = before ?? {
    id: crypto.randomUUID(), name: ev.job, showId: shot?.showId ?? shows.find((s) => s.name.length >= 3 && lower.includes(s.name.toLowerCase()))?.id ?? null, shotId: shot?.id ?? null,
    frames: Math.max(1, ev.frames ?? ev.done ?? 1), framesDone: 0, secPerFrame: ev.secPerFrame || 60, machines: ev.machines || 1,
    status: 'rendering', syncedAt: iso, createdAt: iso, note: '',
  }
  const frames = Math.max(1, ev.frames ?? base.frames)
  const done = Math.min(frames, Math.max(0, ev.done ?? (ev.event === 'start' ? 0 : base.framesDone)))
  const job: RenderJob = {
    ...base,
    frames,
    framesDone: ev.event === 'done' ? frames : done,
    secPerFrame: ev.secPerFrame || base.secPerFrame,
    machines: ev.machines || base.machines,
    status: ev.event === 'start' || ev.event === 'frame' ? 'rendering' : ev.event,
    syncedAt: iso,
    note: ev.note ?? base.note,
    link: { key, seen: iso },
  }
  return { renders: before ? renders.map((r) => (r.id === before.id ? job : r)) : [job, ...renders], job, before }
}

/** How long a linked render can go quiet before it's worth saying so. */
export const quietLimitMs = (r: RenderJob) => Math.max(5 * 60000, (r.secPerFrame / Math.max(1, r.machines)) * 4000)
