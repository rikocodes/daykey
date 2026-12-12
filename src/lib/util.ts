import { format, parseISO, differenceInMinutes } from 'date-fns'
import type { RenderJob, Show, TimeEntry, RunningTimer } from '../types'

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
export const dayKey = (d: Date) => format(d, 'yyyy-MM-dd')
export const todayKey = () => dayKey(new Date())
export const pad = (n: number, w = 2) => String(Math.floor(n)).padStart(w, '0')

/** 3725 -> "1h 02m"; 95 -> "1m 35s" */
export function fmtDuration(sec: number): string {
  if (!isFinite(sec) || sec < 0) return '—'
  if (sec < 60) return `${Math.round(sec)}s`
  if (sec < 3600) return `${Math.floor(sec / 60)}m ${pad(sec % 60)}s`
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  if (h >= 48) return `${Math.floor(h / 24)}d ${h % 24}h`
  return `${h}h ${pad(m)}m`
}

/** Logged or estimated time, which is kept in whole minutes: 0 -> "0h"; 45 -> "45m"; 125 -> "2h 05m" */
export function fmtMinutes(min: number): string {
  if (!isFinite(min) || min < 0) return '—'
  if (min < 1) return '0h'
  if (min < 60) return `${Math.round(min)}m`
  return fmtDuration(min * 60)
}

/** A week on one line: "23 – 29 Nov 2026", "30 Nov – 6 Dec 2026", "28 Dec 2026 – 3 Jan 2027" */
export function fmtWeekRange(start: Date, end: Date): string {
  const sameYear = start.getFullYear() === end.getFullYear()
  const sameMonth = sameYear && start.getMonth() === end.getMonth()
  return `${format(start, sameMonth ? 'd' : sameYear ? 'd MMM' : 'd MMM yyyy')} – ${format(end, 'd MMM yyyy')}`
}

/** clock style 02:47:10 */
export function fmtClock(sec: number): string {
  return `${pad(sec / 3600)}:${pad((sec % 3600) / 60)}:${pad(sec % 60)}`
}

/** Seconds per frame from "2m14s", "134", "41s", "1.5m" */
export function parseSecPerFrame(input: string): number | null {
  const s = input.trim().toLowerCase()
  if (!s) return null
  if (/^\d+(\.\d+)?$/.test(s)) return parseFloat(s)
  let total = 0
  let matched = false
  for (const m of s.matchAll(/(\d+(?:\.\d+)?)\s*(h|m|s)/g)) {
    matched = true
    const v = parseFloat(m[1])
    total += m[2] === 'h' ? v * 3600 : m[2] === 'm' ? v * 60 : v
  }
  return matched ? total : null
}

export function fmtSecPerFrame(s: number) {
  if (s < 60) return `${+s.toFixed(1)}s/fr`
  return `${Math.floor(s / 60)}m${pad(s % 60)}s/fr`
}

/** Estimated progress of a render right now, from its last confirmed frame count. */
export function renderProgress(r: RenderJob, now = Date.now()) {
  let done = r.framesDone
  if (r.status === 'rendering' && r.syncedAt) {
    const elapsed = (now - parseISO(r.syncedAt).getTime()) / 1000
    let ahead = (elapsed / r.secPerFrame) * Math.max(1, r.machines)
    // A linked render reports its own frames, so never run more than one frame (per machine) ahead of it.
    if (r.link) ahead = Math.min(ahead, Math.max(1, r.machines) * 0.99)
    done = Math.min(r.frames, r.framesDone + ahead)
  }
  if (r.status === 'done') done = r.frames
  const remainingSec = ((r.frames - done) * r.secPerFrame) / Math.max(1, r.machines)
  const eta = new Date(now + remainingSec * 1000)
  return { done, remainingSec, eta, pct: r.frames ? done / r.frames : 0, finished: done >= r.frames }
}

export function totalRenderSec(frames: number, secPerFrame: number, machines: number) {
  return (frames * secPerFrame) / Math.max(1, machines)
}

export function entryMinutes(e: Pick<TimeEntry, 'start' | 'end'>) {
  return Math.max(0, differenceInMinutes(parseISO(e.end), parseISO(e.start)))
}

export function timerSeconds(t: RunningTimer | null, now = Date.now()) {
  if (!t) return 0
  return Math.max(0, Math.floor((now - parseISO(t.start).getTime()) / 1000))
}

export function earnings(minutes: number, show: Show) {
  return (minutes / 60 / show.hoursPerDay) * show.dayRate
}

export function money(v: number, currency: string) {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 0 }).format(v)
  } catch {
    return `${Math.round(v)} ${currency}`
  }
}

export const frameCount = (a: number, b: number) => Math.max(0, b - a + 1)

/** frames -> SMPTE-ish timecode duration HH:MM:SS:FF */
export function framesToTC(frames: number, fps: number) {
  const f = Math.max(0, Math.round(frames))
  const totalSec = Math.floor(f / fps)
  return `${pad(totalSec / 3600)}:${pad((totalSec % 3600) / 60)}:${pad(totalSec % 60)}:${pad(f % fps)}`
}

export const vLabel = (n: number) => `v${pad(n, 3)}`

export function clamp(v: number, a: number, b: number) {
  return Math.min(b, Math.max(a, v))
}
