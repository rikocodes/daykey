import { siGooglecalendar, siGoogledrive, siIcloud, siJira, siKitsu, siLinear, siMega, siTodoist } from 'simple-icons'
import { CalendarDays, ListChecks, Mail, type LucideIcon } from 'lucide-react'
import type { ProviderId } from '../types'

/** App-icon look: the brand's own logo on its own color. Paths come from Simple Icons (CC0). */
interface Brand {
  bg: string
  fg: string
  path?: string
  /** Fallback glyph where no official logo is openly licensed (Outlook, ftrack) or the app is generic. */
  icon?: LucideIcon
  border?: boolean
}

const BRANDS: Record<ProviderId, Brand> = {
  gcal: { bg: '#f1f3f4', fg: `#${siGooglecalendar.hex}`, path: siGooglecalendar.path },
  google: { bg: '#f1f3f4', fg: `#${siGooglecalendar.hex}`, path: siGooglecalendar.path },
  icloud: { bg: `#${siIcloud.hex}`, fg: '#ffffff', path: siIcloud.path },
  todoist: { bg: `#${siTodoist.hex}`, fg: '#ffffff', path: siTodoist.path },
  linear: { bg: `#${siLinear.hex}`, fg: '#ffffff', path: siLinear.path },
  jira: { bg: `#${siJira.hex}`, fg: '#ffffff', path: siJira.path },
  kitsu: { bg: `#${siKitsu.hex}`, fg: '#ffffff', path: siKitsu.path },
  gdrive: { bg: '#f1f3f4', fg: `#${siGoogledrive.hex}`, path: siGoogledrive.path },
  mega: { bg: `#${siMega.hex}`, fg: '#ffffff', path: siMega.path },
  outlook: { bg: '#0078d4', fg: '#ffffff', icon: Mail },
  ics: { bg: 'var(--raised-2)', fg: 'var(--text-2)', icon: CalendarDays, border: true },
  ftrack: { bg: 'var(--raised-2)', fg: 'var(--text-2)', icon: ListChecks, border: true },
}

export function BrandIcon({ id, size = 32 }: { id: ProviderId; size?: number }) {
  const b = BRANDS[id]
  const glyph = Math.round(size * 0.56)
  return (
    <span
      className={`brand-icon ${b.border ? 'bordered' : ''}`}
      style={{ width: size, height: size, background: b.bg, color: b.fg, borderRadius: Math.round(size * 0.25) }}
      aria-hidden
    >
      {b.path ? (
        <svg viewBox="0 0 24 24" width={glyph} height={glyph} fill="currentColor"><path d={b.path} /></svg>
      ) : b.icon ? (
        <b.icon size={glyph} strokeWidth={1.75} />
      ) : null}
    </span>
  )
}
