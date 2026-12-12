import { useStore } from '../store'
import { roleById, vocabFor, type Modules } from './roles'
import { STATUS } from './theme'
import { useTeams } from '../components/useTeam'
import type { ShotStatus, View } from '../types'

const ALL_ON: Modules = { tracker: 'shots', renders: true, time: true, billing: true }

/** The role-shaped workspace: which modules exist and what things are called. */
export function useWorkspace() {
  const profile = useStore((s) => s.profile)
  const role = roleById(profile?.roleId)
  const modules = profile?.modules ?? ALL_ON
  const vocab = vocabFor(role.industry, modules.tracker === 'none' ? 'assets' : modules.tracker)
  const team = useTeams((s) => s.folders.length > 0)
  const statusLabel = (k: ShotStatus) => vocab.status[k] ?? STATUS[k].short
  const enabled = (v: View) =>
    v === 'shots' ? modules.tracker !== 'none' : v === 'renders' ? modules.renders : v === 'time' ? modules.time : v === 'team' ? team : true
  return { profile, role, modules, vocab, statusLabel, enabled, taskTypes: role.taskTypes }
}
