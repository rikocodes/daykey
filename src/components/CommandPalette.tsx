import { useMemo, useState, type ReactNode } from 'react'
import { CirclePlus, Clapperboard, Compass, Cpu, FileText, FolderSync, ListTodo, NotebookPen, Play, Plug, RefreshCw, CloudUpload, Settings, Square } from 'lucide-react'
import type { SettingsSection } from '../store'
import { useStore } from '../store'
import { Kbd, Modal } from './ui'
import { vLabel } from '../lib/util'
import { useWorkspace } from '../lib/workspace'
import { useNav } from './nav'
import { team, useTeams } from './useTeam'

interface Item {
  id: string
  label: string
  hint?: string
  group: string
  icon: ReactNode
  run: () => void
}


/** Opens instantly, no motion: it's used dozens of times a day. */
export function CommandPalette({ onAddShow, onEditShow, onSettings }: { onAddShow: () => void; onEditShow: (id: string) => void; onSettings: (s: SettingsSection) => void }) {
  const s = useStore()
  const { modules, vocab } = useWorkspace()
  const nav = useNav()
  const teams = useTeams((x) => x.folders)
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const close = () => s.set({ paletteOpen: false })

  const items = useMemo<Item[]>(() => {
    const kinds = ['task', 'event', modules.renders && 'render', modules.tracker !== 'none' && vocab.newItem].filter(Boolean) as string[]
    const out: Item[] = [
      { id: 'new', label: `New ${kinds.slice(0, -1).join(', ')} or ${kinds.at(-1)}`, hint: 'Ctrl N', group: 'Actions', icon: <CirclePlus size={15} />, run: () => s.set({ paletteOpen: false, quickAddOpen: true }) },
      ...(modules.time
        ? [s.timer
          ? { id: 'stop', label: 'Stop timer and log time', hint: 'Ctrl T', group: 'Actions', icon: <Square size={15} />, run: () => { s.stopTimer(); close() } }
          : { id: 'start', label: 'Start timer', hint: 'Ctrl T', group: 'Actions', icon: <Play size={15} />, run: () => { const id = s.showFilter ?? s.shows.find((x) => !x.archived)?.id; if (id) s.startTimer(id, null); close() } }]
        : []),
      { id: 'note', label: 'New note', group: 'Actions', icon: <FileText size={15} />, run: () => { s.addNote(); s.go('notes') } },
      { id: 'show', label: `Add ${vocab.project.toLowerCase()}`, group: 'Actions', icon: <CirclePlus size={15} />, run: () => { close(); onAddShow() } },
      { id: 'settings', label: 'Settings: profile, role and tools', group: 'Actions', icon: <Settings size={15} />, run: () => { close(); onSettings('profile') } },
      { id: 'apps', label: 'Connect a calendar or app', group: 'Actions', icon: <Plug size={15} />, run: () => { close(); onSettings('apps') } },
      s.guide
        ? { id: 'guide', label: 'Hide the getting started guide', group: 'Actions', icon: <Compass size={15} />, run: () => { s.hideGuide(); close() } }
        : { id: 'guide', label: 'Show the getting started guide', group: 'Actions', icon: <Compass size={15} />, run: () => { s.startGuide(); close() } },
      ...(s.connections.length ? [{ id: 'sync', label: 'Sync connected apps now', group: 'Actions', icon: <RefreshCw size={15} />, run: () => { s.syncAll(); close() } }] : []),
      ...(s.backup.connId ? [{ id: 'backup', label: 'Back up to the cloud now', group: 'Actions', icon: <CloudUpload size={15} />, run: () => { s.backupNow(true); close() } }] : []),
      ...nav.map((v, i) => ({ id: `go-${v.id}`, label: `Go to ${v.label}`, hint: `Ctrl ${i + 1}`, group: 'Go to', icon: <v.icon size={15} />, run: () => s.go(v.id) })),
    ]
    if (q.trim()) {
      // Found by looking for it; one per project would crowd the list.
      if (team) for (const x of s.shows) if (!x.archived && !teams.some((f) => f.id === x.id)) out.push({ id: `team-${x.id}`, label: `Link a team folder to ${x.name}`, group: 'Actions', icon: <FolderSync size={15} />, run: () => { close(); onEditShow(x.id) } })
      for (const t of s.tasks) out.push({ id: `t-${t.id}`, label: t.title, hint: t.done ? 'Done' : t.date ?? 'Someday', group: 'Tasks', icon: <ListTodo size={15} />, run: () => s.go('tasks') })
      if (modules.tracker !== 'none') for (const sh of s.shots) out.push({ id: `s-${sh.id}`, label: `${sh.code} · ${sh.task}`, hint: sh.versions.length ? vLabel(sh.versions.at(-1)!.n) : 'No versions', group: vocab.tracker, icon: <Clapperboard size={15} />, run: () => { s.set({ selectedShotId: sh.id }); s.go('shots') } })
      if (modules.renders) for (const r of s.renders) out.push({ id: `r-${r.id}`, label: r.name, hint: r.status, group: 'Renders', icon: <Cpu size={15} />, run: () => s.go('renders') })
      for (const n of s.notes) out.push({ id: `n-${n.id}`, label: n.title || 'Untitled note', group: 'Notes', icon: <NotebookPen size={15} />, run: () => { s.set({ selectedNoteId: n.id }); s.go('notes') } })
    }
    const needle = q.trim().toLowerCase()
    return needle ? out.filter((i) => i.label.toLowerCase().includes(needle)).slice(0, 40) : out
  }, [q, s, teams, onAddShow, onEditShow, onSettings, nav, modules, vocab])

  const current = Math.min(sel, Math.max(0, items.length - 1))
  let lastGroup = ''

  return (
    <Modal label="Command palette" onClose={close} className="palette top-[14vh] translate-y-0 gap-0 p-0">
        <input
          autoFocus
          className="palette-input"
          placeholder="Search shots, tasks, notes, or type a command"
          value={q}
          onChange={(e) => { setQ(e.target.value); setSel(0) }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setSel((x) => Math.min(items.length - 1, x + 1)) }
            if (e.key === 'ArrowUp') { e.preventDefault(); setSel((x) => Math.max(0, x - 1)) }
            // Kept from the dialog this may open, where Enter would press its button.
            if (e.key === 'Enter') { e.preventDefault(); items[current]?.run() }
            if (e.key === 'Escape') close()
          }}
          role="combobox"
          aria-expanded
          aria-controls="palette-list"
        />
        <div className="palette-list" id="palette-list" role="listbox">
          {items.length === 0 && <div className="palette-empty">Nothing matches “{q}”. Press Ctrl N to create it instead.</div>}
          {items.map((it, i) => {
            const head = it.group !== lastGroup ? <div className="palette-group">{it.group}</div> : null
            lastGroup = it.group
            return (
              <div key={it.id}>
                {head}
                <div
                  role="option"
                  aria-selected={i === current}
                  className={`palette-item ${i === current ? 'on' : ''}`}
                  onMouseMove={() => setSel(i)}
                  onClick={it.run}
                >
                  <span className="palette-icon">{it.icon}</span>
                  <span className="palette-label">{it.label}</span>
                  {it.hint && (it.hint.startsWith('Ctrl') ? <Kbd>{it.hint}</Kbd> : <span className="palette-hint mono">{it.hint}</span>)}
                </div>
              </div>
            )
          })}
        </div>
    </Modal>
  )
}
