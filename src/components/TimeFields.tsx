import { useEffect, useId, useState } from 'react'
import { fmtEstimate, parseEstimate } from '../lib/estimate'
import { blockEnd, blockMinutes, endToBlock, hhmm, toMin } from '../lib/calDrag'
import type { Task } from '../types'
import { Input } from '@/components/ui/input'

/** An estimate you type: hours, minutes, days or a mix. Saved on Enter or when you leave the field. */
export function EstimateInput({ value, hoursPerDay, onChange }: { value: number; hoursPerDay: number; onChange: (min: number) => void }) {
  const [text, setText] = useState(fmtEstimate(value))
  const [bad, setBad] = useState(false)
  const help = useId()
  useEffect(() => { setText(fmtEstimate(value)); setBad(false) }, [value])

  const commit = () => {
    const min = parseEstimate(text, hoursPerDay)
    setBad(min === null)
    if (min === null) return
    setText(fmtEstimate(min))
    if (min !== value) onChange(min)
  }

  return (
    <>
      <Input
        className={`input mono ${bad ? 'invalid' : ''}`}
        value={text}
        placeholder="None"
        title="Hours, minutes or days, like 12h, 1h 30m or 3d"
        aria-invalid={bad}
        aria-describedby={bad ? help : undefined}
        onChange={(e) => { setText(e.target.value); setBad(false) }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit()
          if (e.key === 'Escape') { setText(fmtEstimate(value)); setBad(false) }
        }}
      />
      {bad && <span id={help} role="alert" className="field-error">Try 12h, 1h 30m or 3d</span>}
    </>
  )
}

/** When a timed task's box on the calendar ends: the keyboard's way to do what dragging its edge does. */
export function EndsInput({ task, onChange }: { task: Task; onChange: (blockMin: number) => void }) {
  const end = task.time ? hhmm(blockEnd(toMin(task.time), blockMinutes(task))) : ''
  const [text, setText] = useState(end)
  useEffect(() => setText(end), [end])
  const commit = () => {
    const len = task.time ? endToBlock(task.time, text) : null
    if (len === null) setText(end)
    else if (text !== end) onChange(len)
  }
  return (
    <Input
      type="time" className="input" disabled={!task.time} value={text}
      title={task.time ? 'When its box on the calendar ends' : 'Set a time first'}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') commit() }}
    />
  )
}
