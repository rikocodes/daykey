import { format } from 'date-fns'
import type { Shot, ShotStatus, Show } from '../types'

export type Field = 'skip' | 'code' | 'sequence' | 'task' | 'frameStart' | 'frameEnd' | 'range' | 'frames' | 'fps' | 'status' | 'due' | 'estimate' | 'estimateDays' | 'project' | 'notes'

export const FIELD_LABEL: Record<Field, string> = {
  skip: 'Don’t import', code: 'Code', sequence: 'Sequence or group', task: 'Task', frameStart: 'First frame', frameEnd: 'Last frame',
  range: 'Frame range', frames: 'Frame count', fps: 'Frame rate', status: 'Status', due: 'Due date', estimate: 'Estimate in hours', estimateDays: 'Estimate in days',
  project: 'Project', notes: 'Notes',
}

/** CSV, semicolon CSV, or the tab-separated text a spreadsheet puts on the clipboard. */
export function parseTable(text: string): string[][] {
  const src = text.replace(/^﻿/, '')
  const first = src.split(/\r?\n/, 1)[0]
  const count = (d: string) => first.split(d).length - 1
  const delim = ['\t', ';', ','].reduce((best, d) => (count(d) > count(best) ? d : best), ',')
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++ }
      else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"' && cell === '') quoted = true
    else if (c === delim) { row.push(cell.trim()); cell = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(cell.trim())
      rows.push(row)
      row = []
      cell = ''
    } else cell += c
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row) }
  return rows.filter((r) => r.some(Boolean))
}

const RULES: [Field, RegExp][] = [
  ['estimateDays', /(bid|est|estimate|estimated|budget).*day|^(man )?days$/],
  ['estimate', /^(bid|est|estimate|estimated|budget|hours)$|(bid|est|estimate|estimated).*(h$|hr|hour)/],
  ['frameStart', /^(first|start|in|cut in|head in)( frame)?$|^frame (in|start)$/],
  ['frameEnd', /^(last|end|out|cut out|tail out)( frame)?$|^frame (out|end)$/],
  ['range', /range/],
  ['frames', /^(frames|frame count|duration|length|no of frames|nb frames)$/],
  ['fps', /^(fps|frame rate)$/],
  ['code', /^(shot|asset|code|shot code|shot name|asset name|name|shot id|entity)$/],
  ['sequence', /^(seq|sequence|scene|group|episode|category)$/],
  ['task', /^(task|task type|department|dept|discipline|step|pipeline step)$/],
  ['status', /^(status|state|shot status|task status)$/],
  ['due', /^(due|due date|deadline|delivery|delivery date|end date)$/],
  ['project', /^(show|project|production|job)$/],
  ['notes', /^(note|notes|description|comment|comments|brief)$/],
]

export function guessMapping(header: string[]): Field[] {
  const used = new Set<Field>()
  return header.map((h) => {
    const key = h.toLowerCase().replace(/[_.#()-]+/g, ' ').replace(/\s+/g, ' ').trim()
    const hit = RULES.find(([f, re]) => !used.has(f) && re.test(key))
    if (!hit) return 'skip'
    used.add(hit[0])
    return hit[0]
  })
}

/** Tracker wording, including ShotGrid's short codes. Order matters: "not approved yet" style words come first. */
const STATUS_WORDS: [ShotStatus, RegExp][] = [
  ['notStarted', /not start|waiting to start|^wtg$|^ready|^rdy$|to ?do|^new$/],
  ['omit', /omit|^omt$|^cut$|cancel/],
  ['hold', /hold|^hld$|block|paused/],
  ['cbb', /cbb|could be better|polish|retake|kickback|revis|needs fix/],
  ['review', /review|^rev$|pending|dailies|submitted|waiting/],
  ['final', /final|^fin$|approv|^apr$|done|complete|delivered/],
  ['wip', /wip|progress|^ip$|started|working|active/],
]

export function parseStatus(v: string): ShotStatus | undefined {
  const s = v.toLowerCase().replace(/[_-]+/g, ' ').trim()
  return s ? STATUS_WORDS.find(([, re]) => re.test(s))?.[0] : undefined
}

/** A column of 3/4 dates is read month-first only if some value can't be day-first. */
const monthFirst = (values: string[]) =>
  values.some((v) => {
    const m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-]\d{2,4}$/)
    return !!m && +m[2] > 12
  })

