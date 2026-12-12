import { useEffect, useRef } from 'react'
import { useStore } from '../store'
import { renderProgress } from '../lib/util'
import { quietLimitMs } from '../lib/renderLink'

/** Sends one desktop notification when a render's estimated finish time passes. */
export function useRenderWatcher() {
  const notified = useRef(new Set<string>())
  useEffect(() => {
    const check = () => {
      const { renders, notify } = useStore.getState()
      for (const r of renders) {
        if (r.status !== 'rendering') continue
        if (r.link) {
          // A linked render says when it's done; the thing to catch is silence.
          const key = `${r.id}:${r.link.seen}`
          if (!notified.current.has(key) && Date.now() - Date.parse(r.link.seen) > quietLimitMs(r)) {
            notified.current.add(key)
            const text = `${r.name} stopped reporting. Check that it's still running.`
            window.dailies?.notify('Render went quiet', text)
            notify(text)
          }
          continue
        }
        if (notified.current.has(r.id)) continue
        if (renderProgress(r).finished) {
          notified.current.add(r.id)
          const text = `${r.name} should be finished. Check the frames and mark it done.`
          window.dailies?.notify('Render estimate reached', text)
          notify(text)
        }
      }
    }
    // Seed: don't notify for renders that were already past their estimate when the app opened.
    for (const r of useStore.getState().renders) if (r.status === 'rendering' && renderProgress(r).finished) notified.current.add(r.id)
    const t = window.setInterval(check, 15000)
    return () => window.clearInterval(t)
  }, [])
}
