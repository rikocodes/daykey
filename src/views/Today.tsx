import { useState } from 'react'
import { format, isSameDay, parseISO, addDays, startOfDay } from 'date-fns'
import { Boxes, CalendarPlus, ChevronRight, Clapperboard, Cpu, FolderPlus, ListPlus, Upload } from 'lucide-react'
import { onDay, useConnHue, useExtEvents } from '../lib/ext'
import { useData, useStore } from '../store'
import { EASE_OUT, EVENT_KIND } from '../lib/theme'
import { entryMinutes, fmtDuration, fmtMinutes, renderProgress, timerSeconds, todayKey, vLabel } from '../lib/util'
import { Kbd, Progress, ShowChip, ShowDot, StatusPill, ViewHeader, hueOf, rowNav, useNow, useShow, Button } from '../components/ui'
import { motion } from 'motion/react'
import { InlineAdd } from '../components/InlineAdd'
import { TaskList, useSettled } from '../components/TaskList'
import { useWorkspace } from '../lib/workspace'
import type { Shot } from '../types'

export function Today({ onAddShow }: { onAddShow: () => void }) {
  const s = useData()
  const ws = useWorkspace()
  const { modules, vocab } = ws
  const now = useNow(30000)
  const t = todayKey()
  const filter = (showId: string | null) => !s.showFilter || showId === s.showFilter

  const dueShots = s.shots
    .filter((x) => filter(x.showId) && x.due && x.due <= t && x.status !== 'final' && x.status !== 'omit' && x.status !== 'hold')
    .sort((a, b) => (a.due! < b.due! ? -1 : 1))
  const dayTasks = s.tasks.filter((x) => filter(x.showId) && x.date && x.date <= t)
  const { isOpen } = useSettled(dayTasks)
  const open = dayTasks
    .filter(isOpen)
    .sort((a, b) => (a.date! < b.date! ? -1 : a.date! > b.date! ? 1 : (b.priority - a.priority) || (a.time ?? '99').localeCompare(b.time ?? '99')))
  const done = dayTasks.filter((x) => !isOpen(x) && x.completedAt?.startsWith(t))
  const [showDone, setShowDone] = useState(false)

  const review = s.shots.filter((x) => filter(x.showId) && x.status === 'review').length
  const rendering = s.renders.filter((r) => filter(r.showId) && r.status === 'rendering')
  const fresh = s.tasks.length === 0 && s.shots.length === 0 && s.events.length === 0 && s.connections.length === 0
  const loggedMin =
    s.time.filter((e) => filter(e.showId) && e.start.startsWith(t)).reduce((a, e) => a + entryMinutes(e), 0) +
    (s.timer && filter(s.timer.showId) ? timerSeconds(s.timer, now) / 60 : 0)

  return (
    <div className="today">
      <section className="today-main">
        <ViewHeader title="Today" meta={format(new Date(), 'EEEE d MMMM')} />
        {!fresh && (
          <p className="dayline">
            <button onClick={() => s.go('tasks')}><b className="num">{open.filter((x) => !x.done).length}</b> {open.length === 1 ? 'task' : 'tasks'} today</button>
            {modules.tracker !== 'none' && (
              <>
                <span aria-hidden>·</span>
                <button onClick={() => s.go('shots')}><b className="num">{dueShots.length}</b> {vocab.newItem}{dueShots.length === 1 ? '' : 's'} due</button>
                <span aria-hidden>·</span>
                <button onClick={() => s.go('shots')}><b className="num">{review}</b> in review</button>
              </>
            )}
            {modules.renders && (
              <>
                <span aria-hidden>·</span>
                <button onClick={() => s.go('renders')}><b className="num">{rendering.length}</b> rendering</button>
              </>
            )}
            {modules.time && (
              <>
                <span aria-hidden>·</span>
                <button onClick={() => s.go('time')}><b className="num">{fmtMinutes(loggedMin)}</b> logged</button>
              </>
            )}
          </p>
        )}

        <TodayAdd />

        {fresh ? (
          s.guide ? <GuidedStart /> : <FirstRun onAddShow={onAddShow} />
        ) : (
          <>
            {modules.tracker !== 'none' && (
              <>
                <h2 className="section-title">{modules.tracker === 'shots' ? 'Shots due' : 'Assets due'}</h2>
                {dueShots.length ? (
                  <div className="shot-rows" data-rows>
                    {dueShots.map((sh) => <DueShot key={sh.id} shot={sh} />)}
                  </div>
                ) : (
                  <p className="quiet-line">Nothing due today.</p>
                )}
              </>
            )}

            <h2 className="section-title">Tasks</h2>
            {open.length ? <TaskList tasks={open} /> : <p className="quiet-line">Nothing left for today. Add something above, or schedule a task from Tasks.</p>}
          </>
        )}

        {done.length > 0 && (
          <>
            <button className="done-toggle" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone}>
              <ChevronRight size={14} className={showDone ? 'rot' : ''} />
              Done today <span className="num">{done.length}</span>
            </button>
            {showDone && <TaskList tasks={done} />}
          </>
        )}
      </section>

      <aside className="today-side">
        <Agenda />
        <UnrealWait />
        {modules.renders && <div className="side-block">
          <div className="side-head">
            <h2 className="section-title">Rendering</h2>
            <button className="link" onClick={() => s.go('renders')}>Queue</button>
          </div>
          {rendering.length === 0 && <p className="quiet-line">Nothing rendering. Press Ctrl N and type something like “render SH040 120fr 2m” to queue one.</p>}
          {rendering.map((r) => {
            const p = renderProgress(r, now)
            return (
              <div key={r.id} className="mini-render">
                <div className="mini-render-top">
                  <span className="mono truncate">{r.name}</span>
                  <span className="mono dim">{p.finished ? 'Check frames' : format(p.eta, isSameDay(p.eta, new Date()) ? 'HH:mm' : 'EEE HH:mm')}</span>
                </div>
                <Progress pct={p.pct} color={hueOf(s.shows.find((x) => x.id === r.showId))} />
                <div className="mini-render-meta mono">
                  <span>{Math.floor(p.done)}/{r.frames} fr</span>
                  <span>{p.finished ? 'estimate reached' : `${fmtDuration(p.remainingSec)} left`}</span>
                </div>
              </div>
            )
          })}
        </div>}
      </aside>
    </div>
  )
}

