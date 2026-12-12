import { useEffect } from 'react'
import { useStore } from '../store'

/** Reports from renderers, the activity watcher and the Unreal watcher, delivered by the desktop app. */
export function useLinks() {
  const tracking = useStore((s) => s.tracking)
  useEffect(() => window.dailies?.renderLink?.onEvent((ev) => useStore.getState().renderEvent(ev)), [])
  useEffect(() => window.dailies?.activity?.onSample((s) => useStore.getState().activitySample(s)), [])
  useEffect(() => {
    window.dailies?.activity?.set(tracking)
  }, [tracking])

  const unrealWatch = useStore((s) => s.unrealWatch)
  const unrealProject = useStore((s) => s.unrealProject)
  useEffect(() => {
    const u = window.dailies?.unreal
    if (!u) return
    const offs = [
      u.onStatus((unreal) => useStore.setState({ unreal })),
      u.onRunning((unrealRunning) => useStore.setState({ unrealRunning })),
      u.onEnded((w) => useStore.getState().unrealEnded(w)),
    ]
    return () => offs.forEach((off) => off())
  }, [])
  useEffect(() => {
    window.dailies?.unreal?.set(unrealWatch, unrealProject)
    if (!unrealWatch) useStore.setState({ unreal: null, unrealRunning: null })
  }, [unrealWatch, unrealProject])
}
