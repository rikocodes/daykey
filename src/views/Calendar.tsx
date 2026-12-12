import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import {
  addDays, addMonths, addWeeks, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameDay, isSameMonth,
  parseISO, set as setTime, startOfDay, startOfMonth, startOfWeek, differenceInMinutes, isToday,
} from 'date-fns'
import { ChevronLeft, ChevronRight, ExternalLink, MapPin, Plug, Trash2, X } from 'lucide-react'
import { useData, useStore } from '../store'
import { useWorkspace } from '../lib/workspace'
import { useShallow } from 'zustand/react/shallow'
import { EVENT_KIND } from '../lib/theme'
import { dayKey, fmtWeekRange, renderProgress, todayKey } from '../lib/util'
import { Button, IconButton, Segmented, ShowSelect, ViewHeader, hueOf, useNow } from '../components/ui'
import type { CalEvent, EventKind, ExtEvent, Show, Task } from '../types'
import { END_H, HOUR_PX, START_H, blockEnd, blockMinutes, dropStart, hhmm, minutesIn, toMin, yOf } from '../lib/calDrag'
import { useBlockResize } from '../components/useBlockResize'
import { layoutLanes, laneStyle, onDay, useConnHue, useExtEvents } from '../lib/ext'
import { providerById } from '../lib/connections'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'

type Mode = 'week' | 'month'

/** What is being dragged: enough to draw where it would land, which the drag event itself only reveals on drop. */
interface Dragged {
  type: 'event' | 'task' | 'ext'
  id: string
  title: string
  hue: string
  /** How far below the box's top it was grabbed, in minutes. */
  grab: number
  minutes: number
  /** Its start, when it begins before the grid does. */
  earliest?: number
  /** An all-day Google event only goes in the all-day row, a timed one only in the grid. */
  only?: 'allday' | 'timed'
}
let dragged: Dragged | null = null

// Boxes already in the grid are dragged with no ghost: the snapped preview is the thing that moves.
const NO_GHOST = new Image()
NO_GHOST.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

function startDrag(e: DragEvent, d: Omit<Dragged, 'grab'>) {
  const box = e.currentTarget.closest('.day-col') ? e.currentTarget.getBoundingClientRect() : null
  dragged = { ...d, grab: box ? minutesIn(e.clientY - box.top) : 0 }
  e.dataTransfer.setData('application/x-dailies', d.id)
  e.dataTransfer.effectAllowed = 'move'
  if (box) e.dataTransfer.setDragImage(NO_GHOST, 0, 0)
}

const timeOn = (day: Date, min: number) => setTime(day, { hours: Math.floor(min / 60), minutes: min % 60, seconds: 0, milliseconds: 0 })
const clock = (d: Date) => d.getHours() * 60 + d.getMinutes()

export function Calendar() {
  const [mode, setMode] = useState<Mode>('week')
  const [anchor, setAnchor] = useState(new Date())
  const [selected, setSelected] = useState<string | null>(null)
  const hasCalendar = useStore((s) => s.connections.some((c) => providerById(c.provider).group === 'calendar'))
  const setUi = useStore((s) => s.set)

  const step = (dir: number) => setAnchor((a) => (mode === 'week' ? addWeeks(a, dir) : addMonths(a, dir)))
  const weekStart = startOfWeek(anchor, { weekStartsOn: 1 })
  const title =
    mode === 'week'
      ? fmtWeekRange(weekStart, addDays(weekStart, 6))
      : format(anchor, 'MMMM yyyy')

  return (
    <div className="calendar-page">
      <ViewHeader title="Calendar" meta={title}>
        {!hasCalendar && <Button size="sm" variant="quiet" onClick={() => setUi({ settings: 'apps' })}><Plug size={14} /> Connect a calendar</Button>}
        <div className="cal-nav">
          <IconButton label="Previous" onClick={() => step(-1)}><ChevronLeft size={16} /></IconButton>
          <Button size="sm" onClick={() => setAnchor(new Date())}>Today</Button>
          <IconButton label="Next" onClick={() => step(1)}><ChevronRight size={16} /></IconButton>
        </div>
        <Segmented<Mode> value={mode} onChange={setMode} options={[{ value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }]} />
      </ViewHeader>
      {mode === 'week' ? (
        <div className="cal-week-wrap">
          <Unscheduled />
          <Week start={weekStart} selected={selected} onSelect={setSelected} />
          {selected && (selected.startsWith('ext:') ? <ExtEventDetail id={selected.slice(4)} onClose={() => setSelected(null)} /> : <EventEditor id={selected} onClose={() => setSelected(null)} onMoved={setSelected} />)}
        </div>
      ) : (
        <Month anchor={anchor} onPick={(d) => { setAnchor(d); setMode('week') }} />
      )}
    </div>
  )
}

