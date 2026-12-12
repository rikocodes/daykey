import { memo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { motion } from 'motion/react'
import { format, isBefore, parseISO, startOfDay } from 'date-fns'
import { Bell, ExternalLink, Flag, ListChecks, Paperclip, Repeat as RepeatIcon, Trash2, X } from 'lucide-react'
import { providerById } from '../lib/connections'
import { REPEATS, firstDate, fitRemind, remindLabel, remindOptions, repeatLabel, repeatSentence } from '../lib/repeat'
import { useStore } from '../store'
import { useWorkspace } from '../lib/workspace'
import type { Repeat, Task } from '../types'
import { Check, ShowChip, ShowSelect, rowNav, Button, IconButton } from './ui'
import { Attachments } from './Attachments'
import { EndsInput, EstimateInput } from './TimeFields'
import { EASE_IN, EASE_OUT, PRIORITY } from '../lib/theme'
import { todayKey, uid } from '../lib/util'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'

const PRIORITY_COLOR = ['', 'var(--text-3)', '#e5b84b', '#ef7d7d']

export function dateLabel(date: string | null) {
  if (!date) return 'Someday'
  const t = todayKey()
  if (date === t) return 'Today'
  const d = parseISO(date)
  if (isBefore(d, startOfDay(new Date()))) return `${format(d, 'd MMM')} · overdue`
  return format(d, 'EEE d MMM')
}

interface TaskRowProps {
  task: Task
  /** A row is drawn again when the day or its place changes: its date reads differently, or it slides. */
  today: string
  place: number
  showDate?: boolean
  showSource?: boolean
}

/** `showSource` off: the list already says which app the task came from, so only its key shows. */
export const TaskRow = memo(function TaskRow({ task, today, showDate = true, showSource = true }: TaskRowProps) {
  const { toggleTask, updateTask, removeTask, shots, shows } = useStore(useShallow((s) => ({ toggleTask: s.toggleTask, updateTask: s.updateTask, removeTask: s.removeTask, shots: s.shots, shows: s.shows })))
  const { vocab, modules } = useWorkspace()
  const [open, setOpen] = useState(false)
  const [sub, setSub] = useState('')
  const shot = shots.find((s) => s.id === task.shotId)
  const overdue = task.date && !task.done && task.date < today
  const subDone = task.subtasks.filter((s) => s.done).length
  const conn = useStore((s) => (task.source ? s.connections.find((c) => c.id === task.source!.connId) : undefined))
  const from = conn ? providerById(conn.provider).name : null

  return (
    <motion.div
      layout="position"
      className={`task ${task.done ? 'done' : ''} ${open ? 'open' : ''}`}
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0, marginTop: 0, transition: { duration: 0.16, ease: EASE_IN } }}
      transition={{ duration: 0.2, ease: EASE_OUT }}
    >
      <div
        className="task-line"
        data-row
        tabIndex={0}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return
          if (rowNav(e)) return
          if (e.key === 'Enter') { e.preventDefault(); setOpen((o) => !o) }
          else if (e.key === ' ' || e.key === 'x') { e.preventDefault(); toggleTask(task.id) }
          else if (e.key === 'Delete') { e.preventDefault(); removeTask(task.id) }
          else if (e.key === 'Escape') setOpen(false)
        }}
      >
        <Check checked={task.done} onChange={() => toggleTask(task.id)} label={`Mark “${task.title}” ${task.done ? 'not done' : 'done'}`} />
        <span className="task-title">{task.title}</span>
        <span className="task-meta">
          {task.priority > 0 && <Flag size={13} color={PRIORITY_COLOR[task.priority]} aria-label={`${PRIORITY[task.priority]} priority`} />}
          {(task.files?.length ?? 0) > 0 && <span className="meta-item" title={`${task.files!.length} attached`}><Paperclip size={13} /> <span className="num">{task.files!.length}</span></span>}
          {task.subtasks.length > 0 && (
            <span className="meta-item"><ListChecks size={13} /> <span className="num">{subDone}/{task.subtasks.length}</span></span>
          )}
          {task.repeat && <span className="meta-item" title={repeatSentence(task.repeat, task.date)}><RepeatIcon size={13} aria-label={repeatSentence(task.repeat, task.date)} /></span>}
          {task.remind != null && task.date && !task.done && <span className="meta-item" title={`Reminder: ${remindLabel(task.remind, !!task.time).toLowerCase()}`}><Bell size={13} aria-label={`Reminder: ${remindLabel(task.remind, !!task.time).toLowerCase()}`} /></span>}
          {from && (task.source?.key || showSource) && <span className="meta-item source" title={`From ${from}`}>{task.source?.key ? <span className="mono">{task.source.key}</span> : from}</span>}
          {from && task.source?.status && <span className="meta-item tracker-status" title={`Status in ${from}`}>{task.source.status}</span>}
          {shot && <span className="meta-item mono">{shot.code}</span>}
          <ShowChip showId={task.showId} />
          {task.time && <span className="meta-item mono">{task.time}</span>}
          {showDate && <span className={`meta-item ${overdue ? 'overdue' : ''}`}>{dateLabel(task.date)}</span>}
        </span>
      </div>

      {open && (
        <div className="task-detail" onClick={(e) => e.stopPropagation()}>
          <Input className="input input-title" value={task.title} onChange={(e) => updateTask({ id: task.id, title: e.target.value })} aria-label="Task title" />
          <div className="task-fields">
            {/* Repeat and Remind hang on the date, so clearing it clears them. */}
            <label className="field-inline"><span>Date</span><Input type="date" className="input" value={task.date ?? ''} onChange={(e) => updateTask(e.target.value ? { id: task.id, date: e.target.value } : { id: task.id, date: null, repeat: undefined, remind: undefined })} /></label>
            <label className="field-inline"><span>Time</span><Input type="time" className="input" value={task.time ?? ''} onChange={(e) => updateTask({ id: task.id, time: e.target.value || null, remind: fitRemind(task.remind, !!e.target.value) })} /></label>
            <label className="field-inline"><span>Ends</span><EndsInput task={task} onChange={(blockMin) => updateTask({ id: task.id, blockMin })} /></label>
            {!task.source && <label className="field-inline"><span>Repeat</span>
              <NativeSelect className="select" value={task.repeat ?? ''} onChange={(e) => {
                const repeat = (e.target.value || undefined) as Repeat | undefined
                updateTask({ id: task.id, repeat, date: task.date ?? (repeat ? firstDate(repeat) : null) })
              }}>
                <NativeSelectOption value="">Never</NativeSelectOption>
                {REPEATS.map((r) => <NativeSelectOption key={r} value={r}>{repeatLabel(r, task.date)}</NativeSelectOption>)}
              </NativeSelect>
            </label>}
            <label className="field-inline"><span>Remind</span>
              <NativeSelect className="select" disabled={!task.date} value={task.remind ?? ''} onChange={(e) => updateTask({ id: task.id, remind: e.target.value === '' ? undefined : +e.target.value })}>
                <NativeSelectOption value="">{task.date ? 'None' : 'Set a date first'}</NativeSelectOption>
                {task.date && remindOptions(!!task.time, task.remind).map((n) => <NativeSelectOption key={n} value={n}>{remindLabel(n, !!task.time)}</NativeSelectOption>)}
              </NativeSelect>
            </label>
            <label className="field-inline"><span>Estimate</span>
              <EstimateInput value={task.minutes} hoursPerDay={shows.find((x) => x.id === task.showId)?.hoursPerDay ?? 8} onChange={(minutes) => updateTask({ id: task.id, minutes })} />
            </label>
            <label className="field-inline"><span>Priority</span>
              <NativeSelect className="select" value={task.priority} onChange={(e) => updateTask({ id: task.id, priority: +e.target.value as Task['priority'] })}>
                {PRIORITY.map((p, i) => <NativeSelectOption key={p} value={i}>{p}</NativeSelectOption>)}
              </NativeSelect>
            </label>
            <label className="field-inline"><span>{vocab.project}</span><ShowSelect value={task.showId} onChange={(v) => updateTask({ id: task.id, showId: v, shotId: null })} /></label>
            {modules.tracker !== 'none' && <label className="field-inline"><span>{vocab.newItem === 'shot' ? 'Shot' : 'Asset'}</span>
              <NativeSelect className="select" value={task.shotId ?? ''} onChange={(e) => updateTask({ id: task.id, shotId: e.target.value || null })}>
                <NativeSelectOption value="">None</NativeSelectOption>
                {shots.filter((s) => !task.showId || s.showId === task.showId).map((s) => <NativeSelectOption key={s.id} value={s.id}>{s.code}</NativeSelectOption>)}
              </NativeSelect>
            </label>}
          </div>

          <div className="subtasks">
            {task.subtasks.map((st) => (
              <div key={st.id} className={`subtask ${st.done ? 'done' : ''}`}>
                <Check checked={st.done} label={st.title} onChange={() => updateTask({ id: task.id, subtasks: task.subtasks.map((x) => (x.id === st.id ? { ...x, done: !x.done } : x)) })} />
                <span>{st.title}</span>
                <IconButton label="Remove subtask" className="subtle" onClick={() => updateTask({ id: task.id, subtasks: task.subtasks.filter((x) => x.id !== st.id) })}><X size={13} /></IconButton>
              </div>
            ))}
            <Input
              className="input input-sub"
              placeholder="Add a subtask and press Enter"
              value={sub}
              onChange={(e) => setSub(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && sub.trim()) {
                  updateTask({ id: task.id, subtasks: [...task.subtasks, { id: uid(), title: sub.trim(), done: false }] })
                  setSub('')
                }
              }}
            />
          </div>

          <Textarea className="textarea" rows={2} placeholder="Notes, frame numbers, links…" value={task.notes} onChange={(e) => updateTask({ id: task.id, notes: e.target.value })} />
          <Attachments target={{ kind: 'task', id: task.id }} files={task.files} />
          <div className="task-detail-foot">
            {from && task.source?.url && <a className="text-link" href={task.source.url} target="_blank" rel="noreferrer">Open in {from} <ExternalLink size={12} /></a>}
            <Button variant="quiet" size="sm" onClick={() => removeTask(task.id)}><Trash2 size={13} /> Delete task</Button>
            <Button size="sm" onClick={() => setOpen(false)}>Done</Button>
          </div>
        </div>
      )}
    </motion.div>
  )
})
