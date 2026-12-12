import { addDays, format, nextDay, type Day } from 'date-fns'
import type { Repeat, Show } from '../types'
import { firstDate, fitRemind } from './repeat'
import { parseSecPerFrame } from './util'

export type Parsed =
  | { kind: 'task'; title: string; date: string | null; time: string | null; priority: 0 | 1 | 2 | 3; showId: string | null; minutes: number; repeat?: Repeat; remind?: number }
  | { kind: 'event'; title: string; date: string; time: string; minutes: number; showId: string | null }
  | { kind: 'render'; name: string; frames: number; secPerFrame: number; machines: number; showId: string | null }
  | { kind: 'shot'; code: string; frameStart: number; frameEnd: number; showId: string | null; task: string }

const DAYS: Record<string, Day> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 }

/** Pull a date phrase out of text. Returns [date, rest]. */
function takeDate(text: string): [string | null, string] {
  const now = new Date()
  const rules: [RegExp, (m: RegExpMatchArray) => Date][] = [
    [/\b(today|tonight)\b/i, () => now],
    [/\btomorrow\b|\btmrw\b/i, () => addDays(now, 1)],
    [/\bin (\d+) days?\b/i, (m) => addDays(now, +m[1])],
    [/\b(?:next )?(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/i, (m) => nextDay(now, DAYS[m[1].toLowerCase()])],
    [/\b(\d{1,2})[/.](\d{1,2})\b/, (m) => new Date(now.getFullYear(), +m[2] - 1, +m[1])],
  ]
  for (const [re, fn] of rules) {
    const m = text.match(re)
    if (m) return [format(fn(m), 'yyyy-MM-dd'), text.replace(m[0], ' ')]
  }
  return [null, text]
}

function takeTime(text: string): [string | null, string] {
  const m = text.match(/\b(?:at )?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i) || text.match(/\b(?:at )?(\d{1,2}):(\d{2})\b/)
  if (!m) return [null, text]
  let h = +m[1]
  const min = m[2] ? +m[2] : 0
  const ap = m[3]?.toLowerCase()
  if (ap === 'pm' && h < 12) h += 12
  if (ap === 'am' && h === 12) h = 0
  if (h > 23 || min > 59) return [null, text]
  return [`${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`, text.replace(m[0], ' ')]
}

function takeShow(text: string, shows: Show[]): [string | null, string] {
  const m = text.match(/#([\w-]+)/)
  if (!m) return [null, text]
  const q = m[1].toLowerCase()
  const show = shows.find((s) => s.name.toLowerCase().replace(/\s+/g, '').startsWith(q))
  return [show?.id ?? null, text.replace(m[0], ' ')]
}

function takeDuration(text: string): [number, string] {
  // "for 1h 30m", "for 1h30"
  const both = text.match(/\bfor (\d+)\s*(?:h|hrs?|hours?)(?:\s*([0-5]?\d)\s*(?:m|mins?|minutes?)\b|([0-5]\d)(?![\w:]))/i)
  if (both) return [+both[1] * 60 + +(both[2] ?? both[3]), text.replace(both[0], ' ')]
  const m = text.match(/\bfor (\d+(?:\.\d+)?)\s*(h|hr|hrs|hours?|m|min|mins|minutes?)\b/i)
  if (!m) return [0, text]
  const v = parseFloat(m[1])
  return [Math.round(/^h/i.test(m[2]) ? v * 60 : v), text.replace(m[0], ' ')]
}

const WEEKDAY = '(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*\\b'

/**
 * "every day", "every weekday", "every week", "every 2 weeks", "every month", "every fri", "every other fri".
 * Only the "every …" forms count, so a title like "weekly report" stays a title.
 */
function takeRepeat(text: string): [Repeat | undefined, string] {
  const rules: [RegExp, Repeat][] = [
    [/\bevery\s+weekday\b/i, 'weekdays'],
    [/\bevery\s+(?:(?:2|two)\s+weeks|other\s+week)\b/i, 'biweekly'],
    [/\bevery\s+day\b/i, 'daily'],
    [/\bevery\s+week\b/i, 'weekly'],
    [/\bevery\s+month\b/i, 'monthly'],
    // A named day stays in the text for the date rule to read.
    [new RegExp(`\\bevery\\s+other\\s+(?=${WEEKDAY})`, 'i'), 'biweekly'],
    [new RegExp(`\\bevery\\s+(?=${WEEKDAY})`, 'i'), 'weekly'],
  ]
  for (const [re, r] of rules) {
    const m = text.match(re)
    if (m) return [r, text.replace(m[0], ' ')]
  }
  return [undefined, text]
}

/** "remind 15m", "remind 1h before", or a bare "remind" at the end of the line (at the time). */
function takeRemind(text: string): [number | undefined, string] {
  const m = text.match(/\bremind(?:\s+me)?\s+(\d+)\s*(m|min|mins|minutes?|h|hr|hrs|hours?|d|days?)\b(?:\s+before\b)?/i)
  if (m) {
    const unit = m[2][0].toLowerCase()
    return [+m[1] * (unit === 'h' ? 60 : unit === 'd' ? 1440 : 1), text.replace(m[0], ' ')]
  }
  const bare = text.match(/\bremind(?:\s+me)?\s*$/i)
  return bare ? [0, text.replace(bare[0], ' ')] : [undefined, text]
}

const clean = (s: string) => s.replace(/\s+/g, ' ').trim()

/**
 * Natural-language quick add.
 *  "render NL_0040 v008 120fr 2m14s x2 #north"   -> render job
 *  "shot TW_0130 1001-1180 fx #tide"              -> shot
 *  "dailies tomorrow 10:00 for 30m #north"        -> event (has a time + meeting word)
 *  "fix hair matte fri !2 #north"                 -> task
 *  "back up scenes every fri 18:00 remind 15m"    -> repeating task with a reminder
 */
export function parseQuickAdd(input: string, shows: Show[]): Parsed | null {
  let text = input.trim()
  if (!text) return null
  let showId: string | null
  ;[showId, text] = takeShow(text, shows)

  if (/^render\b/i.test(text)) {
    const frames = text.match(/\b(\d+)\s*(?:fr|frames?|f)\b/i)
    const range = text.match(/\b(\d+)\s*[-–]\s*(\d+)\b/)
    const spf = text.match(/\b(\d+(?:\.\d+)?(?:h|m|s)(?:\d+(?:\.\d+)?(?:m|s))?)(?:\/fr| per frame)?\b/i)
    const mach = text.match(/\bx(\d+)\b|\b(\d+)\s*(?:nodes?|machines?|blades?)\b/i)
    let rest = text.replace(/^render\b/i, '')
    for (const m of [frames, range, spf, mach]) if (m) rest = rest.replace(m[0], ' ')
    const count = frames ? +frames[1] : range ? Math.abs(+range[2] - +range[1]) + 1 : 100
    return {
      kind: 'render',
      name: clean(rest) || 'Untitled render',
      // "0fr", "0s" and "x0" would make a render that can never run or finish.
      frames: Math.max(1, count),
      secPerFrame: (spf && parseSecPerFrame(spf[1])) || 60,
      machines: Math.max(1, mach ? +(mach[1] || mach[2]) : 1),
      showId,
    }
  }

  if (/^(shot|asset)\b/i.test(text)) {
    const range = text.match(/\b(\d+)\s*[-–]\s*(\d+)\b/)
    let rest = text.replace(/^(shot|asset)\b/i, '')
    if (range) rest = rest.replace(range[0], ' ')
    const words = clean(rest).split(' ')
    return {
      kind: 'shot',
      code: (words[0] || 'NEW_SHOT').toUpperCase(),
      task: words.slice(1).join(' ') || 'Lighting',
      frameStart: range ? +range[1] : 1001,
      frameEnd: range ? +range[2] : 1100,
      showId,
    }
  }

  let date: string | null, time: string | null, minutes: number, repeat: Repeat | undefined, remind: number | undefined
  ;[remind, text] = takeRemind(text)
  ;[repeat, text] = takeRepeat(text)
  ;[minutes, text] = takeDuration(text)
  ;[date, text] = takeDate(text)
  ;[time, text] = takeTime(text)
  const pm = text.match(/(?:^|\s)!([0-3])\b/)
  if (pm) text = text.replace(pm[0], ' ')
  const title = clean(text)

  // Only tasks repeat or remind, so either word keeps the line a task.
  if (!repeat && remind == null && time && /\b(dailies|review|meeting|call|sync|delivery|screening|standup)\b/i.test(title)) {
    return { kind: 'event', title, date: date ?? format(new Date(), 'yyyy-MM-dd'), time, minutes: minutes || 30, showId }
  }
  // Both need a day to hang on.
  if (repeat && !date) date = firstDate(repeat)
  if (remind != null && !date) date = format(new Date(), 'yyyy-MM-dd')
  return { kind: 'task', title: title || 'Untitled', date, time, priority: (pm ? +pm[1] : 0) as 0 | 1 | 2 | 3, showId, minutes, repeat, remind: fitRemind(remind, !!time) }
}