const dragTask = (t: Task, hue: string): Omit<Dragged, 'grab'> => ({ type: 'task', id: t.id, title: t.title, hue, minutes: blockMinutes(t) })

function Unscheduled() {
  const tasks = useStore(useShallow((s) => s.tasks.filter((t) => !t.done && !t.date && (!s.showFilter || t.showId === s.showFilter))))
  const shows = useStore((s) => s.shows)
  return (
    <aside className="cal-tray" aria-label="Unscheduled tasks">
      <h2 className="section-title">Unscheduled</h2>
      <p className="tray-hint">Drag a task onto a day to plan it.</p>
      {tasks.length === 0 && <p className="quiet-line">Every task has a date.</p>}
      {tasks.map((t) => (
        <div key={t.id} className="tray-item" draggable onDragStart={(e) => startDrag(e, dragTask(t, hueOf(shows.find((x) => x.id === t.showId))))} style={{ ['--hue' as string]: hueOf(shows.find((x) => x.id === t.showId)) }}>
          {t.title}
        </div>
      ))}
    </aside>
  )
}

function Week({ start, selected, onSelect }: { start: Date; selected: string | null; onSelect: (id: string | null) => void }) {
  const s = useData()
  const rendersOn = useWorkspace().modules.renders
  const ext = useExtEvents(start, addDays(start, 6))
  const hueOfConn = useConnHue()
  const now = useNow(60000)
  const days = eachDayOfInterval({ start, end: addDays(start, 6) })
  const gridRef = useRef<HTMLDivElement>(null)
  // Where a drag would land: a column's all-day row (no minute), or a snapped time in it.
  const [slot, setSlot] = useState<{ col: number; min: number | null } | null>(null)
  const held = slot ? dragged : null
  useEffect(() => {
    const end = () => { dragged = null; setSlot(null) }
    window.addEventListener('dragend', end)
    return () => window.removeEventListener('dragend', end)
  }, [])
  const showOf = (id: string | null) => s.shows.find((x) => x.id === id) ?? null
  const vis = (showId: string | null) => !s.showFilter || showId === s.showFilter

  const landing = (e: DragEvent, p: Dragged) => dropStart(e.clientY - e.currentTarget.getBoundingClientRect().top, p.grab, p.earliest)

  const over = (e: DragEvent, col: number, allDay: boolean) => {
    if (!dragged || (dragged.only && (dragged.only === 'allday') !== allDay)) return
    e.preventDefault()
    const min = allDay ? null : landing(e, dragged)
    setSlot((s) => (s?.col === col && s.min === min ? s : { col, min }))
  }
  // The next cell is entered before this one is left, so leaving only clears what is still this cell's.
  const leave = (e: DragEvent, col: number, allDay: boolean) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
    setSlot((s) => (s?.col === col && (s.min === null) === allDay ? null : s))
  }

  const onDrop = (e: DragEvent, day: Date, allDay: boolean) => {
    const p = dragged
    dragged = null
    setSlot(null)
    if (!p) return
    e.preventDefault()
    const min = allDay ? null : landing(e, p)
    if (p.type === 'ext') {
      // Google events keep their kind: timed ones move in the grid, all-day ones in the all-day row.
      const ev = ext.find((x) => x.id === p.id)
      if (!ev?.editable || ev.allDay !== allDay) return
      const dur = parseISO(ev.end).getTime() - parseISO(ev.start).getTime()
      const st = min === null ? startOfDay(day) : timeOn(day, min)
      if (st.getTime() === parseISO(ev.start).getTime()) return
      s.saveExtEvent(ev.id, { title: ev.title, allDay: ev.allDay, start: st.toISOString(), end: new Date(st.getTime() + dur).toISOString() })
      return
    }
    if (p.type === 'event') {
      const ev = s.events.find((x) => x.id === p.id)
      if (!ev) return
      const dur = differenceInMinutes(parseISO(ev.end), parseISO(ev.start))
      const st = timeOn(day, min ?? clock(parseISO(ev.start)))
      s.updateEvent({ id: ev.id, start: st.toISOString(), end: new Date(st.getTime() + dur * 60000).toISOString() })
    } else {
      s.updateTask({ id: p.id, date: dayKey(day), time: min === null ? null : hhmm(min) })
    }
  }

  const nowTop = ((new Date(now).getHours() * 60 + new Date(now).getMinutes() - START_H * 60) / 60) * HOUR_PX

  return (
    <div className="week">
      <div className="week-head">
        <div className="gutter" />
        {days.map((d) => (
          <div key={d.toISOString()} className={`week-day ${isToday(d) ? 'today' : ''}`}>
            <span className="wd">{format(d, 'EEE')}</span>
            <span className="dn num">{format(d, 'd')}</span>
          </div>
        ))}
      </div>

      <div className="week-allday">
        <div className="gutter label">All day</div>
        {days.map((d, i) => {
          const k = dayKey(d)
          const tasks = s.tasks.filter((t) => t.date === k && !t.time && vis(t.showId))
          const dues = s.shots.filter((x) => x.due === k && x.status !== 'final' && x.status !== 'omit' && vis(x.showId))
          const extAll = s.showFilter ? [] : ext.filter((e) => e.allDay && onDay(e, d))
          return (
            <div key={k} className={`allday-cell ${slot?.col === i && slot.min === null ? 'drop' : ''}`} onDragEnter={(e) => over(e, i, true)} onDragOver={(e) => over(e, i, true)} onDragLeave={(e) => leave(e, i, true)} onDrop={(e) => onDrop(e, d, true)}>
              {dues.map((x) => (
                <div key={x.id} className="allday-item due" style={{ ['--hue' as string]: hueOf(showOf(x.showId)) }} title={`${x.code} ${x.task} due`}>
                  <span className="mono">{x.code}</span> due
                </div>
              ))}
              {extAll.map((e) => (
                <button key={e.id} className={`allday-item ext ${e.editable ? 'editable' : ''} ${selected === 'ext:' + e.id ? 'selected' : ''}`} style={{ ['--hue' as string]: hueOfConn(e.connId) }} onClick={() => onSelect('ext:' + e.id)} title={e.title} draggable={!!e.editable} onDragStart={(ev) => startDrag(ev, { type: 'ext', id: e.id, title: e.title, hue: hueOfConn(e.connId), minutes: 0, only: 'allday' })}>
                  {e.title}
                </button>
              ))}
              {tasks.map((t) => (
                <div key={t.id} className={`allday-item ${t.done ? 'done' : ''}`} draggable onDragStart={(e) => startDrag(e, dragTask(t, hueOf(showOf(t.showId))))} style={{ ['--hue' as string]: hueOf(showOf(t.showId)) }}>
                  {t.title}
                </div>
              ))}
            </div>
          )
        })}
      </div>

      <div className="week-body" ref={gridRef}>
        <div className="week-grid" style={{ height: (END_H - START_H) * HOUR_PX }}>
          <div className="gutter hours">
            {Array.from({ length: END_H - START_H }, (_, h) => (
              <span key={h} className="hour mono" style={{ top: h * HOUR_PX }}>{String(START_H + h).padStart(2, '0')}:00</span>
            ))}
          </div>
          {days.map((d, i) => {
            const k = dayKey(d)
            const evs = s.events.filter((e) => isSameDay(parseISO(e.start), d) && vis(e.showId))
            const xevs = s.showFilter ? [] : ext.filter((e) => !e.allDay && onDay(e, d))
            const span = (e: { start: string; end: string }) => {
              const a = parseISO(e.start)
              const b = parseISO(e.end)
              const st = a.getHours() * 60 + a.getMinutes()
              return { start: st, end: Math.max(st + 22, isSameDay(b, d) ? b.getHours() * 60 + b.getMinutes() : 1440) }
            }
            const lanes = layoutLanes([...evs, ...xevs].map((e) => ({ id: e.id, ...span(e) })))
            const tks = s.tasks.filter((t) => t.date === k && t.time && vis(t.showId))
            const renders = rendersOn ? s.renders.filter((r) => r.status === 'rendering' && r.syncedAt && vis(r.showId)) : []
            return (
              <div
                key={k}
                className={`day-col ${slot?.col === i && slot.min !== null ? 'drop' : ''} ${k === todayKey() ? 'is-today' : ''}`}
                onDragEnter={(e) => over(e, i, false)}
                onDragOver={(e) => over(e, i, false)}
                onDragLeave={(e) => leave(e, i, false)}
                onDrop={(e) => onDrop(e, d, false)}
                onDoubleClick={(e) => {
                  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
                  const m = dropStart(e.clientY - rect.top, 0)
                  const st = setTime(d, { hours: Math.floor(m / 60), minutes: m % 60, seconds: 0, milliseconds: 0 })
                  const id = s.addEvent({ title: 'New event', start: st.toISOString(), end: new Date(st.getTime() + 30 * 60000).toISOString(), kind: 'meeting', showId: s.showFilter })
                  onSelect(id)
                }}
              >
                {Array.from({ length: END_H - START_H }, (_, h) => <span key={h} className="hline" style={{ top: h * HOUR_PX }} />)}
                {renders.map((r) => <RenderBlock key={r.id} day={d} r={r} show={showOf(r.showId)} now={now} />)}
                {evs.map((e) => (
                  <EventBlock key={e.id} ev={e} moving={held?.id === e.id} show={showOf(e.showId)} selected={selected === e.id} onSelect={() => onSelect(e.id)} lane={lanes.get(e.id)} />
                ))}
                {xevs.map((e) => (
                  <ExtBlock key={e.id} ev={e} moving={held?.id === e.id} day={d} hue={hueOfConn(e.connId)} selected={selected === 'ext:' + e.id} onSelect={() => onSelect('ext:' + e.id)} lane={lanes.get(e.id)} />
                ))}
                {tks.map((t) => <TaskBlock key={t.id} t={t} moving={held?.id === t.id} hue={hueOf(showOf(t.showId))} />)}
                {held && slot?.col === i && slot.min !== null && <DropPreview d={held} start={slot.min} />}
                {k === todayKey() && nowTop > 0 && <span className="now-line" style={{ top: nowTop }} />}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/** Where the dragged box lands if you let go now. It steps from quarter hour to quarter hour. */
function DropPreview({ d, start }: { d: Dragged; start: number }) {
  const end = blockEnd(start, d.minutes)
  return (
    <div className="cal-drop" aria-hidden style={{ transform: `translateY(${yOf(start)}px)`, height: boxHeight(start, end), ['--hue' as string]: d.hue }}>
      <span className="mono">{hhmm(start)}–{hhmm(end)}</span> {d.title}
    </div>
  )
}

const boxHeight = (start: number, end: number) => Math.max(22, ((end - start) / 60) * HOUR_PX - 2)

function TaskBlock({ t, moving, hue }: { t: Task; moving: boolean; hue: string }) {
  const updateTask = useStore((s) => s.updateTask)
  const start = toMin(t.time!)
  const end = blockEnd(start, blockMinutes(t))
  const { live, handles } = useBlockResize({ start, end }, ['start', 'end'], (n) => updateTask({ id: t.id, time: hhmm(n.start), blockMin: n.end - n.start }))
  const at = live ?? { start, end }
  const height = boxHeight(at.start, at.end)
  if (start < START_H * 60) return null
  const range = `${hhmm(at.start)}–${hhmm(at.end)}`
  return (
    <div
      className={`cal-task ${t.done ? 'done' : ''} ${moving ? 'moving' : ''} ${live ? 'sizing' : ''}`}
      draggable
      onDragStart={(e) => startDrag(e, dragTask(t, hue))}
      onDoubleClick={(e) => e.stopPropagation()}
      style={{ top: yOf(at.start), height, ['--hue' as string]: hue }}
      title={`${t.title}, ${range}`}
    >
      <span className="mono">{live ? range : t.time}</span> {t.title}
      {handles}
    </div>
  )
}

function EventBlock({ ev, show, selected, onSelect, lane, moving }: { ev: CalEvent; show: Show | null; selected: boolean; onSelect: () => void; lane?: { lane: number; lanes: number }; moving: boolean }) {
  const updateEvent = useStore((s) => s.updateEvent)
  const st = parseISO(ev.start)
  const start = clock(st)
  const end = start + differenceInMinutes(parseISO(ev.end), st)
  const { live, handles } = useBlockResize({ start, end }, end > END_H * 60 ? ['start'] : ['start', 'end'], (n) =>
    updateEvent({ id: ev.id, start: n.start === start ? ev.start : timeOn(st, n.start).toISOString(), end: n.end === end ? ev.end : timeOn(st, n.end).toISOString() }))
  const at = live ?? { start, end }
  const height = boxHeight(at.start, at.end)
  if (start < START_H * 60) return null
  const hue = hueOf(show)
  return (
    <div
      className={`cal-event kind-${ev.kind} ${selected ? 'selected' : ''} ${height < 40 ? 'short' : ''} ${moving ? 'moving' : ''} ${live ? 'sizing' : ''}`}
      style={{ top: yOf(at.start), height, ['--hue' as string]: hue, ...laneStyle(lane) }}
      draggable
      onDragStart={(e) => startDrag(e, { type: 'event', id: ev.id, title: ev.title, hue, minutes: end - start })}
      tabIndex={0}
      aria-label={`${ev.title}, ${format(st, 'EEE HH:mm')} to ${format(parseISO(ev.end), 'HH:mm')}`}
      onKeyDown={(e) => e.key === 'Enter' && onSelect()}
      onClick={(e) => { e.stopPropagation(); onSelect() }}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <span className="ev-title">{ev.title}</span>
      <span className="ev-time mono">{hhmm(at.start)}–{hhmm(at.end)}</span>
      {handles}
    </div>
  )
}

/** An event from a connected calendar. Google events you own can be dragged and resized. */
function ExtBlock({ ev, day, hue, selected, onSelect, lane, moving }: { ev: ExtEvent; day: Date; hue: string; selected: boolean; onSelect: () => void; lane?: { lane: number; lanes: number }; moving: boolean }) {
  const save = useStore((s) => s.saveExtEvent)
  const st = parseISO(ev.start)
  const en = parseISO(ev.end)
  const startMin = isSameDay(st, day) ? clock(st) : 0
  const endMin = isSameDay(en, day) ? clock(en) : END_H * 60
  // Only an edge that is really on this day and in the grid can be dragged.
  const edges = !ev.editable ? [] : ([isSameDay(st, day) && startMin >= START_H * 60 && 'start', (isSameDay(en, day) || en.getTime() === startOfDay(addDays(day, 1)).getTime()) && 'end'].filter(Boolean) as ('start' | 'end')[])
  const { live, handles } = useBlockResize({ start: startMin, end: endMin }, edges, (n) =>
    save(ev.id, { title: ev.title, allDay: false, start: n.start === startMin ? ev.start : timeOn(day, n.start).toISOString(), end: n.end === endMin ? ev.end : timeOn(day, n.end).toISOString() }))
  if (endMin <= START_H * 60) return null
  const at = live ?? { start: startMin, end: endMin }
  const from = Math.max(at.start, START_H * 60)
  const height = boxHeight(from, at.end)
  return (
    <button
      className={`cal-event ext ${ev.editable ? 'editable' : ''} ${selected ? 'selected' : ''} ${height < 40 ? 'short' : ''} ${moving ? 'moving' : ''} ${live ? 'sizing' : ''}`}
      style={{ top: yOf(from), height, ['--hue' as string]: hue, ...laneStyle(lane) }}
      aria-label={`${ev.title}, ${format(st, 'EEE HH:mm')} to ${format(en, 'HH:mm')}, from ${ev.calName || 'a connected calendar'}`}
      draggable={!!ev.editable}
      onDragStart={(e) => {
        const hidden = from - startMin
        startDrag(e, { type: 'ext', id: ev.id, title: ev.title, hue, minutes: differenceInMinutes(en, st), earliest: startMin, only: 'timed' })
        // Part of it can be above the grid, so it is held further down than it looks.
        if (dragged) dragged.grab += hidden
      }}
      onClick={(e) => { e.stopPropagation(); onSelect() }}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <span className="ev-title">{ev.title}</span>
      <span className="ev-time mono">{live ? `${hhmm(live.start)}–${hhmm(live.end)}` : `${format(st, 'HH:mm')}–${format(en, 'HH:mm')}`}</span>
      {handles}
    </button>
  )
}

function ExtEventDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const ev = useExtEvents().find((e) => e.id === id)
  const c = useStore((s) => s.connections.find((x) => x.id === ev?.connId))
  const save = useStore((s) => s.saveExtEvent)
  const remove = useStore((s) => s.deleteExtEvent)
  const hue = useConnHue()
  const [title, setTitle] = useState(ev?.title ?? '')
  const [confirmDelete, setConfirmDelete] = useState(false)
  useEffect(() => {
    setTitle(ev?.title ?? '')
    setConfirmDelete(false)
  }, [ev?.id, ev?.title])
  if (!ev || !c) return null
  const p = providerById(c.provider)
  const st = parseISO(ev.start)
  const en = parseISO(ev.end)
  const when = ev.allDay
    ? differenceInMinutes(en, st) > 1440
      ? `${format(st, 'EEE d MMM')} – ${format(addDays(en, -1), 'EEE d MMM')}`
      : `${format(st, 'EEEE d MMMM')} · all day`
    : `${format(st, 'EEEE d MMMM')} · ${format(st, 'HH:mm')}–${format(en, 'HH:mm')}`
  const link = ev.link || (/^https?:\/\//.test(ev.location) ? ev.location : '')
  const where = <p className="ext-line"><span className="dot" style={{ width: 8, height: 8, background: hue(c.id) }} aria-hidden /> {ev.calName || c.name} · {p.name}</p>
  const place = (
    <>
      {ev.location && ev.location !== link && <p className="ext-line"><MapPin size={14} /> {ev.location}</p>}
      {link && <a className="text-link" href={link} target="_blank" rel="noreferrer">Join or open link <ExternalLink size={12} /></a>}
    </>
  )

  if (!ev.editable) {
    return (
      <aside className="event-editor" aria-label="Event from a connected calendar">
        <div className="side-head">
          <h2 className="section-title">Event</h2>
          <IconButton label="Close" onClick={onClose}><X size={15} /></IconButton>
        </div>
        <h3 className="ext-title">{ev.title}</h3>
        <p className="ext-when">{when}</p>
        {place}
        {where}
        <p className="field-help">
          {c.provider === 'gcal' ? 'You can view this event but not change it: someone else organizes it, or the calendar is view-only.' : `Read-only in Daykey. Change it in ${p.name} and it updates on the next sync.`}
        </p>
      </aside>
    )
  }

  const draft = { title: ev.title, start: ev.start, end: ev.end, allDay: ev.allDay }
  const commitTitle = () => {
    const t = title.trim()
    if (t && t !== ev.title) save(ev.id, { ...draft, title: t })
    else setTitle(ev.title)
  }
  const setDay = (ymd: string) => {
    if (!ymd) return
    const [y, mo, d] = ymd.split('-').map(Number)
    const ns = setTime(st, { year: y, month: mo - 1, date: d })
    save(ev.id, { ...draft, start: ns.toISOString(), end: new Date(ns.getTime() + (en.getTime() - st.getTime())).toISOString() })
  }
  const setT = (which: 'start' | 'end', hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number)
    if (which === 'start') {
      const next = setTime(st, { hours: h, minutes: m })
      save(ev.id, { ...draft, start: next.toISOString(), end: new Date(next.getTime() + (en.getTime() - st.getTime())).toISOString() })
    } else {
      const next = setTime(en, { hours: h, minutes: m })
      if (next > st) save(ev.id, { ...draft, end: next.toISOString() })
    }
  }

  return (
    <aside className="event-editor" aria-label="Edit Google Calendar event">
      <div className="side-head">
        <h2 className="section-title">Event</h2>
        <IconButton label="Close" onClick={onClose}><X size={15} /></IconButton>
      </div>
      <Input
        className="input input-title"
        aria-label="Event title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={commitTitle}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setTitle(ev.title) }}
      />
      <label className="field"><span>Day</span>
        <Input type="date" className="input" value={dayKey(st)} onChange={(e) => setDay(e.target.value)} />
      </label>
      {!ev.allDay && (
        <div className="field-row">
          <label className="field"><span>Starts</span><Input type="time" className="input" step={900} value={format(st, 'HH:mm')} onChange={(e) => e.target.value && setT('start', e.target.value)} /></label>
          <label className="field"><span>Ends</span><Input type="time" className="input" step={900} value={format(en, 'HH:mm')} onChange={(e) => e.target.value && setT('end', e.target.value)} /></label>
        </div>
      )}
      {place}
      {where}
      <p className="field-help">{ev.recurring ? 'This event repeats. Changes here apply to this occurrence only, and save to Google Calendar.' : 'Changes save to Google Calendar.'}</p>
      {confirmDelete ? (
        <div className="ext-confirm">
          <span>Delete “{ev.title}” from Google Calendar{ev.recurring ? ' (this occurrence)' : ''}?</span>
          <div>
            <Button variant="quiet" size="sm" onClick={() => setConfirmDelete(false)}>Keep</Button>
            <Button variant="danger" size="sm" onClick={() => { remove(ev.id); onClose() }}>Delete</Button>
          </div>
        </div>
      ) : (
        <Button variant="quiet" size="sm" onClick={() => setConfirmDelete(true)}><Trash2 size={13} /> Delete event</Button>
      )}
    </aside>
  )
}


/** A running render drawn as a hatched block from now until its estimated finish. */
function RenderBlock({ day, r, show, now }: { day: Date; r: import('../types').RenderJob; show: Show | null; now: number }) {
  const p = renderProgress(r, now)
  if (p.finished) return null
  const startMs = Math.max(now, setTime(day, { hours: START_H, minutes: 0 }).getTime())
  const endMs = Math.min(p.eta.getTime(), setTime(day, { hours: 23, minutes: 59 }).getTime())
  if (endMs <= startMs || !isSameDay(new Date(startMs), day)) return null
  const s = new Date(startMs)
  const top = ((s.getHours() * 60 + s.getMinutes() - START_H * 60) / 60) * HOUR_PX
  const height = Math.max(18, ((endMs - startMs) / 3600000) * HOUR_PX)
  return (
    <div className="cal-render" style={{ top, height, ['--hue' as string]: hueOf(show) }} title={`${r.name} rendering until ${format(p.eta, 'EEE HH:mm')}`}>
      <span className="mono">{r.name}</span>
    </div>
  )
}

function EventEditor({ id, onClose, onMoved }: { id: string; onClose: () => void; onMoved: (selected: string) => void }) {
  const ev = useStore((s) => s.events.find((e) => e.id === id))
  const updateEvent = useStore((s) => s.updateEvent)
  const removeEvent = useStore((s) => s.removeEvent)
  const createGoogleEvent = useStore((s) => s.createGoogleEvent)
  const connections = useStore((s) => s.connections)
  const extState = useStore((s) => s.ext)
  const [moving, setMoving] = useState(false)
  const targets = useMemo(
    () => connections.filter((c) => c.provider === 'gcal').map((c) => ({ c, cals: (extState[c.id]?.calendars ?? []).filter((x) => x.writable && x.selected) })).filter((g) => g.cals.length),
    [connections, extState],
  )
  if (!ev) return null
  const st = parseISO(ev.start)
  const en = parseISO(ev.end)
  const setT = (which: 'start' | 'end', hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number)
    const base = which === 'start' ? st : en
    const next = setTime(base, { hours: h, minutes: m })
    if (which === 'start') {
      const dur = en.getTime() - st.getTime()
      updateEvent({ id, start: next.toISOString(), end: new Date(next.getTime() + dur).toISOString() })
    } else if (next > st) updateEvent({ id, end: next.toISOString() })
  }
  return (
    <aside className="event-editor" aria-label="Edit event">
      <div className="side-head">
        <h2 className="section-title">Event</h2>
        <IconButton label="Close" onClick={onClose}><X size={15} /></IconButton>
      </div>
      <Input autoFocus className="input input-title" value={ev.title} onChange={(e) => updateEvent({ id, title: e.target.value })} onFocus={(e) => ev.title === 'New event' && e.target.select()} />
      <label className="field"><span>Type</span>
        <NativeSelect className="select" value={ev.kind} onChange={(e) => updateEvent({ id, kind: e.target.value as EventKind })}>
          {Object.entries(EVENT_KIND).map(([k, v]) => <NativeSelectOption key={k} value={k}>{v}</NativeSelectOption>)}
        </NativeSelect>
      </label>
      <label className="field"><span>Show</span><ShowSelect value={ev.showId} onChange={(v) => updateEvent({ id, showId: v })} /></label>
      {targets.length > 0 && (
        <label className="field"><span>Calendar</span>
          <NativeSelect
            className="select"
            value=""
            disabled={moving}
            onChange={async (e) => {
              const [connId, calId] = e.target.value.split('|')
              if (!calId) return
              setMoving(true)
              const newId = await createGoogleEvent(connId, calId, { title: ev.title, start: ev.start, end: ev.end, allDay: false })
              setMoving(false)
              if (newId) {
                removeEvent(id)
                onMoved('ext:' + newId)
              }
            }}
          >
            <NativeSelectOption value="">{moving ? 'Adding to Google…' : 'Daykey only'}</NativeSelectOption>
            {targets.map((g) => (
              <optgroup key={g.c.id} label={`Move to ${g.c.account || g.c.name}`}>
                {g.cals.map((x) => <NativeSelectOption key={x.id} value={`${g.c.id}|${x.id}`}>{x.name}</NativeSelectOption>)}
              </optgroup>
            ))}
          </NativeSelect>
        </label>
      )}
      <label className="field"><span>Day</span>
        <Input type="date" className="input" value={dayKey(st)} onChange={(e) => {
          if (!e.target.value) return
          const [y, mo, d] = e.target.value.split('-').map(Number)
          const ns = setTime(st, { year: y, month: mo - 1, date: d })
          updateEvent({ id, start: ns.toISOString(), end: new Date(ns.getTime() + (en.getTime() - st.getTime())).toISOString() })
        }} />
      </label>
      <div className="field-row">
        <label className="field"><span>Starts</span><Input type="time" className="input" step={900} value={format(st, 'HH:mm')} onChange={(e) => e.target.value && setT('start', e.target.value)} /></label>
        <label className="field"><span>Ends</span><Input type="time" className="input" step={900} value={format(en, 'HH:mm')} onChange={(e) => e.target.value && setT('end', e.target.value)} /></label>
      </div>
      <Button variant="quiet" size="sm" onClick={() => { removeEvent(id); onClose() }}><Trash2 size={13} /> Delete event</Button>
    </aside>
  )
}

function Month({ anchor, onPick }: { anchor: Date; onPick: (d: Date) => void }) {
  const s = useData()
  const hueOfConn = useConnHue()
  const days = useMemo(
    () => eachDayOfInterval({ start: startOfWeek(startOfMonth(anchor), { weekStartsOn: 1 }), end: endOfWeek(endOfMonth(anchor), { weekStartsOn: 1 }) }),
    [anchor],
  )
  const ext = useExtEvents(days[0], days.at(-1))
  const vis = (showId: string | null) => !s.showFilter || showId === s.showFilter
  return (
    <div className="month">
      {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="month-wd">{d}</div>)}
      {days.map((d) => {
        const k = dayKey(d)
        const items: { id: string; label: string; showId: string | null; kind: string; hue?: string }[] = [
          ...(s.showFilter ? [] : ext.filter((e) => onDay(e, d)).map((e) => ({ id: e.id, label: e.allDay ? e.title : `${format(parseISO(e.start), 'HH:mm')} ${e.title}`, showId: null, kind: 'ext', hue: hueOfConn(e.connId) }))),
          ...s.events.filter((e) => isSameDay(parseISO(e.start), d) && vis(e.showId)).map((e) => ({ id: e.id, label: `${format(parseISO(e.start), 'HH:mm')} ${e.title}`, showId: e.showId, kind: 'ev' })),
          ...s.shots.filter((x) => x.due === k && x.status !== 'final' && x.status !== 'omit' && vis(x.showId)).map((x) => ({ id: x.id, label: `${x.code} due`, showId: x.showId, kind: 'due' })),
          ...s.tasks.filter((t) => t.date === k && !t.done && vis(t.showId)).map((t) => ({ id: t.id, label: t.title, showId: t.showId, kind: 'task' })),
        ]
        return (
          <button key={k} className={`month-cell ${isSameMonth(d, anchor) ? '' : 'out'} ${isToday(d) ? 'today' : ''}`} onClick={() => onPick(d)}>
            <span className="month-dn num">{format(d, 'd')}</span>
            {items.slice(0, 3).map((i) => (
              <span key={i.id} className={`month-item ${i.kind}`} style={{ ['--hue' as string]: i.hue ?? hueOf(s.shows.find((x) => x.id === i.showId)) }}>{i.label}</span>
            ))}
            {items.length > 3 && <span className="month-more">{items.length - 3} more</span>}
          </button>
        )
      })}
    </div>
  )
}
