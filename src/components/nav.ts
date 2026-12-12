import { useMemo } from 'react'
import { Boxes, CalendarDays, Clapperboard, Cpu, FolderSync, Inbox, ListTodo, NotebookPen, Sun, Timer } from 'lucide-react'
import { useStore } from '../store'
import { providerById } from '../lib/connections'
import { isWorkProvider } from '../lib/assigned'
import { useWorkspace } from '../lib/workspace'
import { useTeams } from './useTeam'
import type { View } from '../types'

export interface NavItem { id: View; label: string; icon: typeof Sun }

/** The views the current role sees, in order. Ctrl 1–9 follow this order. */
export function useNav(): NavItem[] {
  const { modules, vocab } = useWorkspace()
  const { tracker, renders, time, billing } = modules
  const assigned = useStore((s) => s.connections.some((c) => isWorkProvider(providerById(c.provider).group)))
  const team = useTeams((s) => s.folders.length > 0)
  return useMemo(() => {
    const all: (NavItem & { on: boolean })[] = [
      { id: 'today', label: 'Today', icon: Sun, on: true },
      { id: 'calendar', label: 'Calendar', icon: CalendarDays, on: true },
      { id: 'tasks', label: 'Tasks', icon: ListTodo, on: true },
      { id: 'assigned', label: 'Assigned', icon: Inbox, on: assigned },
      { id: 'shots', label: vocab.tracker, icon: tracker === 'shots' ? Clapperboard : Boxes, on: tracker !== 'none' },
      { id: 'renders', label: 'Render queue', icon: Cpu, on: renders },
      { id: 'time', label: billing ? 'Time & billing' : 'Time', icon: Timer, on: time },
      { id: 'notes', label: 'Notes', icon: NotebookPen, on: true },
      { id: 'team', label: 'Team folder', icon: FolderSync, on: team },
    ]
    return all.filter((n) => n.on)
  }, [tracker, renders, time, billing, vocab.tracker, assigned, team])
}
