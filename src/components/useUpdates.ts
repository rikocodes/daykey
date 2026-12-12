import { useEffect } from 'react'
import { create } from 'zustand'
import { flushSave, useStore, type UpdateState } from '../store'

interface Updates {
  update: UpdateState
  restarting: boolean
  restart: () => Promise<void>
}

const NONE: UpdateState = { status: 'unavailable', auto: true, checkedAt: null }

export const useUpdates = create<Updates>((set, get) => ({
  update: NONE,
  restarting: false,
  restart: async () => {
    const bridge = window.dailies?.update
    if (!bridge || get().restarting) return
    // Nothing can be typed from here until the app closes, so the save below is the whole story.
    set({ restarting: true })
    try {
      await flushSave()
    } catch {
      set({ restarting: false })
      useStore.getState().notify('Daykey couldn’t save your changes, so it didn’t restart.')
      return
    }
    const res = await bridge.install().catch(() => ({ ok: false }))
    // On failure the section shows why; the state arrives from the main process.
    if (!res.ok) set({ restarting: false })
  },
}))

/** Keeps the state current and mentions a newly found version once. Mounted once, by App. */
export function useUpdateWatcher() {
  useEffect(() => {
    const bridge = window.dailies?.update
    if (!bridge) return
    let mentioned: string | null = null
    const take = (update: UpdateState) => {
      useUpdates.setState({ update })
      const { locked, notify, set } = useStore.getState()
      if (!update.announce || !update.version || mentioned === update.version || locked) return
      mentioned = update.version
      notify(`Daykey ${update.version} is available`, undefined, { label: 'View', run: () => set({ settings: 'about' }) })
    }
    const off = bridge.onState(take)
    bridge.get().then(take)
    return off
  }, [])
}

/** While Daykey restarts to update, nothing else can be touched. */
export function useRestartLock() {
  const restarting = useUpdates((s) => s.restarting)
  useEffect(() => {
    if (!restarting) return
    const root = document.getElementById('root')!
    const swallow = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    root.inert = true
    window.addEventListener('keydown', swallow, true)
    return () => {
      root.inert = false
      window.removeEventListener('keydown', swallow, true)
    }
  }, [restarting])
  return restarting
}
