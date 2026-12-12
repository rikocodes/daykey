import { useEffect, useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { format, parseISO } from 'date-fns'
import { useStore } from '../store'
import { useWorkspace } from '../lib/workspace'
import { parseQuickAdd, type Parsed } from '../lib/quickadd'
import { guideExample, guideNow } from '../lib/guide'
import { fmtEstimate } from '../lib/estimate'
import { fmtDuration, fmtMinutes, fmtSecPerFrame, totalRenderSec } from '../lib/util'
import { PRIORITY } from '../lib/theme'
import { remindLabel, repeatLabel } from '../lib/repeat'
import { Kbd, Modal, ShowChip } from './ui'

const HINTS = [
  { text: 'Fix hair matte fri !2 #north', what: 'Task' },
  { text: 'Back up scenes every fri 18:00 remind 15m', what: 'Repeats' },
  { text: 'Dailies tomorrow 10:00 for 30m #north', what: 'Event' },
  { text: 'render NL_010_0080 v001 196fr 2m30s x2 #north', what: 'Render' },
  { text: 'shot TW_204_0130 1001-1180 FX #tide', what: 'Shot' },
  { text: 'asset FX_Explosion_Large Niagara #ember', what: 'Asset' },
]

const KIND_LABEL: Record<Parsed['kind'], string> = { task: 'Task', event: 'Event', render: 'Render', shot: 'Shot or asset' }

export function QuickAdd() {
  const s = useStore()
  const [text, setText] = useState(s.quickAddText)
  const { modules, vocab, role } = useWorkspace()
  // Read once: the next Ctrl N starts empty.
  useEffect(() => useStore.setState({ quickAddText: '' }), [])
  const guided = !!s.guide && guideNow(s.guide, modules).step === 'task'
  const raw = useMemo(() => parseQuickAdd(text, s.shows), [text, s.shows])
  // Kinds the role doesn't use fall back to a plain task.
  const parsed: Parsed | null =
    raw && ((raw.kind === 'render' && !modules.renders) || (raw.kind === 'shot' && modules.tracker === 'none'))
      ? { kind: 'task', title: text.replace(/#[\w-]+/g, '').trim(), date: null, time: null, priority: 0, showId: raw.showId, minutes: 0 }
      : raw
  const hints = HINTS.filter((h) => (h.what !== 'Render' || modules.renders) && (h.what !== 'Shot' || modules.tracker === 'shots') && (h.what !== 'Asset' || modules.tracker === 'assets'))
  const close = () => s.set({ quickAddOpen: false })

  const commit = () => {
    if (!parsed) return
    const showId = parsed.showId ?? s.showFilter
    if (parsed.kind === 'task') {
      s.addTask({ title: parsed.title, date: parsed.date, time: parsed.time, priority: parsed.priority, showId, minutes: parsed.minutes, repeat: parsed.repeat, remind: parsed.remind })
      s.notify(`Added task “${parsed.title}”`)
    } else if (parsed.kind === 'event') {
      const start = new Date(`${parsed.date}T${parsed.time}:00`)
      s.addEvent({ title: parsed.title, start: start.toISOString(), end: new Date(start.getTime() + parsed.minutes * 60000).toISOString(), kind: /dailies/i.test(parsed.title) ? 'dailies' : /review/i.test(parsed.title) ? 'review' : /deliver/i.test(parsed.title) ? 'delivery' : 'meeting', showId })
      s.notify(`Added ${parsed.title} on ${format(start, 'EEE d MMM, HH:mm')}`)
    } else if (parsed.kind === 'render') {
      s.addRender({ name: parsed.name, frames: parsed.frames, secPerFrame: parsed.secPerFrame, machines: parsed.machines, showId })
      s.notify(`Queued ${parsed.name}`)
    } else {
      if (!showId) return
      s.addShot({ code: parsed.code, task: parsed.task, frameStart: parsed.frameStart, frameEnd: parsed.frameEnd, showId, kind: modules.tracker === 'assets' ? 'asset' : 'shot' })
      s.notify(`Added ${parsed.code}`)
    }
    setText('')
    close()
  }

  const needsShow = parsed?.kind === 'shot' && !(parsed.showId ?? s.showFilter)

  return (
    <Modal label="Quick add" onClose={close} className="quickadd top-[14vh] translate-y-0 gap-0 p-0">
        <input
          autoFocus
          className="quickadd-input"
          placeholder={guided ? `Try “${guideExample(role.industry)}”` : 'Type a task, event, render or shot…'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !needsShow) commit()
            if (e.key === 'Escape') close()
          }}
        />
        <div className="quickadd-preview">
          {parsed ? <Preview p={parsed} fallbackShow={s.showFilter} /> : (
            <div className="hints">
              {hints.map((h) => (
                <button key={h.text} className="hint" onClick={() => setText(h.text)}>
                  <span className="hint-what">{h.what}</span>
                  <span className="mono">{h.text}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <footer className="quickadd-foot">
          <span>
            <span className="mono">#{vocab.project.toLowerCase()}</span> &nbsp;<span className="mono">!0–3</span> priority &nbsp;
            <span className="mono">fri 14:00</span> &nbsp;<span className="mono">for 45m</span>
          </span>
          <span className="foot-keys">
            {needsShow ? <span className="warn-text">Add #{vocab.project.toLowerCase()} to file this {vocab.newItem}</span> : <><Kbd>Enter</Kbd> add</>}
            <Kbd>Esc</Kbd> close
          </span>
        </footer>
      </Modal>
  )
}

function Preview({ p, fallbackShow }: { p: Parsed; fallbackShow: string | null }) {
  const showId = p.showId ?? fallbackShow
  const tokens: string[] = []
  if (p.kind === 'task') {
    if (p.date) tokens.push(format(parseISO(p.date), 'EEE d MMM'))
    if (p.time) tokens.push(p.time)
    if (p.minutes) tokens.push(fmtEstimate(p.minutes))
    if (p.priority) tokens.push(`${PRIORITY[p.priority]} priority`)
    if (p.repeat) tokens.push(repeatLabel(p.repeat, p.date))
    if (p.remind != null) tokens.push(`Reminder: ${remindLabel(p.remind, !!p.time).toLowerCase()}`)
  } else if (p.kind === 'event') {
    tokens.push(format(parseISO(p.date), 'EEE d MMM'), p.time, fmtMinutes(p.minutes))
  } else if (p.kind === 'render') {
    tokens.push(`${p.frames} frames`, fmtSecPerFrame(p.secPerFrame), `${p.machines} ${p.machines === 1 ? 'machine' : 'machines'}`, `≈ ${fmtDuration(totalRenderSec(p.frames, p.secPerFrame, p.machines))} total`)
  } else {
    tokens.push(p.task, `${p.frameStart}–${p.frameEnd}`, `${p.frameEnd - p.frameStart + 1} frames`)
  }
  const title = p.kind === 'render' ? p.name : p.kind === 'shot' ? p.code : p.title
  return (
    <div className="parsed">
      <span className="parsed-title">{title}</span>
      <div className="parsed-tokens">
        <span className="token token-kind">{KIND_LABEL[p.kind]}</span>
        <ShowChip showId={showId} />
        {tokens.map((t, i) => (
          <motion.span key={t + i} className="token mono" initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.15 }}>
            {t}
          </motion.span>
        ))}
      </div>
    </div>
  )
}
