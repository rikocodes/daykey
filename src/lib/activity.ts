import type { ActivityBlock, Shot, Show, TimeEntry } from '../types'
import { uid } from './util'

export interface Sample {
  app: string
  title: string
  /** Epoch milliseconds. */
  at: number
}

export const SAMPLE_SEC = 15
/** Shorter breaks than this stay inside one block. */
const GAP_MS = 3 * 60000
/** Blocks shorter than this aren't worth showing. */
export const MIN_BLOCK_MIN = 5
const KEEP_MS = 14 * 86400000

const APPS: [RegExp, string][] = [
  [/^blender/i, 'Blender'], [/^maya/i, 'Maya'], [/^h(oudini|indie|escape|apprentice|master)/i, 'Houdini'], [/^nuke/i, 'Nuke'], [/^(unrealeditor|ue4editor)/i, 'Unreal'],
  [/^unity$/i, 'Unity'], [/^resolve/i, 'Resolve'], [/^afterfx/i, 'After Effects'], [/^3dsmax/i, '3ds Max'], [/^cinema 4d/i, 'Cinema 4D'],
  [/substance.*painter/i, 'Substance Painter'], [/substance.*designer/i, 'Substance Designer'], [/^zbrush/i, 'ZBrush'], [/^photoshop/i, 'Photoshop'], [/^(toolbag|marmoset)/i, 'Marmoset'],
]

export const appName = (proc: string) => APPS.find(([re]) => re.test(proc))?.[1] ?? proc

/** Drop the unsaved marker so saving a file doesn't split the block. */
export const cleanTitle = (t: string) => t.replace(/^\s*\*\s*/, '').replace(/\s*\*(?=\s|\]|$)/g, '').trim().slice(0, 200)

/** A shot code in the window title names the shot; failing that, a project name does. */
export function matchTitle(title: string, shots: Shot[], shows: Show[]): { showId: string | null; shotId: string | null } {
  const norm = (s: string) => s.toLowerCase().replace(/[\s_.-]+/g, '')
  const t = norm(title)
  const shot = [...shots].filter((s) => norm(s.code).length >= 4 && s.status !== 'omit').sort((a, b) => b.code.length - a.code.length).find((s) => t.includes(norm(s.code)))
  if (shot) return { shotId: shot.id, showId: shot.showId }
  const show = [...shows].filter((s) => !s.archived && norm(s.name).length >= 3).sort((a, b) => b.name.length - a.name.length).find((s) => t.includes(norm(s.name)))
  return { shotId: null, showId: show?.id ?? null }
}

export function addSample(blocks: ActivityBlock[], sample: Sample, shots: Shot[], shows: Show[]): ActivityBlock[] {
  const app = appName(sample.app)
  const title = cleanTitle(sample.title)
  const end = new Date(sample.at).toISOString()
  const kept = blocks.filter((b) => sample.at - Date.parse(b.end) < KEEP_MS)
  for (let i = kept.length - 1; i >= 0; i--) {
    const b = kept[i]
    if (sample.at - Date.parse(b.end) > GAP_MS) break
    if (b.app === app && b.title === title && b.state === 'new') {
      // Moved to the end, so the list stays ordered by when each block was last seen.
      return [...kept.slice(0, i), ...kept.slice(i + 1), { ...b, end }]
    }
  }
  return [...kept, { id: uid(), app, title, ...matchTitle(title, shots, shows), start: new Date(sample.at - SAMPLE_SEC * 1000).toISOString(), end, state: 'new' }]
}

export const blockMinutes = (b: ActivityBlock) => Math.round((Date.parse(b.end) - Date.parse(b.start)) / 60000)

/** Whether most of a block is already covered by time you logged. */
export function alreadyLogged(b: ActivityBlock, time: TimeEntry[]): boolean {
  const a = Date.parse(b.start)
  const z = Date.parse(b.end)
  const covered = time.reduce((sum, e) => sum + Math.max(0, Math.min(z, Date.parse(e.end)) - Math.max(a, Date.parse(e.start))), 0)
  return covered > (z - a) / 2
}