function DueShot({ shot }: { shot: Shot }) {
  const addVersion = useStore((s) => s.addVersion)
  const set = useStore((s) => s.set)
  const go = useStore((s) => s.go)
  const notify = useStore((s) => s.notify)
  const latest = shot.versions.at(-1)?.n ?? 0
  const overdue = shot.due! < todayKey()
  return (
    <div
      className="shot-row"
      data-row
      tabIndex={0}
      onClick={() => { set({ selectedShotId: shot.id }); go('shots') }}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget || rowNav(e)) return
        if (e.key === 'Enter') { set({ selectedShotId: shot.id }); go('shots') }
      }}
    >
      <span className="mono shot-code">{shot.code}</span>
      <span className="shot-task">{shot.task}</span>
      <ShowChip showId={shot.showId} />
      <span className="mono dim">{shot.kind === 'shot' ? `${shot.frameStart}–${shot.frameEnd}` : 'Asset'}</span>
      <span className="mono">{latest ? vLabel(latest) : '—'}</span>
      <StatusPill status={shot.status} />
      {overdue && <span className="overdue small">Overdue</span>}
      <Button size="sm" className="publish"
       
        onClick={(e) => {
          e.stopPropagation()
          addVersion(shot.id, '')
          notify(`Published ${shot.code} ${vLabel(latest + 1)}`)
        }}
        title="Log a new version"
      >
        <Upload size={13} /> {vLabel(latest + 1)}
      </Button>
    </div>
  )
}

function TodayAdd() {
  const shows = useStore((s) => s.shows)
  const { role } = useWorkspace()
  const tag = shows.find((x) => !x.archived)?.name.split(' ').pop()?.toLowerCase()
  const example = (role.industry === 'games' ? 'Fix flipbook timing 16:00' : 'Send comp to review 16:00') + (tag ? ` #${tag}` : '')
  return <InlineAdd placeholder={`Add to today: “${example}”`} date={todayKey()} />
}

