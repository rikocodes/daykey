// Estimates you type yourself, kept in whole minutes.

/** Longer than this is a typo: four years of working hours. */
const MAX = 9999 * 60

/**
 * "12h", "1h 30m", "1h30", "1:30", "45m", "2.5h", "3d" -> minutes. A bare number is hours, and a day is a working day.
 * Empty is 0, no estimate. Null when it can't be read.
 */
export function parseEstimate(input: string, hoursPerDay = 8): number | null {
  const s = input.trim().toLowerCase().replace(',', '.')
  if (!s) return 0
  const N = '(\\d+(?:\\.\\d+)?)'
  let min: number
  let m: RegExpMatchArray | null
  if ((m = s.match(/^(\d+):([0-5]\d)$/))) min = +m[1] * 60 + +m[2]
  else if ((m = s.match(new RegExp(`^${N}$`)))) min = +m[1] * 60
  else if ((m = s.match(new RegExp(`^(?:${N}\\s*d(?:ays?)?)?\\s*(?:${N}\\s*(?:h|hrs?|hours?))?\\s*(?:${N}\\s*(?:m|mins?|minutes?))?$`))) && (m[1] || m[2] || m[3]))
    min = +(m[1] ?? 0) * hoursPerDay * 60 + +(m[2] ?? 0) * 60 + +(m[3] ?? 0)
  // "1h30": the minutes after an hour don't need their m.
  else if ((m = s.match(/^(\d+)\s*h\s*([0-5]?\d)$/))) min = +m[1] * 60 + +m[2]
  else return null
  min = Math.round(min)
  return min > MAX ? null : min
}

/** 0 -> ""; 45 -> "45m"; 720 -> "12h"; 65 -> "1h 05m". Never days, so it always reads back as the same length. */
export function fmtEstimate(min: number): string {
  if (!min) return ''
  const h = Math.floor(min / 60)
  const m = min % 60
  if (!h) return `${m}m`
  return m ? `${h}h ${String(m).padStart(2, '0')}m` : `${h}h`
}
