import { useState } from 'react'
import { useStore } from '../store'
import { parseQuickAdd } from '../lib/quickadd'
import { Input } from '@/components/ui/input'

/** One line that adds a task, on `date` unless it names another day. Anything else opens quick add with the text. */
export function InlineAdd({ placeholder, date }: { placeholder: string; date: string | null }) {
  const [v, setV] = useState('')
  const add = () => {
    const s = useStore.getState()
    const p = parseQuickAdd(v, s.shows)
    if (p?.kind === 'task') s.addTask({ title: p.title, date: p.date ?? date, time: p.time, priority: p.priority, showId: p.showId ?? s.showFilter, minutes: p.minutes, repeat: p.repeat, remind: p.remind })
    else s.set({ quickAddOpen: true, quickAddText: v })
    setV('')
  }
  return (
    <div className="inline-add">
      <Input className="input" placeholder={placeholder} value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && v.trim()) add() }} />
    </div>
  )
}
