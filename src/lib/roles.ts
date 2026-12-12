import type { ShotStatus } from '../types'

export type Industry = 'film' | 'games' | 'other'
export type Tracker = 'shots' | 'assets' | 'none'
export type WorkMode = 'freelance' | 'studio' | 'both'

export interface Modules {
  tracker: Tracker
  renders: boolean
  time: boolean
  billing: boolean
}

export interface Role {
  id: string
  label: string
  industry: Industry
  /** One line under the label: what the workspace gives this role. */
  line: string
  tracker: Tracker
  renders: boolean
  taskTypes: string[]
}

const FILM_TASKS = ['Modeling', 'Texturing', 'Lookdev', 'Rigging', 'Layout', 'Animation', 'FX', 'Lighting', 'Comp', 'Roto', 'Matchmove', 'Paint', 'Grade']

export const ROLES: Role[] = [
  { id: 'vfx-film', label: 'VFX artist', industry: 'film', line: 'Shots, versions and renders', tracker: 'shots', renders: true, taskTypes: ['FX', 'Simulation', 'Lighting', 'Comp', 'Lookdev', 'Matchmove', 'Roto'] },
  { id: 'compositor', label: 'Compositor', industry: 'film', line: 'Shots, versions and renders', tracker: 'shots', renders: true, taskTypes: ['Comp', 'Roto', 'Paint', 'Keying', 'Cleanup', 'Grade'] },
  { id: 'lighter', label: 'Lighting & lookdev', industry: 'film', line: 'Shots, assets and renders', tracker: 'shots', renders: true, taskTypes: ['Lighting', 'Lookdev', 'Texturing', 'Shading'] },
  { id: 'animator-film', label: 'Animator', industry: 'film', line: 'Shots and versions', tracker: 'shots', renders: false, taskTypes: ['Blocking', 'Spline', 'Polish', 'Layout', 'Mocap cleanup'] },
  { id: 'generalist', label: '3D generalist', industry: 'film', line: 'Shots, assets and renders', tracker: 'shots', renders: true, taskTypes: FILM_TASKS },

  { id: 'vfx-games', label: 'Real-time VFX artist', industry: 'games', line: 'Effects, versions and due dates', tracker: 'assets', renders: false, taskTypes: ['Niagara', 'VFX Graph', 'Shader', 'Flipbook', 'Mesh', 'Sim bake', 'Optimization', 'Integration'] },
  { id: 'env-games', label: 'Environment artist', industry: 'games', line: 'Assets and versions', tracker: 'assets', renders: false, taskTypes: ['Blockout', 'Modeling', 'Texturing', 'Materials', 'Set dressing', 'Lighting', 'Optimization'] },
  { id: 'char-games', label: 'Character artist', industry: 'games', line: 'Assets and versions', tracker: 'assets', renders: false, taskTypes: ['Sculpt', 'Retopo', 'UVs', 'Texturing', 'Hair', 'Rigging handoff'] },
  { id: 'tech-games', label: 'Technical artist', industry: 'games', line: 'Assets, tools and versions', tracker: 'assets', renders: false, taskTypes: ['Shader', 'Tool', 'Pipeline', 'Rigging', 'Optimization', 'Integration'] },
  { id: 'anim-games', label: 'Game animator', industry: 'games', line: 'Assets and versions', tracker: 'assets', renders: false, taskTypes: ['Locomotion', 'Combat', 'Cinematic', 'Mocap cleanup', 'Integration'] },

  { id: 'motion', label: 'Motion designer', industry: 'other', line: 'Projects and renders', tracker: 'none', renders: true, taskTypes: ['Design', 'Animation', 'Render', 'Edit'] },
  { id: 'archviz', label: 'Archviz artist', industry: 'other', line: 'Assets and renders', tracker: 'assets', renders: true, taskTypes: ['Modeling', 'Materials', 'Lighting', 'Render', 'Post'] },
  { id: 'student', label: 'Student', industry: 'other', line: 'Tasks, calendar and notes', tracker: 'none', renders: false, taskTypes: ['Modeling', 'Texturing', 'Animation', 'FX', 'Lighting', 'Comp'] },
]

export const INDUSTRY_LABEL: Record<Industry, string> = { film: 'Film, TV and animation', games: 'Games', other: 'Other' }

export const roleById = (id: string | undefined) => ROLES.find((r) => r.id === id) ?? ROLES.find((r) => r.id === 'generalist')!

export function defaultModules(role: Role, mode: WorkMode): Modules {
  return { tracker: role.tracker, renders: role.renders, time: true, billing: mode !== 'studio' }
}

export interface Vocab {
  project: string
  projects: string
  tracker: string
  newItem: string
  status: Partial<Record<ShotStatus, string>>
}

export function vocabFor(industry: Industry, tracker: Tracker): Vocab {
  const film = industry === 'film'
  return {
    project: film ? 'Show' : 'Project',
    projects: film ? 'Shows' : 'Projects',
    tracker: tracker === 'shots' ? 'Shots & assets' : 'Assets',
    newItem: tracker === 'shots' ? 'shot' : 'asset',
    status: film ? {} : { cbb: 'Polish', final: 'Approved', omit: 'Cut' },
  }
}
