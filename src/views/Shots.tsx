import { useMemo, useState } from 'react'
import { format, parseISO } from 'date-fns'
import { motion, AnimatePresence } from 'motion/react'
import { ArrowDown, ArrowUp, Play, Plus, Trash2, Upload, X } from 'lucide-react'
import { useData } from '../store'
import type { Shot, ShotStatus } from '../types'
import { EASE_IN, EASE_OUT, STATUS, STATUS_ORDER } from '../lib/theme'
import { useWorkspace } from '../lib/workspace'
import { entryMinutes, fmtMinutes, frameCount, framesToTC, todayKey, vLabel } from '../lib/util'
import { Button, Empty, IconButton, Progress, Segmented, ShowChip, ShowSelect, StatusPill, ViewHeader, rowNav } from '../components/ui'
import { dateLabel } from '../components/TaskRow'
import { Attachments } from '../components/Attachments'
import { ImportShots } from '../components/ImportShots'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'

type Kind = 'all' | 'shot' | 'asset'
type SortKey = 'code' | 'show' | 'task' | 'frames' | 'version' | 'status' | 'due'

export function Shots({ onAddShow }: { onAddShow: () => void }) {
  const s = useData()
  const { modules, vocab, statusLabel, role } = useWorkspace()
  const assetsOnly = modules.tracker === 'assets'
  const games = role.industry !== 'film'
  const [kindPick, setKind] = useState<Kind>('all')
  const kind: Kind = assetsOnly ? 'all' : kindPick
  const [status, setStatus] = useState<ShotStatus | 'active' | 'any'>('active')
  const [q, setQ] = useState('')
  const [importing, setImporting] = useState(false)
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'due', dir: 1 })

  const minutesByShot = useMemo(() => {
    const m = new Map<string, number>()
    for (const e of s.time) if (e.shotId) m.set(e.shotId, (m.get(e.shotId) ?? 0) + entryMinutes(e))
    return m
  }, [s.time])

  const rows = s.shots
    .filter((x) => !s.showFilter || x.showId === s.showFilter)
    .filter((x) => kind === 'all' || x.kind === kind)
    .filter((x) => (status === 'any' ? true : status === 'active' ? x.status !== 'final' && x.status !== 'omit' : x.status === status))
    .filter((x) => !q || `${x.code} ${x.task} ${x.sequence}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => {
      const v = (x: Shot): string | number => {
        switch (sort.key) {
          case 'code': return x.code
          case 'show': return s.shows.find((y) => y.id === x.showId)?.name ?? ''
          case 'task': return x.task
          case 'frames': return frameCount(x.frameStart, x.frameEnd)
          case 'version': return x.versions.at(-1)?.n ?? 0
          case 'status': return STATUS_ORDER.indexOf(x.status)
          case 'due': return x.due ?? '9999'
        }
      }
      const av = v(a), bv = v(b)
      return (av < bv ? -1 : av > bv ? 1 : 0) * sort.dir
    })

  const selected = s.shots.find((x) => x.id === s.selectedShotId)

  const addShot = () => {
    const showId = s.showFilter ?? s.shows.find((x) => !x.archived)?.id
    if (!showId) {
      s.notify(`Add a ${vocab.project.toLowerCase()} first. Every ${vocab.newItem} belongs to one`)
      return onAddShow()
    }
    const asAsset = assetsOnly || kind === 'asset'
    const id = s.addShot({ code: asAsset ? 'NEW_ASSET' : 'NEW_SHOT', showId, kind: asAsset ? 'asset' : 'shot', task: role.taskTypes[0] })
    s.set({ selectedShotId: id })
  }

  const Th = ({ k, children, className = '' }: { k: SortKey; children: string; className?: string }) => (
    <th className={className} aria-sort={sort.key === k ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button onClick={() => setSort((p) => ({ key: k, dir: p.key === k ? ((-p.dir) as 1 | -1) : 1 }))}>
        {children}
        {sort.key === k && (sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
      </button>
    </th>
  )

  return (
    <div className="shots-page">
      <div className="shots-main">
        <ViewHeader title={vocab.tracker} meta={s.shots.length ? `${rows.length} shown` : undefined}>
          <Button size="sm" onClick={() => setImporting(true)}><Upload size={13} /> Import list</Button>
          <Button variant={s.shots.length ? 'primary' : 'ghost'} size="sm" onClick={addShot}><Plus size={14} /> {assetsOnly || kind === 'asset' ? 'Add asset' : 'Add shot'}</Button>
        </ViewHeader>
        <div className="toolbar">
          {!assetsOnly && <Segmented<Kind> value={kind} onChange={setKind} options={[{ value: 'all', label: 'All' }, { value: 'shot', label: 'Shots' }, { value: 'asset', label: 'Assets' }]} />}
          <NativeSelect className="select" value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="Filter by status">
            <NativeSelectOption value="active">{games ? 'Active (hide approved and cut)' : 'Active (hide final and omitted)'}</NativeSelectOption>
            <NativeSelectOption value="any">Any status</NativeSelectOption>
            {STATUS_ORDER.map((k) => <NativeSelectOption key={k} value={k}>{games ? statusLabel(k) : STATUS[k].label}</NativeSelectOption>)}
          </NativeSelect>
          <Input className="input search" placeholder="Filter by code, task or sequence" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>

        {rows.length === 0 ? (
          <Empty
            title={s.shots.length ? `No ${vocab.newItem}s match these filters` : assetsOnly ? 'No assets yet' : 'No shots or assets yet'}
            body={
              s.shots.length
                ? 'Clear the search or switch the status filter to Any status.'
                : assetsOnly
                  ? `Add the assets you own, like ${role.id === 'vfx-games' ? 'an explosion, a muzzle flash or a spell trail' : 'a prop, a character or a level piece'}. Each keeps its status, versions and due date.`
                  : 'Add the shots you’re assigned, with frame ranges, so due dates, versions and renders can hang off them.'
            }
            action={!s.shots.length ? (
              <div className="empty-actions">
                <Button variant="primary" onClick={addShot}><Plus size={14} /> {assetsOnly ? 'Add asset' : 'Add shot'}</Button>
                <Button onClick={() => setImporting(true)}><Upload size={13} /> Import a list</Button>
              </div>
            ) : undefined}
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <Th k="code">Code</Th>
                  <Th k="show">{vocab.project}</Th>
                  <Th k="task">Task</Th>
                  {!assetsOnly && <Th k="frames" className="r">Frames</Th>}
                  <Th k="version">Version</Th>
                  <Th k="status">Status</Th>
                  <Th k="due">Due</Th>
                  {modules.time && <th className="r">{rows.some((x) => x.estimate) ? 'Logged / bid' : 'Logged'}</th>}
                </tr>
              </thead>
              <tbody data-rows>
                {rows.map((x) => (
                  <tr
                    key={x.id}
                    data-row
                    tabIndex={0}
                    aria-selected={s.selectedShotId === x.id}
                    className={`${s.selectedShotId === x.id ? 'selected' : ''} ${x.status === 'omit' ? 'omitted' : ''}`}
                    onClick={() => s.set({ selectedShotId: x.id })}
                    onKeyDown={(e) => {
                      if (rowNav(e)) return
                      if (e.key === 'Enter') s.set({ selectedShotId: x.id })
                      if (e.key === 'Escape') s.set({ selectedShotId: null })
                    }}
                  >
                    <td className="mono strong">{x.code}</td>
                    <td><ShowChip showId={x.showId} /></td>
                    <td>{x.task}</td>
                    {!assetsOnly && <td className="mono r dim">{x.kind === 'asset' ? '—' : `${x.frameStart}–${x.frameEnd}`}</td>}
                    <td className="mono">{x.versions.length ? vLabel(x.versions.at(-1)!.n) : '—'}</td>
                    <td><StatusPill status={x.status} /></td>
                    <td className={x.due && x.due < todayKey() && x.status !== 'final' && x.status !== 'omit' ? 'overdue' : 'dim'}>{x.due ? dateLabel(x.due).replace(' · overdue', '') : '—'}</td>
                    {modules.time && (
                      <td className={`mono r ${x.estimate && (minutesByShot.get(x.id) ?? 0) > x.estimate * 60 ? 'warn-text' : 'dim'}`}>
                        {minutesByShot.get(x.id) ? fmtMinutes(minutesByShot.get(x.id)!) : '—'}
                        {x.estimate ? ` / ${hoursLabel(x.estimate)}` : ''}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <AnimatePresence>
        {selected && <ShotDetail key="detail" shot={selected} minutes={minutesByShot.get(selected.id) ?? 0} />}
      </AnimatePresence>
      <AnimatePresence>{importing && <ImportShots onClose={() => setImporting(false)} />}</AnimatePresence>
    </div>
  )
}

const hoursLabel = (h: number) => `${+h.toFixed(1)}h`

// Takes the shot itself, not its id: after a delete this panel stays mounted while it slides out,
// and a lookup by id would find nothing and take the whole window down with it.
function ShotDetail({ shot, minutes }: { shot: Shot; minutes: number }) {
  const s = useData()
  const id = shot.id
  const [vnote, setVnote] = useState('')
  const next = (shot.versions.at(-1)?.n ?? 0) + 1
  const frames = frameCount(shot.frameStart, shot.frameEnd)
  const up = (p: Partial<Shot>) => s.updateShot({ id, ...p })
  const tasks = s.tasks.filter((t) => t.shotId === id && !t.done)
  const renders = s.renders.filter((r) => r.shotId === id).slice(0, 4)
  const timing = s.timer?.shotId === id
  const { modules, vocab, statusLabel, role } = useWorkspace()
  const TASK_TYPES = role.taskTypes
  const assetsOnly = modules.tracker === 'assets'

  return (
    <motion.aside
      className="detail"
      aria-label={`${shot.code} details`}
      initial={{ x: 24, opacity: 0 }}
      animate={{ x: 0, opacity: 1, transition: { duration: 0.24, ease: EASE_OUT } }}
      exit={{ x: 16, opacity: 0, transition: { duration: 0.1, ease: EASE_IN } }}
    >
      <div className="detail-head">
        <Input className="input input-code mono" value={shot.code} onChange={(e) => up({ code: e.target.value.toUpperCase() })} aria-label="Code" />
        <IconButton label="Close details" onClick={() => s.set({ selectedShotId: null })}><X size={15} /></IconButton>
      </div>

      <div className="status-picker" role="radiogroup" aria-label="Status">
        {STATUS_ORDER.map((k) => (
          <button key={k} role="radio" aria-checked={shot.status === k} className={shot.status === k ? 'on' : ''} style={{ ['--c' as string]: STATUS[k].color }} onClick={() => up({ status: k })}>
            {statusLabel(k)}
          </button>
        ))}
      </div>

      <div className="detail-grid">
        <label className="field"><span>{vocab.project}</span><ShowSelect value={shot.showId} allowNone={false} onChange={(v) => v && up({ showId: v })} /></label>
        <label className="field"><span>Task</span>
          <NativeSelect className="select" value={TASK_TYPES.includes(shot.task) ? shot.task : '__custom'} onChange={(e) => e.target.value !== '__custom' && up({ task: e.target.value })}>
            {TASK_TYPES.map((t) => <NativeSelectOption key={t}>{t}</NativeSelectOption>)}
            {!TASK_TYPES.includes(shot.task) && <NativeSelectOption value="__custom">{shot.task}</NativeSelectOption>}
          </NativeSelect>
        </label>
        <label className="field"><span>{assetsOnly ? 'Group' : 'Sequence'}</span><Input className="input mono" value={shot.sequence} placeholder={assetsOnly ? 'Weapons, Level 03…' : ''} onChange={(e) => up({ sequence: e.target.value })} /></label>
        <label className="field"><span>Due</span><Input type="date" className="input" value={shot.due ?? ''} onChange={(e) => up({ due: e.target.value || null })} /></label>
        {modules.time && <label className="field"><span>Estimate in hours</span><Input className="input mono" type="number" min={0} step={0.5} value={shot.estimate ?? ''} placeholder="None" onChange={(e) => up({ estimate: e.target.value === '' ? undefined : Math.max(0, +e.target.value) })} /></label>}
        {!assetsOnly && (
          <label className="field"><span>Type</span>
            <NativeSelect className="select" value={shot.kind} onChange={(e) => up({ kind: e.target.value as Shot['kind'] })}>
              <NativeSelectOption value="shot">Shot</NativeSelectOption><NativeSelectOption value="asset">Asset</NativeSelectOption>
            </NativeSelect>
          </label>
        )}
        {shot.kind === 'shot' && !assetsOnly && (
          <label className="field"><span>Frame rate</span>
            <NativeSelect className="select" value={shot.fps} onChange={(e) => up({ fps: +e.target.value })}>
              {[23.976, 24, 25, 29.97, 30, 48, 50, 60].map((f) => <NativeSelectOption key={f} value={f}>{f} fps</NativeSelectOption>)}
            </NativeSelect>
          </label>
        )}
      </div>

      {shot.kind === 'shot' && !assetsOnly && (
        <div className="frames-box">
          <label className="field"><span>First frame</span><Input className="input mono" type="number" value={shot.frameStart} onChange={(e) => up({ frameStart: +e.target.value })} /></label>
          <label className="field"><span>Last frame</span><Input className="input mono" type="number" value={shot.frameEnd} onChange={(e) => up({ frameEnd: +e.target.value })} /></label>
          <div className="frames-readout">
            <span className="mono strong">{frames} fr</span>
            <span className="mono dim">{framesToTC(frames, Math.round(shot.fps))}</span>
          </div>
        </div>
      )}

      {modules.time && !!shot.estimate && (
        <div className="bid">
          <Progress pct={minutes / 60 / shot.estimate} color={minutes > shot.estimate * 60 ? 'var(--warn)' : undefined} />
          <span className="mono">{hoursLabel(minutes / 60)} of {hoursLabel(shot.estimate)}</span>
          <span className={minutes > shot.estimate * 60 ? 'warn-text' : 'dim'}>
            {minutes > shot.estimate * 60 ? `${hoursLabel(minutes / 60 - shot.estimate)} over` : `${hoursLabel(shot.estimate - minutes / 60)} left`}
          </span>
        </div>
      )}

      <div className="detail-section">
        <div className="side-head">
          <h3 className="section-title">Versions</h3>
          {modules.time && <span className="mono dim">{minutes ? `${fmtMinutes(minutes)} logged` : 'No time logged'}</span>}
        </div>
        <div className="version-add">
          <span className="mono strong">{vLabel(next)}</span>
          <Input
            className="input"
            placeholder="What changed? Enter to log it"
            value={vnote}
            onChange={(e) => setVnote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                s.addVersion(id, vnote.trim())
                s.notify(`Logged ${shot.code} ${vLabel(next)}`)
                setVnote('')
              }
            }}
          />
        </div>
        <ol className="versions">
          {[...shot.versions].reverse().map((v, i) => (
            <li key={v.n} className={i === 0 ? 'latest' : ''}>
              <span className="mono">{vLabel(v.n)}</span>
              <span className="v-note">{v.note || <span className="dim">No note</span>}</span>
              <span className="mono dim">{format(parseISO(v.date), 'd MMM')}</span>
            </li>
          ))}
          {shot.versions.length === 0 && <li className="v-empty">No versions yet. Log v001 when you publish your first pass.</li>}
        </ol>
      </div>

      {(tasks.length > 0 || renders.length > 0) && (
        <div className="detail-section">
          <h3 className="section-title">Linked</h3>
          {tasks.map((t) => <div key={t.id} className="linked">{t.title} <span className="dim">{dateLabel(t.date)}</span></div>)}
          {renders.map((r) => <div key={r.id} className="linked mono">{r.name} <span className="dim">{r.status}</span></div>)}
        </div>
      )}

      <Textarea className="textarea" rows={4} placeholder="Shot notes: plate issues, supervisor feedback, file paths…" value={shot.notes} onChange={(e) => up({ notes: e.target.value })} />

      <Attachments target={{ kind: 'shot', id }} files={shot.files} />

      <div className="detail-foot">
        {modules.time ? (
          <Button size="sm" variant={timing ? 'ghost' : 'primary'} onClick={() => (timing ? s.stopTimer() : s.startTimer(shot.showId, id))}>
            <Play size={13} /> {timing ? 'Stop timer' : `Track time on this ${shot.kind}`}
          </Button>
        ) : <span />}
        <Button size="sm" variant="quiet" onClick={() => s.removeShot(id)}><Trash2 size={13} /> Delete</Button>
      </div>
    </motion.aside>
  )
}
