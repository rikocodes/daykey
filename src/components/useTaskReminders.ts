import { useEffect } from 'react'
import { useStore } from '../store'
import { dueText, remindAt } from '../lib/repeat'

/** A reminder that came due while Daykey was closed is still shown if it's this recent. */
const MISSED_WINDOW = 12 * 3600000

/**
 * Sends one desktop notification per task reminder.
 * Each task remembers the reminder moment it has already shown, so a restart doesn't repeat it,
 * and changing the date, time or lead re-arms it.
 */
export function useTaskReminders() {
  useEffect(() => {
    let last = 0
    let first = true
    const check = () => {
      const s = useStore.getState()
      if (!s.ready) return
      const now = Date.now()
      const shown = new Map<string, string>()
      for (const t of s.tasks) {
        if (t.done) continue
        const at = remindAt(t)
        if (!at || at.getTime() > now) continue
        const key = at.toISOString()
        if (t.reminded === key) continue
        shown.set(t.id, key)
        // A reminder set for a moment that had already passed stays quiet.
        const fire = first ? now - at.getTime() <= MISSED_WINDOW : at.getTime() > last
        if (!fire) continue
        const show = s.shows.find((x) => x.id === t.showId)
        const body = [dueText(t, new Date(now)), show?.name].filter(Boolean).join(' · ')
        window.dailies?.notify(t.title, body)
        s.notify(`${t.title}. ${dueText(t, new Date(now))}`)
      }
      if (shown.size) useStore.setState({ tasks: s.tasks.map((t) => (shown.has(t.id) ? { ...t, reminded: shown.get(t.id) } : t)) })
      last = now
      first = false
    }
    check()
    const unsub = useStore.subscribe((s, prev) => { if (s.ready && !prev.ready) check() })
    const timer = window.setInterval(check, 15000)
    return () => {
      unsub()
      window.clearInterval(timer)
    }
  }, [])
}
