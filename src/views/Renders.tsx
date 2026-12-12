import { useState } from 'react'
import { addDays, format, isSameDay, set as setTime } from 'date-fns'
import { motion } from 'motion/react'
import { Check as CheckIcon, Pause, Play, RotateCcw, Trash2, TriangleAlert } from 'lucide-react'
import { useData } from '../store'
import type { RenderJob } from '../types'
import { EASE_OUT, RENDER_STATUS } from '../lib/theme'
import { fmtDuration, fmtSecPerFrame, parseSecPerFrame, renderProgress, totalRenderSec } from '../lib/util'
import { Button, Empty, Progress, ShowChip, ShowSelect, ViewHeader, hueOf, useNow } from '../components/ui'
import { Input } from '@/components/ui/input'

const when = (d: Date) => format(d, isSameDay(d, new Date()) ? "'today' HH:mm" : isSameDay(d, addDays(new Date(), 1)) ? "'tomorrow' HH:mm" : 'EEE d MMM HH:mm')

export function Renders() {
  const s = useData()
  const now = useNow(5000)
  const list = s.renders.filter((r) => !s.showFilter || r.showId === s.showFilter)
  const groups: [string, RenderJob[]][] = [
    ['Rendering', list.filter((r) => r.status === 'rendering' || r.status === 'paused')],
    ['Queued', list.filter((r) => r.status === 'queued')],
    ['Finished and failed', list.filter((r) => r.status === 'done' || r.status === 'failed' || r.status === 'cancelled')],
  ]
  const busyUntil = list.filter((r) => r.status === 'rendering').map((r) => renderProgress(r, now).eta.getTime()).reduce((a, b) => Math.max(a, b), 0)

  return (
    <div className="renders-page">
      <section className="renders-main">
        <ViewHeader title="Render queue" meta={busyUntil > now ? `Machines busy until ${when(new Date(busyUntil))}` : 'Machines idle'} />
        <p className="explain">
          Times are estimates from frames × seconds per frame ÷ machines. Update the frame count now and then and the ETA corrects itself, or <button className="link" onClick={() => s.set({ settings: 'links' })}>link your renderer</button> so it does that for you.
        </p>
        {list.length === 0 && <Empty title="No renders logged" body="Plan one on the right, or press Ctrl N and type “render NL_0040 120fr 2m14s”." />}
        {groups.filter(([, g]) => g.length).map(([name, g]) => (
          <section key={name} className="render-group">
            <h2 className="section-title">{name} <span className="count num">{g.length}</span></h2>
            {g.map((r) => <RenderRow key={r.id} r={r} now={now} />)}
          </section>
        ))}
      </section>
      <Planner />
    </div>
  )
}

