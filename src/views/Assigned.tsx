import { formatDistanceToNowStrict } from 'date-fns'
import { RefreshCw } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { useStore } from '../store'
import { providerById } from '../lib/connections'
import { isWorkProvider, sortAssigned } from '../lib/assigned'
import { BrandIcon } from '../lib/brands'
import { todayKey } from '../lib/util'
import { Empty, IconButton, ViewHeader, useNow, Button } from '../components/ui'
import { TaskList, useSettled } from '../components/TaskList'
import type { Connection, Task } from '../types'

/** Everything assigned to you in connected task apps and trackers, one section per connection. */
export function Assigned() {
  const { connections, tasks, showFilter, syncAll, set } = useStore(
    useShallow((s) => ({ connections: s.connections, tasks: s.tasks, showFilter: s.showFilter, syncAll: s.syncAll, set: s.set })),
  )
  const work = connections.filter((c) => isWorkProvider(providerById(c.provider).group))
  const ids = new Set(work.map((c) => c.id))
  const imported = tasks.filter((t) => t.source && ids.has(t.source.connId) && (!showFilter || t.showId === showFilter))
  const { isOpen } = useSettled(imported)
  const open = imported.filter(isOpen)
  const showName = useStore((s) => s.shows.find((x) => x.id === s.showFilter)?.name)

  if (!work.length) {
    return (
      <div className="page">
        <ViewHeader title="Assigned" />
        <Empty
          title="Nothing connected yet"
          body="Connect the tracker a studio uses, like Kitsu, ftrack or Jira, and the work it assigns you shows up here."
          action={<Button onClick={() => set({ settings: 'apps' })}>Connect a tracker</Button>}
        />
      </div>
    )
  }

  return (
    <div className="page">
      <ViewHeader title="Assigned" meta={showName ? `Filtered to ${showName}` : `${open.length} open`}>
        <Button size="sm" onClick={() => syncAll()}><RefreshCw size={13} /> Sync all</Button>
      </ViewHeader>
      {work.map((c) => (
        <Section key={c.id} c={c} tasks={open.filter((t) => t.source!.connId === c.id)} filteredTo={showName} />
      ))}
    </div>
  )
}

function Section({ c, tasks, filteredTo }: { c: Connection; tasks: Task[]; filteredTo?: string }) {
  const st = useStore((s) => s.ext[c.id])
  const syncConnection = useStore((s) => s.syncConnection)
  useNow(30000)
  const p = providerById(c.provider)
  const today = todayKey()
  const sub = [p.name, c.account && c.account !== c.name ? c.account : ''].filter(Boolean).join(' · ')
  const status = st?.syncing
    ? 'Syncing…'
    : st?.error
      ? 'Sync failed'
      : st?.syncedAt
        ? `Synced ${Date.now() - Date.parse(st.syncedAt) < 60000 ? 'just now' : formatDistanceToNowStrict(new Date(st.syncedAt), { addSuffix: true })}`
        : 'Not synced yet'

  return (
    <section className="task-group assigned-section" aria-label={`${c.name}, ${tasks.length} open`}>
      <header className="assigned-head">
        <BrandIcon id={c.provider} size={20} />
        <h2 className="section-title">
          {c.name} <span className="count num">{tasks.length}</span>
        </h2>
        {sub !== c.name && <span className="assigned-sub">{sub}</span>}
        <span className={`conn-status ${st?.error ? 'err' : ''}`}>{status}</span>
        {/* Announce sync state changes only, not the minute-by-minute "synced 5 min ago". */}
        <span className="sr-only" aria-live="polite">{st?.syncing ? `Syncing ${c.name}` : st?.error ? `${c.name} sync failed` : st?.syncedAt ? `${c.name} synced` : ''}</span>
        <IconButton label={`Sync ${c.name} now`} disabled={st?.syncing} onClick={() => syncConnection(c.id)}>
          <RefreshCw size={14} className={st?.syncing ? 'spin' : ''} />
        </IconButton>
      </header>
      {st?.error && <p className="conn-error assigned-error">{st.error}</p>}
      {tasks.length ? (
        <TaskList tasks={[...tasks].sort((a, b) => sortAssigned(a, b, today))} showSource={false} />
      ) : (
        <p className="quiet-line">{filteredTo ? `Nothing for ${filteredTo} in ${c.name}` : `Nothing assigned to you in ${c.name}`}</p>
      )}
    </section>
  )
}