export function parseDate(v: string, mdy = false): string | null {
  const s = v.trim()
  if (!s) return null
  const make = (y: number, m: number, d: number) => {
    const date = new Date(y, m - 1, d)
    return date.getMonth() === m - 1 && date.getDate() === d ? format(date, 'yyyy-MM-dd') : null
  }
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (m) return make(+m[1], +m[2], +m[3])
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/)
  if (m) return make(+m[3] < 100 ? 2000 + +m[3] : +m[3], mdy ? +m[1] : +m[2], mdy ? +m[2] : +m[1])
  if (/[a-z]{3}/i.test(s)) {
    const t = new Date(/\d{4}/.test(s) ? s : `${s} ${new Date().getFullYear()}`)
    if (!isNaN(t.getTime())) return format(t, 'yyyy-MM-dd')
  }
  return null
}

const num = (v: string) => {
  const n = parseFloat(v.replace(',', '.'))
  return isFinite(n) ? n : undefined
}

export interface ImportRow {
  code: string
  project: string
  fields: Partial<Shot>
  /** An estimate given in days waits for the project's day length. */
  estimateDays?: number
}

export function readRows(table: string[][], mapping: Field[]): ImportRow[] {
  const body = table.slice(1)
  const col = (f: Field) => mapping.indexOf(f)
  const dueCol = col('due')
  const mdy = dueCol >= 0 && monthFirst(body.map((r) => r[dueCol] ?? ''))
  const out: ImportRow[] = []
  for (const r of body) {
    const get = (f: Field) => (col(f) >= 0 ? (r[col(f)] ?? '').trim() : '')
    const code = get('code').toUpperCase().replace(/\s+/g, '_')
    if (!code) continue
    const fields: Partial<Shot> = {}
    if (get('sequence')) fields.sequence = get('sequence')
    if (get('task')) fields.task = get('task')
    if (get('notes')) fields.notes = get('notes')
    const range = get('range').match(/(\d+)\s*(?:-|–|to|\.\.)\s*(\d+)/)
    const start = num(get('frameStart')) ?? (range ? +range[1] : undefined)
    let end = num(get('frameEnd')) ?? (range ? +range[2] : undefined)
    const count = num(get('frames'))
    if (end === undefined && count !== undefined && count > 0) end = (start ?? 1001) + count - 1
    if (start !== undefined) fields.frameStart = Math.round(start)
    if (end !== undefined) {
      fields.frameEnd = Math.round(end)
      if (start === undefined) fields.frameStart = 1001
    }
    const fps = num(get('fps'))
    if (fps) fields.fps = fps
    const status = parseStatus(get('status'))
    if (status) fields.status = status
    const due = parseDate(get('due'), mdy)
    if (due) fields.due = due
    // "2d" and "6h" say their own unit, whatever the column is called.
    let hours: number | undefined
    let days: number | undefined
    for (const f of ['estimate', 'estimateDays'] as const) {
      const v = get(f).toLowerCase()
      const n = num(v)
      if (n === undefined || n < 0) continue
      if (/\d\s*d/.test(v) || (f === 'estimateDays' && !/\d\s*h/.test(v))) days = n
      else hours = n
    }
    if (hours !== undefined) fields.estimate = hours
    out.push({ code, project: get('project'), fields, estimateDays: hours === undefined ? days : undefined })
  }
  return out
}

export interface ImportPlan {
  add: (Partial<Shot> & { code: string; showId: string })[]
  update: (Partial<Shot> & { id: string })[]
  /** Project names in the file that don't exist; their rows go to the chosen project. */
  unknown: string[]
}

/** Match on code within a project: known shots are updated, the rest added. */
export function planImport(rows: ImportRow[], shots: Shot[], shows: Show[], fallbackShowId: string): ImportPlan {
  const plan: ImportPlan = { add: [], update: [], unknown: [] }
  const seen = new Map<string, number>()
  for (const r of rows) {
    const named = r.project ? shows.find((s) => s.name.toLowerCase() === r.project.toLowerCase()) : undefined
    if (r.project && !named && !plan.unknown.includes(r.project)) plan.unknown.push(r.project)
    const show = named ?? shows.find((s) => s.id === fallbackShowId)
    if (!show) continue
    const fields = { ...r.fields }
    if (r.estimateDays !== undefined) fields.estimate = r.estimateDays * show.hoursPerDay
    const existing = shots.find((s) => s.showId === show.id && s.code.toUpperCase() === r.code)
    if (existing) {
      // Notes written in Daykey are never overwritten by the spreadsheet.
      if (existing.notes) delete fields.notes
      plan.update.push({ ...fields, id: existing.id })
      continue
    }
    const key = `${show.id}:${r.code}`
    const at = seen.get(key)
    if (at !== undefined) plan.add[at] = { ...plan.add[at], ...fields }
    else {
      seen.set(key, plan.add.length)
      plan.add.push({ ...fields, code: r.code, showId: show.id })
    }
  }
  return plan
}
