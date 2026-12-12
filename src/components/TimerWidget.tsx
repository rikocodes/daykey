import { useState } from 'react'
import { Play, Square } from 'lucide-react'
import { useStore } from '../store'
import { useWorkspace } from '../lib/workspace'
import { earnings, fmtClock, money, timerSeconds } from '../lib/util'
import { ShowDot, ShowSelect, useNow, useShow, Button } from './ui'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'

export function TimerWidget() {
  const timer = useStore((s) => s.timer)
  const shots = useStore((s) => s.shots)
  const startTimer = useStore((s) => s.startTimer)
  const stopTimer = useStore((s) => s.stopTimer)
  const firstShow = useStore((s) => s.showFilter ?? s.shows.find((x) => !x.archived)?.id ?? null)
  const now = useNow(1000)
  const show = useShow(timer?.showId)
  const [picking, setPicking] = useState(false)
  const { vocab } = useWorkspace()
  const [showId, setShowId] = useState<string | null>(null)
  const [shotId, setShotId] = useState<string | null>(null)

  if (timer && show) {
    const sec = timerSeconds(timer, now)
    const shot = shots.find((s) => s.id === timer.shotId)
    return (
      <div className="timer running" aria-live="off">
        <div className="timer-top">
          <ShowDot show={show} />
          <span className="timer-what">{shot ? `${shot.code} · ${shot.task}` : show.name}</span>
        </div>
        <div className="timer-row">
          <span className="timer-clock mono">{fmtClock(sec)}</span>
          <button className="timer-stop" onClick={stopTimer} aria-label="Stop timer and log time" title="Stop and log  Ctrl T">
            <Square size={12} fill="currentColor" />
          </button>
        </div>
        {show.dayRate > 0 && (
          <span className="timer-earn mono">{money(earnings(sec / 60, show), show.currency)} so far</span>
        )}
      </div>
    )
  }

  if (picking) {
    const sid = showId ?? firstShow
    return (
      <div className="timer picking">
        <ShowSelect value={sid} onChange={(v) => { setShowId(v); setShotId(null) }} allowNone={false} />
        <NativeSelect className="select" value={shotId ?? ''} onChange={(e) => setShotId(e.target.value || null)}>
          <NativeSelectOption value="">Whole {vocab.project.toLowerCase()}</NativeSelectOption>
          {shots.filter((s) => s.showId === sid && s.status !== 'omit' && s.status !== 'final').map((s) => (
            <NativeSelectOption key={s.id} value={s.id}>{s.code} · {s.task}</NativeSelectOption>
          ))}
        </NativeSelect>
        <div className="timer-pick-actions">
          <Button variant="quiet" size="sm" onClick={() => setPicking(false)}>Cancel</Button>
          <Button variant="primary" size="sm"
           
            disabled={!sid}
            onClick={() => {
              if (sid) startTimer(sid, shotId)
              setPicking(false)
            }}
          >
            Start
          </Button>
        </div>
      </div>
    )
  }

  return (
    <button className="timer idle" onClick={() => setPicking(true)} disabled={!firstShow} title={firstShow ? 'Start timer  Ctrl T' : `Add a ${vocab.project.toLowerCase()} first`}>
      <Play size={13} fill="currentColor" />
      <span>Start timer</span>
    </button>
  )
}