function Agenda() {
  const events = useStore((s) => s.events)
  const tasks = useStore((s) => s.tasks)
  const renders = useStore((s) => s.renders)
  const rendersOn = useWorkspace().modules.renders
  const showFilter = useStore((s) => s.showFilter)
  const hueOfConn = useConnHue()
  const conns = useStore((s) => s.connections)
  const now = useNow(60000)
  const today = new Date(now)
  const ext = useExtEvents(startOfDay(today), addDays(startOfDay(today), 1))
  const extToday = showFilter ? [] : ext.filter((e) => onDay(e, today))
  const items: { id: string; time: string; end: string; title: string; kind: string; showId: string | null; hue?: string; live?: boolean }[] = [
    ...extToday.map((e) => ({
      id: e.id, time: e.allDay ? 'All day' : format(parseISO(e.start), 'HH:mm'), end: e.allDay ? '' : format(parseISO(e.end), 'HH:mm'),
      title: e.title, kind: e.location && !/^https?:/.test(e.location) ? e.location : conns.find((c) => c.id === e.connId)?.name ?? 'Calendar', showId: null, hue: hueOfConn(e.connId),
    })),
    ...events.filter((e) => isSameDay(parseISO(e.start), today)).map((e) => ({ id: e.id, time: format(parseISO(e.start), 'HH:mm'), end: format(parseISO(e.end), 'HH:mm'), title: e.title, kind: EVENT_KIND[e.kind], showId: e.showId })),
    ...tasks.filter((t) => t.date === todayKey() && t.time && !t.done).map((t) => ({ id: t.id, time: t.time!, end: '', title: t.title, kind: 'Task', showId: t.showId })),
    // Running renders sit in the day from when they started (or midnight) until their ETA.
    ...renders.filter((r) => rendersOn && r.status === 'rendering' && r.syncedAt).flatMap((r) => {
      const p = renderProgress(r, now)
      if (p.finished) return []
      const started = parseISO(r.createdAt)
      const from = isSameDay(started, today) ? started : startOfDay(today)
      const until = isSameDay(p.eta, today) ? format(p.eta, 'HH:mm') : `${format(p.eta, 'EEE')} ${format(p.eta, 'HH:mm')}`
      return [{ id: r.id, time: format(from, 'HH:mm'), end: '', title: r.name, kind: `Render · done ${until}`, showId: r.showId, live: true }]
    }),
  ]
    .filter((i) => !showFilter || i.showId === showFilter)
    .sort((a, b) => (a.time === 'All day' ? -1 : b.time === 'All day' ? 1 : a.time.localeCompare(b.time)))
  const nowStr = format(today, 'HH:mm')
  const tomorrow = [
    ...events.filter((e) => isSameDay(parseISO(e.start), addDays(today, 1))),
    ...(showFilter ? [] : ext.filter((e) => !e.allDay && isSameDay(parseISO(e.start), addDays(today, 1)))),
  ].sort((a, b) => a.start.localeCompare(b.start))

  return (
    <div className="side-block">
      <h2 className="section-title">Schedule</h2>
      {items.length === 0 && <p className="quiet-line">No meetings or timed tasks today.</p>}
      <ol className="agenda">
        {items.map((i) => (
          <AgendaItem key={i.id} time={i.time} end={i.end} title={i.title} kind={i.kind} showId={i.showId} hue={i.hue} past={!i.live && i.time !== 'All day' && (i.end || i.time) < nowStr} />
        ))}
      </ol>
      {tomorrow.length > 0 && (
        <p className="quiet-line tomorrow">
          Tomorrow: {tomorrow.map((e) => `${e.title} ${format(parseISO(e.start), 'HH:mm')}`).join(', ')}
        </p>
      )}
    </div>
  )
}

function AgendaItem({ time, end, title, kind, showId, past, hue }: { time: string; end: string; title: string; kind: string; showId: string | null; past: boolean; hue?: string }) {
  const show = useShow(showId)
  return (
    <li className={`agenda-item ${past ? 'past' : ''}`}>
      <span className="mono agenda-time">{time}</span>
      {hue ? <span className="dot" style={{ width: 8, height: 8, background: hue }} aria-hidden /> : <ShowDot show={show} />}
      <span className="agenda-title">{title}</span>
      <span className="agenda-kind">{end ? `${kind} · until ${end}` : kind}</span>
    </li>
  )
}

