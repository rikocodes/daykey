import ICAL from 'ical.js'
import type { ExtEvent } from '../types'

const MAX_OCCURRENCES = 5000

/**
 * Turns an iCalendar feed into flat events between `from` and `to`, expanding
 * repeating events, moved occurrences and the feed's own time zones.
 */
export function parseIcs(text: string, connId: string, from: Date, to: Date): ExtEvent[] {
  const root = new ICAL.Component(ICAL.parse(text))
  for (const tz of root.getAllSubcomponents('vtimezone')) {
    try {
      ICAL.TimezoneService.register(new ICAL.Timezone(tz))
    } catch {
      /* a broken zone falls back to floating time */
    }
  }

  const masters = new Map<string, ICAL.Event>()
  const exceptions: ICAL.Event[] = []
  for (const v of root.getAllSubcomponents('vevent')) {
    const ev = new ICAL.Event(v)
    if (ev.isRecurrenceException()) exceptions.push(ev)
    else masters.set(ev.uid, ev)
  }
  for (const ex of exceptions) {
    const m = masters.get(ex.uid)
    if (m) m.relateException(ex)
    else masters.set(`${ex.uid}#${ex.recurrenceId}`, ex)
  }

  const out: ExtEvent[] = []
  const push = (item: ICAL.Event, start: ICAL.Time, end: ICAL.Time | null, key: string) => {
    if (String(item.component.getFirstPropertyValue('status') ?? '').toUpperCase() === 'CANCELLED') return
    const s = start.toJSDate()
    let e = end ? end.toJSDate() : new Date(s.getTime() + (start.isDate ? 86400000 : 3600000))
    if (e <= s) e = new Date(s.getTime() + (start.isDate ? 86400000 : 1800000))
    if (e < from || s > to) return
    out.push({
      id: `${connId}:${key}`,
      connId,
      title: item.summary || 'Busy',
      start: s.toISOString(),
      end: e.toISOString(),
      allDay: start.isDate,
      location: item.location || '',
    })
  }

  for (const [uid, ev] of masters) {
    if (!ev.startDate) continue
    if (!ev.isRecurring()) {
      push(ev, ev.startDate, ev.endDate, uid)
      continue
    }
    const it = ev.iterator()
    for (let n = 0, next = it.next(); next && n < MAX_OCCURRENCES; n++, next = it.next()) {
      if (next.toJSDate() > to) break
      const d = ev.getOccurrenceDetails(next)
      if (d.endDate && d.endDate.toJSDate() < from) continue
      push(d.item, d.startDate, d.endDate, `${uid}@${next.toString()}`)
    }
  }
  return out.sort((a, b) => a.start.localeCompare(b.start))
}