function RenderRow({ r, now }: { r: RenderJob; now: number }) {
  const s = useData()
  const p = renderProgress(r, now)
  const [editing, setEditing] = useState(false)
  const [frameInput, setFrameInput] = useState('')
  const st = RENDER_STATUS[r.status]
  const resync = (status: RenderJob['status'] = r.status) =>
    s.updateRender({ id: r.id, framesDone: Math.min(r.frames, Math.floor(p.done)), syncedAt: new Date().toISOString(), status })

  return (
    <motion.div layout="position" className={`render-row status-${r.status}`} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, ease: EASE_OUT }}>
      <div className="render-top">
        <span className="mono strong truncate">{r.name}</span>
        <ShowChip showId={r.showId} />
        {r.link && <span className="render-linked" title="Progress comes from the renderer">Linked</span>}
        <span className="render-status" style={{ color: st.color }}>{r.status === 'rendering' && p.finished ? 'Estimate reached' : st.label}</span>
      </div>
      <Progress pct={p.pct} color={r.status === 'failed' ? 'var(--danger)' : r.status === 'done' ? 'var(--ok)' : r.status === 'paused' ? 'var(--warn)' : hueOf(s.shows.find((x) => x.id === r.showId))} />
      <div className="render-meta mono">
        <span>{Math.floor(p.done)} / {r.frames} fr</span>
        <span>{fmtSecPerFrame(r.secPerFrame)}</span>
        <span>{r.machines} {r.machines === 1 ? 'machine' : 'machines'}</span>
        {r.status === 'rendering' && !p.finished && <span className="eta">{fmtDuration(p.remainingSec)} left · done {when(p.eta)}</span>}
        {r.status === 'queued' && <span>{fmtDuration(totalRenderSec(r.frames, r.secPerFrame, r.machines))} once started</span>}
      </div>
      {r.note && <p className={`render-note ${r.status === 'failed' ? 'fail' : ''}`}>{r.status === 'failed' && <TriangleAlert size={13} />} {r.note}</p>}

      <div className="render-actions">
        {r.status === 'queued' && <Button size="sm" variant="primary" onClick={() => s.updateRender({ id: r.id, status: 'rendering', syncedAt: new Date().toISOString() })}><Play size={13} /> Start</Button>}
        {r.status === 'rendering' && (
          <>
            {editing ? (
              <span className="frame-sync">
                <Input
                  autoFocus
                  className="input mono"
                  type="number"
                  min={0}
                  max={r.frames}
                  placeholder={String(Math.floor(p.done))}
                  value={frameInput}
                  onChange={(e) => setFrameInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && frameInput) {
                      s.updateRender({ id: r.id, framesDone: Math.min(r.frames, +frameInput), syncedAt: new Date().toISOString() })
                      setEditing(false)
                      setFrameInput('')
                    }
                    if (e.key === 'Escape') setEditing(false)
                  }}
                  aria-label="Frames finished so far"
                />
                <span className="dim">frames done, Enter to save</span>
              </span>
            ) : (
              <Button size="sm" onClick={() => setEditing(true)}>Update frame count</Button>
            )}
            <Button size="sm" variant="quiet" onClick={() => resync('paused')}><Pause size={13} /> Pause</Button>
            <Button size="sm" variant="quiet" onClick={() => s.updateRender({ id: r.id, status: 'done', framesDone: r.frames })}><CheckIcon size={13} /> Mark finished</Button>
            <Button size="sm" variant="quiet" onClick={() => resync('failed')}>Mark failed</Button>
          </>
        )}
        {r.status === 'paused' && <Button size="sm" variant="primary" onClick={() => s.updateRender({ id: r.id, status: 'rendering', syncedAt: new Date().toISOString() })}><Play size={13} /> Resume</Button>}
        {(r.status === 'failed' || r.status === 'cancelled') && <Button size="sm" onClick={() => s.updateRender({ id: r.id, status: 'rendering', syncedAt: new Date().toISOString() })}><RotateCcw size={13} /> Resume from frame {r.framesDone + 1}</Button>}
        <Button size="sm" variant="quiet" className="push" onClick={() => s.removeRender(r.id)} aria-label={`Remove ${r.name}`}><Trash2 size={13} /></Button>
      </div>
    </motion.div>
  )
}

type StartAt = 'now' | 'tonight' | 'custom'