/** First-use state while the guide runs: the sidebar leads, so there is no second list of things to do. */
function GuidedStart() {
  return (
    <section className="first-run">
      <h2 className="first-run-title">Your day is empty</h2>
      <p className="first-run-lede">The guide in the sidebar walks you through your first few things. Everything you add shows up here, on the days it’s due.</p>
    </section>
  )
}

/** First-use state: three starter actions picked for the role. */
function FirstRun({ onAddShow }: { onAddShow: () => void }) {
  const s = useData()
  const { modules, vocab } = useWorkspace()
  const hasProject = s.shows.some((x) => !x.archived)
  const steps = [
    !hasProject && { id: 'project', icon: FolderPlus, title: `Add a ${vocab.project.toLowerCase()}`, body: `${vocab.projects} color-code everything you log, so you can filter your day to one client or game.`, run: onAddShow },
    { id: 'task', icon: ListPlus, title: 'Add your first task', body: 'Type it in one line: “Block out the hero explosion fri !2”.', key: 'Ctrl N', run: () => s.set({ quickAddOpen: true }) },
    modules.tracker !== 'none'
      ? { id: 'tracker', icon: modules.tracker === 'shots' ? Clapperboard : Boxes, title: `Track your first ${vocab.newItem}`, body: modules.tracker === 'shots' ? 'Frame range, status and every version you publish.' : 'Status, versions and a due date for each asset you own.', run: () => s.go('shots') }
      : modules.renders
        ? { id: 'render', icon: Cpu, title: 'Plan a render', body: 'See whether a job finishes by morning before you hit render.', run: () => s.go('renders') }
        : null,
    { id: 'calendar', icon: CalendarPlus, title: 'Connect your calendar', body: 'See meetings and dailies from Google, Outlook or iCloud next to your tasks. Or pull in work from Jira, Linear or Kitsu.', run: () => s.set({ settings: 'apps' }) },
  ].filter(Boolean) as { id: string; icon: typeof ListPlus; title: string; body: string; key?: string; run: () => void }[]

  return (
    <section className="first-run" aria-label="Get started">
      <h2 className="first-run-title">Your day is empty</h2>
      <p className="first-run-lede">Start with one of these. Everything you add shows up here, on the days it’s due.</p>
      <ol className="starter-list">
        {steps.map((st, i) => (
          <motion.li key={st.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.24, delay: 0.05 * i, ease: EASE_OUT }}>
            <button className="starter" onClick={st.run}>
              <span className="starter-icon"><st.icon size={16} strokeWidth={1.75} /></span>
              <span className="starter-text">
                <span className="starter-title">{st.title}</span>
                <span className="starter-body">{st.body}</span>
              </span>
              {st.key && <Kbd>{st.key}</Kbd>}
            </button>
          </motion.li>
        ))}
      </ol>
    </section>
  )
}

/** A shader compile in the open Unreal project, while it runs. Any role sees it once Unreal waits are on. */
function UnrealWait() {
  const w = useStore((s) => s.unrealRunning)
  const now = useNow(1000)
  if (!w) return null
  const pct = w.total ? (w.total - w.left) / w.total : 0
  return (
    <motion.div className="side-block" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, ease: EASE_OUT }}>
      <div className="side-head">
        <h2 className="section-title">Waiting on Unreal</h2>
      </div>
      <div className="mini-render" aria-label={`Compiling shaders in ${w.project}, ${w.left} left`}>
        <div className="mini-render-top">
          <span className="truncate">Compiling shaders</span>
          <span className="mono dim">{fmtDuration(Math.max(0, (now - Date.parse(w.start)) / 1000))}</span>
        </div>
        <Progress pct={pct} />
        <div className="mini-render-meta mono">
          <span>{w.left.toLocaleString()} left</span>
          <span className="truncate">{w.project}</span>
        </div>
      </div>
    </motion.div>
  )
}
