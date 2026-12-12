// Where a box on the week calendar lands when it is dragged or resized. Minutes count from midnight.

export const HOUR_PX = 48
export const START_H = 7
export const END_H = 24
export const SNAP = 15

const FIRST = START_H * 60
const LAST = END_H * 60
const snap = (m: number) => Math.round(m / SNAP) * SNAP
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

export const yOf = (min: number) => ((min - FIRST) / 60) * HOUR_PX
export const minutesIn = (px: number) => (px / HOUR_PX) * 60

/** A new start for a box held `grab` minutes below its top. An event already starting before the grid may stay there. */
export function dropStart(y: number, grab: number, earliest = FIRST): number {
  return clamp(snap(FIRST + minutesIn(y) - grab), Math.min(FIRST, earliest), LAST - SNAP)
}

/** A box with one edge dragged `dy` pixels. That edge snaps; the other stays exactly where it was. */
export function resizeBlock(edge: 'start' | 'end', start: number, end: number, dy: number): { start: number; end: number } {
  const by = minutesIn(dy)
  if (edge === 'end') return { start, end: clamp(snap(end + by), Math.ceil((start + SNAP) / SNAP) * SNAP, LAST) }
  return { start: clamp(snap(start + by), Math.min(FIRST, start), Math.floor((end - SNAP) / SNAP) * SNAP), end }
}

/** How long a task's box is: what you dragged it to, else its estimate. A long estimate takes a day's work, not the whole grid. */
export const blockMinutes = (t: { minutes: number; blockMin?: number }) => t.blockMin ?? Math.min(t.minutes || 30, 480)

export const blockEnd = (start: number, minutes: number) => Math.min(LAST, start + minutes)

export const toMin = (time: string) => {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}

/** Minutes from midnight as HH:MM. The end of the day reads 00:00, as a clock would. */
export const hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`

/** The length a typed end time gives, or null when it isn't after the start. */
export function endToBlock(start: string, end: string): number | null {
  if (!start || !end) return null
  const len = (toMin(end) || LAST) - toMin(start)
  return len > 0 ? len : null
}

/** Events that could fall on the days from `from` to `to` (both at midnight). A day to spare on each side, for dates without a time zone. */
export const nearDays = <T extends { start: string; end: string }>(events: T[], from: number, to: number): T[] =>
  events.filter((e) => {
    const at = Date.parse(e.start)
    return at < to + 2 * 86400000 && (at >= from - 86400000 || Date.parse(e.end) > from - 86400000)
  })
