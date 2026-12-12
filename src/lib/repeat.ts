import { addDays, addMonths, addWeeks, differenceInCalendarDays, format, getDay, parseISO } from 'date-fns'
import type { Repeat, Task } from '../types'
import { dayKey, todayKey } from './util'

export const REPEATS: Repeat[] = ['daily', 'weekdays', 'weekly', 'biweekly', 'monthly']

const isWeekend = (d: Date) => getDay(d) === 0 || getDay(d) === 6

function step(d: Date, r: Repeat): Date {
  if (r === 'daily') return addDays(d, 1)
  if (r === 'weekdays') {
    let n = addDays(d, 1)
    while (isWeekend(n)) n = addDays(n, 1)
    return n
  }
  if (r === 'weekly') return addWeeks(d, 1)
  if (r === 'biweekly') return addWeeks(d, 2)
  return addMonths(d, 1)
}

/** The next day a repeating task falls on: always after the one just finished, and never in the past. */
export function nextDate(date: string, r: Repeat, today = todayKey()): string {
  let d = step(parseISO(date), r)
  while (dayKey(d) <= today) d = step(d, r)
  return dayKey(d)
}

/** Where a repeat starts when the task has no date yet. */
export function firstDate(r: Repeat): string {
  let d = new Date()
  if (r === 'weekdays') while (isWeekend(d)) d = addDays(d, 1)
  return dayKey(d)
}

/** "Every Friday", "Monthly on the 27th": the rhythm, read off the task's own date. */
export function repeatLabel(r: Repeat, date: string | null): string {
  const d = date ? parseISO(date) : new Date()
  if (r === 'daily') return 'Every day'
  if (r === 'weekdays') return 'Every weekday'
  if (r === 'weekly') return `Every ${format(d, 'EEEE')}`
  if (r === 'biweekly') return `Every other ${format(d, 'EEEE')}`
  return `Monthly on the ${format(d, 'do')}`
}

export const repeatSentence = (r: Repeat, date: string | null) => {
  const l = repeatLabel(r, date)
  return `Repeats ${l[0].toLowerCase()}${l.slice(1)}`
}

/* ───── reminders ───── */

/** A task with a date but no time counts as due at this hour. */
export const DAY_ANCHOR = '09:00'

export function dueMoment(t: Pick<Task, 'date' | 'time'>): Date | null {
  return t.date ? new Date(`${t.date}T${t.time ?? DAY_ANCHOR}:00`) : null
}

export function remindAt(t: Pick<Task, 'date' | 'time' | 'remind'>): Date | null {
  const due = dueMoment(t)
  return due && t.remind != null ? new Date(due.getTime() - t.remind * 60000) : null
}

/** Without a time only "on the day" and "the day before" make sense. */
export const fitRemind = (n: number | undefined, hasTime: boolean) => (n == null || hasTime ? n : n >= 1440 ? 1440 : 0)

export function remindOptions(hasTime: boolean, current?: number): number[] {
  const base = hasTime ? [0, 5, 15, 30, 60, 1440] : [0, 1440]
  return current != null && !base.includes(current) ? [...base, current].sort((a, b) => a - b) : base
}

export function remindLabel(n: number, hasTime: boolean): string {
  if (!hasTime) return n >= 1440 ? `The day before, ${DAY_ANCHOR}` : `On the day, ${DAY_ANCHOR}`
  if (n === 0) return 'At the time'
  if (n < 60) return `${n} min before`
  if (n < 1440) {
    const h = +(n / 60).toFixed(1)
    return `${h} ${h === 1 ? 'hour' : 'hours'} before`
  }
  const d = Math.round(n / 1440)
  return `${d} ${d === 1 ? 'day' : 'days'} before`
}

const span = (mins: number) => (mins < 60 ? `${mins} min` : mins % 60 ? `${Math.floor(mins / 60)} h ${mins % 60} min` : `${mins / 60} h`)

/** The line a reminder shows: when the task is due, measured from now. */
export function dueText(t: Pick<Task, 'date' | 'time'>, now = new Date()): string {
  const due = dueMoment(t)
  if (!due) return ''
  const day = differenceInCalendarDays(due, now)
  const on = format(due, 'EEE d MMM')
  if (!t.time) return day === 0 ? 'Due today' : day === 1 ? 'Due tomorrow' : day > 1 ? `Due ${on}` : `Was due ${on}`
  const mins = Math.round((due.getTime() - now.getTime()) / 60000)
  if (Math.abs(mins) <= 1) return 'Due now'
  if (mins > 0) return day === 0 ? `Due at ${t.time}, in ${span(mins)}` : day === 1 ? `Due tomorrow at ${t.time}` : `Due ${on} at ${t.time}`
  return day === 0 ? `Was due at ${t.time}` : `Was due ${on} at ${t.time}`
}
