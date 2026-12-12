import { useEffect, useState } from 'react'
import { AnimatePresence } from 'motion/react'
import type { Task } from '../types'
import { todayKey } from '../lib/util'
import { TaskRow } from './TaskRow'

const SETTLE_MS = 700

/** A just-checked task stays in place briefly so the check reads, then settles out. */
export function useSettled(tasks: Task[]) {
  const [, tick] = useState(0)
  const now = Date.now()
  const settling = (t: Task) => t.done && !!t.completedAt && now - Date.parse(t.completedAt) < SETTLE_MS
  const anySettling = tasks.some(settling)
  useEffect(() => {
    if (!anySettling) return
    const id = window.setTimeout(() => tick((x) => x + 1), SETTLE_MS)
    return () => window.clearTimeout(id)
  }, [anySettling, tasks])
  return { isOpen: (t: Task) => !t.done || settling(t) }
}

export function TaskList({ tasks, showDate = true, showSource = true }: { tasks: Task[]; showDate?: boolean; showSource?: boolean }) {
  const today = todayKey()
  return (
    <div className="task-list" data-rows>
      <AnimatePresence initial={false} presenceAffectsLayout={false}>
        {tasks.map((t, i) => (
          <TaskRow key={t.id} task={t} today={today} place={i} showDate={showDate} showSource={showSource} />
        ))}
      </AnimatePresence>
    </div>
  )
}