/** Overnight planner: will it finish by morning, and what per-frame budget fits? */
function Planner() {
  const s = useData()
  const [name, setName] = useState('')
  const [frames, setFrames] = useState('120')
  const [spf, setSpf] = useState('2m30s')
  const [machines, setMachines] = useState(1)
  const [startAt, setStartAt] = useState<StartAt>('tonight')
  const [custom, setCustom] = useState('21:00')
  const [deadline, setDeadline] = useState('09:00')
  const [showId, setShowId] = useState<string | null>(s.showFilter)

  const nf = Math.max(0, parseInt(frames) || 0)
  const sec = parseSecPerFrame(spf)
  const now = new Date()
  const hm = (v: string) => v.split(':').map(Number) as [number, number]
  let start = now
  if (startAt === 'tonight') {
    start = setTime(now, { hours: 22, minutes: 0, seconds: 0 })
    if (start < now) start = now
  } else if (startAt === 'custom') {
    const [h, m] = hm(custom)
    start = setTime(now, { hours: h, minutes: m, seconds: 0 })
    if (start < now) start = addDays(start, 1)
  }
  const [dh, dm] = hm(deadline)
  let due = setTime(start, { hours: dh, minutes: dm, seconds: 0 })
  if (due <= start) due = addDays(due, 1)

  const total = sec ? totalRenderSec(nf, sec, machines) : NaN
  const finish = new Date(start.getTime() + total * 1000)
  const windowSec = (due.getTime() - start.getTime()) / 1000
  const fits = isFinite(total) && finish <= due
  const budget = nf ? (windowSec * machines) / nf : 0
  const framesThatFit = sec ? Math.floor((windowSec * machines) / sec) : 0
  const machinesNeeded = sec && windowSec ? Math.ceil((nf * sec) / windowSec) : 0

  return (
    <aside className="planner" aria-label="Render planner">
      <h2 className="section-title">Plan a render</h2>
      <label className="field"><span>Job name</span><Input className="input mono" placeholder="NL_020_0080_lgt_v001" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <div className="field-row">
        <label className="field"><span>Frames</span><Input className="input mono" inputMode="numeric" value={frames} onChange={(e) => setFrames(e.target.value)} /></label>
        <label className="field"><span>Time per frame</span><Input className={`input mono ${sec === null ? 'invalid' : ''}`} value={spf} onChange={(e) => setSpf(e.target.value)} aria-invalid={sec === null} /></label>
        <label className="field"><span>Machines</span><Input className="input mono" type="number" min={1} max={999} value={machines} onChange={(e) => setMachines(Math.max(1, +e.target.value))} /></label>
      </div>
      {sec === null && <p className="field-error">Write time per frame like 41s, 2m14s or 1.5m.</p>}
      <div className="field">
        <span>Start</span>
        <div className="seg-inline">
          {(['now', 'tonight', 'custom'] as StartAt[]).map((k) => (
            <button key={k} className={startAt === k ? 'on' : ''} onClick={() => setStartAt(k)}>{k === 'now' ? 'Now' : k === 'tonight' ? 'Tonight 22:00' : 'At…'}</button>
          ))}
          {startAt === 'custom' && <Input type="time" className="input" value={custom} onChange={(e) => setCustom(e.target.value)} />}
        </div>
      </div>
      <label className="field"><span>Needs to be done by</span><Input type="time" className="input" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></label>
      <label className="field"><span>Show</span><ShowSelect value={showId} onChange={setShowId} /></label>

      <div className={`verdict ${!isFinite(total) ? '' : fits ? 'ok' : 'late'}`} aria-live="polite">
        {isFinite(total) && nf > 0 ? (
          <>
            <p className="verdict-head">{fits ? 'Finishes in time' : 'Won’t finish in time'}</p>
            <dl className="verdict-grid mono">
              <dt>Total</dt><dd>{fmtDuration(total)}</dd>
              <dt>Starts</dt><dd>{when(start)}</dd>
              <dt>Finishes</dt><dd>{when(finish)}</dd>
              <dt>Budget</dt><dd>{fmtSecPerFrame(budget)} max</dd>
            </dl>
            {!fits && (
              <p className="verdict-tip">
                Fits by {format(due, 'HH:mm')}: {framesThatFit} frames at this speed, or {machinesNeeded} machines, or get it under {fmtSecPerFrame(budget)}.
              </p>
            )}
          </>
        ) : (
          <p className="dim">Enter frames and time per frame to see when it finishes.</p>
        )}
      </div>
      <Button
        variant="primary"
        disabled={!sec || !nf}
        onClick={() => {
          const id = s.addRender({ name: name.trim() || 'Untitled render', frames: nf, secPerFrame: sec!, machines, showId })
          if (startAt === 'now') s.updateRender({ id, status: 'rendering', syncedAt: new Date().toISOString() })
          s.notify(startAt === 'now' ? `Started ${name || 'render'}` : `Queued ${name || 'render'} for ${when(start)}`)
          setName('')
        }}
      >
        {startAt === 'now' ? 'Start render' : 'Add to queue'}
      </Button>
    </aside>
  )
}
