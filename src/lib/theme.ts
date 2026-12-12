import type { EventKind, RenderStatus, ShotStatus, TapeColor } from '../types'

/**
 * Show hues live on angles the status set doesn't use (status: red 0°, orange 18°, amber 45°,
 * green 145°, blue 215°), so a show chip never reads as a status. Keys are storage ids.
 */
export const HUES: Record<TapeColor, string> = {
  yellow: '#a9c25d', // lime 80°
  orange: '#e07aa8', // pink 330°
  blue: '#4cb8ad', // teal 172°
  white: '#b8bcc6', // silver
  green: '#5ab9d9', // cyan 195°
  red: '#c77ee0', // magenta 285°
  pink: '#c9b08f', // sand, low chroma
  violet: '#9a8cf2', // violet 250°
}

export const HUE_NAMES: Record<TapeColor, string> = {
  yellow: 'Lime', orange: 'Pink', blue: 'Teal', white: 'Silver', green: 'Cyan', red: 'Magenta', pink: 'Sand', violet: 'Violet',
}

export const STATUS: Record<ShotStatus, { label: string; color: string; short: string }> = {
  notStarted: { label: 'Not started', short: 'Not started', color: '#8b8f98' },
  wip: { label: 'In progress', short: 'WIP', color: '#e5b84b' },
  review: { label: 'Pending review', short: 'Review', color: '#6aa7ff' },
  cbb: { label: 'Could be better', short: 'CBB', color: '#e8875a' },
  final: { label: 'Final', short: 'Final', color: '#5fbf85' },
  hold: { label: 'On hold', short: 'On hold', color: '#8f8b80' },
  omit: { label: 'Omitted', short: 'Omit', color: '#c26a6a' },
}
export const STATUS_ORDER: ShotStatus[] = ['notStarted', 'wip', 'review', 'cbb', 'final', 'hold', 'omit']

export const RENDER_STATUS: Record<RenderStatus, { label: string; color: string }> = {
  queued: { label: 'Queued', color: '#8b8f98' },
  rendering: { label: 'Rendering', color: '#a3a6ad' },
  paused: { label: 'Paused', color: '#e5b84b' },
  done: { label: 'Finished', color: '#5fbf85' },
  failed: { label: 'Failed', color: '#ef7d7d' },
  cancelled: { label: 'Cancelled', color: '#8b8f98' },
}

export const EVENT_KIND: Record<EventKind, string> = {
  meeting: 'Meeting',
  dailies: 'Dailies',
  review: 'Client review',
  delivery: 'Delivery',
}

export const TASK_TYPES = ['Modeling', 'Texturing', 'Lookdev', 'Rigging', 'Layout', 'Animation', 'FX', 'Lighting', 'Comp', 'Roto', 'Matchmove', 'Paint', 'Grade']

export const PRIORITY = ['None', 'Low', 'Medium', 'High'] as const

/** Entering, and leaving at about half the time. */
export const EASE_OUT = [0.16, 1, 0.3, 1] as const
export const EASE_IN = [0.7, 0, 0.84, 0] as const
