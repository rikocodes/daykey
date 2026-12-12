import { EASE_IN, EASE_OUT } from './lib/theme'
import { LogoMark } from './components/Logo'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Plus, Search } from 'lucide-react'
import { useNav } from './components/nav'
import { useStore } from './store'
import { useShallow } from 'zustand/react/shallow'
import type { View } from './types'
import { Kbd, ShowDot } from './components/ui'
import { TimerWidget } from './components/TimerWidget'
import { CommandPalette } from './components/CommandPalette'
import { QuickAdd } from './components/QuickAdd'
import { ShowDialog } from './components/ShowDialog'
import { ProfileButton } from './components/Profile'
import { SettingsDialog } from './components/Settings'
import { Onboarding } from './components/Onboarding'
import { GuideCard, useGuide } from './components/Guide'
import { Toast } from './components/Toast'
import { DataLocked } from './components/DataLocked'
import { OverlayGuard, ViewGuard } from './components/ErrorBoundary'
import { useRestartLock, useUpdateWatcher } from './components/useUpdates'
import { useRenderWatcher } from './components/useRenderWatcher'
import { useTaskReminders } from './components/useTaskReminders'
import { useLinks } from './components/useLinks'
import { Today } from './views/Today'
import { Calendar } from './views/Calendar'
import { Tasks } from './views/Tasks'
import { Shots } from './views/Shots'
import { Renders } from './views/Renders'
import { TimeView } from './views/Time'
import { Assigned } from './views/Assigned'
import { isWorkProvider } from './lib/assigned'
import { providerById } from './lib/connections'
import { Notes } from './views/Notes'
import { Team } from './views/Team'
import { useTeamWatcher } from './components/useTeam'
import { todayKey } from './lib/util'
import { useWorkspace } from './lib/workspace'
import { storage } from './lib/connections'

function useCounts() {
  return useStore(useShallow((s) => {
    const t = todayKey()
    return {
      today: s.tasks.filter((x) => !x.done && x.date && x.date <= t).length,
      tasks: s.tasks.filter((x) => !x.done).length,
      assigned: s.tasks.filter((x) => !x.done && x.source && s.connections.some((c) => c.id === x.source!.connId && isWorkProvider(providerById(c.provider).group))).length,
      shots: s.shots.filter((x) => x.status !== 'final' && x.status !== 'omit').length,
      renders: s.renders.filter((x) => x.status === 'rendering' || x.status === 'queued').length,
    } as Partial<Record<View, number>>
  }))
}

export default function App() {
  const { ready, init, profile, locked } = useStore(useShallow((s) => ({ ready: s.ready, init: s.init, profile: s.profile, locked: s.locked })))
  useEffect(() => {
    init()
  }, [init])
  // Tells an installer that is waiting that this version opened and read the data.
  useEffect(() => {
    if (ready && !locked) window.dailies?.loaded()
  }, [ready, locked])
  useUpdateWatcher()
  const restarting = useRestartLock()
  if (!ready) return <div className="boot" />
  return (
    <>
      {locked ? (
        <DataLocked reason={locked} />
      ) : (
        <AnimatePresence mode="wait" initial={false}>
          {profile ? <Workspace key="app" /> : <Onboarding key="onboarding" />}
        </AnimatePresence>
      )}
      {restarting && createPortal(<div className="restarting" role="status">Restarting…</div>, document.body)}
    </>
  )
}

