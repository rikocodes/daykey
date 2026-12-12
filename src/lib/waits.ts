// Time spent waiting on Unreal. Type imports only, so the tests can load this file in plain Node.
import type { Wait } from '../types'

const KEEP_MS = 30 * 86400000

/** Total wait time inside [from, to), clipping waits that cross either edge. */
export function waitMsInRange(waits: Wait[], from: number, to: number): { ms: number; count: number } {
  let ms = 0
  let count = 0
  for (const w of waits) {
    const part = Math.min(to, Date.parse(w.end)) - Math.max(from, Date.parse(w.start))
    if (part > 0) {
      ms += part
      count++
    }
  }
  return { ms, count }
}

/** Add a finished wait and forget those that ended more than 30 days ago. */
export function addWait(waits: Wait[], w: Wait, now: number): Wait[] {
  const kept = waits.filter((x) => x.id !== w.id && now - Date.parse(x.end) <= KEEP_MS)
  return [...kept, w]
}