function Workspace() {
  const { view, go, set, shows, showFilter, syncAll } = useStore(useShallow((s) => ({ view: s.view, go: s.go, set: s.set, shows: s.shows, showFilter: s.showFilter, syncAll: s.syncAll })))
  const { vocab, enabled } = useWorkspace()
  const nav = useNav()
  const counts = useCounts()
  const guide = useGuide()
  const [showDialog, setShowDialog] = useState<string | 'new' | null>(null)
  useRenderWatcher()
  useTaskReminders()
  useLinks()
  useTeamWatcher()

  // Connected apps: sync on launch, every 15 minutes, and on return to the window after 5.
  useEffect(() => {
    syncAll()
    const every = window.setInterval(() => syncAll(), 15 * 60000)
    const onFocus = () => syncAll(5 * 60000)
    window.addEventListener('focus', onFocus)
    return () => { window.clearInterval(every); window.removeEventListener('focus', onFocus) }
  }, [syncAll])

  // Upload and download progress from the cloud, for the file chips.
  useEffect(() => storage.onProgress(({ uploadId, sent, total }) => {
    const t = useStore.getState().transfers[uploadId]
    if (t) useStore.setState({ transfers: { ...useStore.getState().transfers, [uploadId]: { ...t, sent, total } } })
  }), [])

  // Daily cloud backup: checked a minute after launch, then every hour.
  useEffect(() => {
    const check = () => {
      const { backup, backupNow } = useStore.getState()
      if (backup.daily && backup.connId && (!backup.last || Date.now() - Date.parse(backup.last) > 24 * 3600000)) backupNow(false)
    }
    const first = window.setTimeout(check, 60000)
    const every = window.setInterval(check, 3600000)
    return () => { window.clearTimeout(first); window.clearInterval(every) }
  }, [])

  // A view the role no longer has falls back to Today.
  useEffect(() => {
    if (!enabled(view)) go('today')
  }, [view, enabled, go])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        set({ paletteOpen: !useStore.getState().paletteOpen, quickAddOpen: false })
      } else if (mod && e.key.toLowerCase() === 'n') {
        e.preventDefault()
        set({ quickAddOpen: true, paletteOpen: false })
      } else if (mod && /^[1-9]$/.test(e.key) && nav[+e.key - 1]) {
        e.preventDefault()
        go(nav[+e.key - 1].id)
      } else if (mod && e.key.toLowerCase() === 't') {
        e.preventDefault()
        const s = useStore.getState()
        if (s.timer) s.stopTimer()
        else {
          // Never an archived project: it is out of the sidebar, so the timer would run where you cannot see it.
          const id = s.showFilter ?? s.shows.find((x) => !x.archived)?.id
          if (id) s.startTimer(id, null)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, set, nav])

  const activeShows = shows.filter((s) => !s.archived)
  const filtered = activeShows.some((s) => s.id === showFilter)

  // A filter on a project that was archived or removed would hide everything with no way back.
  useEffect(() => {
    if (showFilter && !filtered) set({ showFilter: null })
  }, [showFilter, filtered, set])

  return (
    <motion.div className="app" data-guide={guide?.ring ?? undefined} initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.3, ease: EASE_OUT } }} exit={{ opacity: 0, transition: { duration: 0.12 } }}>
      <div className="titlebar drag">
        <span className="wordmark"><LogoMark size={15} />Daykey</span>
        <button className="search-trigger no-drag" onClick={() => set({ paletteOpen: true })}>
          <Search size={14} strokeWidth={1.75} />
          <span>Search or jump to…</span>
          <Kbd>Ctrl K</Kbd>
        </button>
      </div>

      <aside className="rail">
        <button className="new-btn" onClick={() => set({ quickAddOpen: true })}>
          <Plus size={15} strokeWidth={2} />
          <span>New</span>
          <Kbd>Ctrl N</Kbd>
        </button>
        <nav className="nav" aria-label="Views">
          {nav.map((n, i) => (
            <button key={n.id} data-view={n.id} className={`nav-item ${view === n.id ? 'on' : ''}`} onClick={() => go(n.id)} title={`${n.label}  Ctrl ${i + 1}`}>
              {view === n.id && <motion.span layoutId="nav-active" className="nav-active" transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }} />}
              <n.icon size={16} strokeWidth={1.75} />
              <span className="nav-label">{n.label}</span>
              {counts[n.id] ? <span className="nav-count num">{counts[n.id]}</span> : null}
            </button>
          ))}
        </nav>

        <div className="rail-section">
          <div className="rail-heading">
            <span>{vocab.projects}</span>
            <button className="rail-add" aria-label={`Add ${vocab.project.toLowerCase()}`} title={`Add ${vocab.project.toLowerCase()}`} onClick={() => setShowDialog('new')}>
              <Plus size={14} />
            </button>
          </div>
          {activeShows.length === 0 && (
            <button className="rail-empty" onClick={() => setShowDialog('new')}>
              Add your first {vocab.project.toLowerCase()} to color-code tasks and track time
            </button>
          )}
          {activeShows.map((s) => (
            <button
              key={s.id}
              className={`show-item ${showFilter === s.id ? 'on' : ''}`}
              onClick={() => set({ showFilter: showFilter === s.id ? null : s.id })}
              onDoubleClick={() => setShowDialog(s.id)}
              aria-pressed={showFilter === s.id}
              title={`${s.client ? s.client + ' · ' : ''}Double-click to edit`}
            >
              <ShowDot show={s} />
              <span className="show-name">{s.name}</span>
              {s.client && <span className="show-client">{s.client}</span>}
            </button>
          ))}
          {/* With one project there is nothing else to show; clicking it again clears the filter. */}
          {filtered && activeShows.length > 1 && (
            <button className="clear-filter" onClick={() => set({ showFilter: null })}>
              Show all
            </button>
          )}
        </div>

        <div className="rail-foot">
          <AnimatePresence>{guide && <GuideCard g={guide} onAddShow={() => setShowDialog('new')} />}</AnimatePresence>
          {enabled('time') && <TimerWidget />}
          <ProfileButton onClick={() => set({ settings: 'profile' })} />
        </div>
      </aside>

      <main className="main">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={view}
            className="view"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.2, ease: EASE_OUT } }}
            exit={{ opacity: 0, transition: { duration: 0.08, ease: EASE_IN } }}
          >
            <ViewGuard name={nav.find((n) => n.id === view)?.label ?? 'This view'}>
              {view === 'today' && <Today onAddShow={() => setShowDialog('new')} />}
              {view === 'calendar' && <Calendar />}
              {view === 'tasks' && <Tasks />}
              {view === 'assigned' && <Assigned />}
              {view === 'shots' && enabled('shots') && <Shots onAddShow={() => setShowDialog('new')} />}
              {view === 'renders' && enabled('renders') && <Renders />}
              {view === 'time' && enabled('time') && <TimeView onEditShow={(id) => setShowDialog(id)} onAddShow={() => setShowDialog('new')} />}
              {view === 'notes' && <Notes />}
              {view === 'team' && enabled('team') && <Team onEditShow={(id) => setShowDialog(id)} />}
            </ViewGuard>
          </motion.div>
        </AnimatePresence>
      </main>

      <Overlays showDialog={showDialog} setShowDialog={setShowDialog} />
      <Toast />
    </motion.div>
  )
}

/** On their own, so opening one doesn't draw the view behind it again. */
function Overlays({ showDialog, setShowDialog }: { showDialog: string | 'new' | null; setShowDialog: (id: string | 'new' | null) => void }) {
  const { paletteOpen, quickAddOpen, settings, set } = useStore(useShallow((s) => ({ paletteOpen: s.paletteOpen, quickAddOpen: s.quickAddOpen, settings: s.settings, set: s.set })))
  return (
    <OverlayGuard onClose={() => { set({ paletteOpen: false, quickAddOpen: false, settings: null }); setShowDialog(null) }}>
      {paletteOpen && <CommandPalette onEditShow={(id) => setShowDialog(id)} onAddShow={() => setShowDialog('new')} onSettings={(section) => set({ settings: section })} />}
      <AnimatePresence>{quickAddOpen && <QuickAdd />}</AnimatePresence>
      <AnimatePresence>{showDialog && <ShowDialog id={showDialog} onClose={() => setShowDialog(null)} />}</AnimatePresence>
      <AnimatePresence>{settings && <SettingsDialog />}</AnimatePresence>
    </OverlayGuard>
  )
}
