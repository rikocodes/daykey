import { useEffect, useState, type ReactNode, type ButtonHTMLAttributes } from 'react'
import type React from 'react'
import { motion } from 'motion/react'
import { EASE_OUT, HUES, STATUS } from '../lib/theme'
import type { Show, ShotStatus } from '../types'
import { useStore } from '../store'
import { useShallow } from 'zustand/react/shallow'
import { useWorkspace } from '../lib/workspace'
import { cn } from '@/lib/utils'
import { Button as UiButton } from '@/components/ui/button'
import { Kbd as UiKbd } from '@/components/ui/kbd'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Progress as UiProgress } from '@/components/ui/progress'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'

export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), ms)
    return () => window.clearInterval(t)
  }, [ms])
  return now
}

export const hueOf = (show?: Show | null) => (show ? HUES[show.tape] : '#8b8f98')

export function useShow(id: string | null | undefined) {
  return useStore((s) => (id ? s.shows.find((x) => x.id === id) ?? null : null))
}

export function ShowDot({ show, size = 8 }: { show?: Show | null; size?: number }) {
  return <span className="dot" style={{ width: size, height: size, background: hueOf(show) }} aria-hidden />
}

export function ShowChip({ showId, onClick }: { showId: string | null; onClick?: () => void }) {
  const show = useShow(showId)
  if (!show) return null
  const c = hueOf(show)
  return (
    <span className="chip" style={{ color: c, background: `color-mix(in srgb, ${c} 13%, transparent)` }} onClick={onClick}>
      {show.name}
    </span>
  )
}

export function StatusPill({ status }: { status: ShotStatus }) {
  const s = STATUS[status]
  const label = useWorkspace().statusLabel(status)
  return (
    <span className={`status ${status === 'omit' ? 'is-omit' : ''}`} style={{ color: s.color }}>
      <span className="status-dot" style={{ background: s.color }} />
      {label}
    </span>
  )
}

/** Things-style check: the circle fills and the tick draws in. */
export function Check({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <button
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      className={`check ${checked ? 'on' : ''}`}
      onClick={(e) => {
        e.stopPropagation()
        onChange()
      }}
    >
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden>
        <motion.circle
          cx="8" cy="8" r="7"
          initial={false}
          animate={{ fill: checked ? 'var(--accent)' : 'rgba(0,0,0,0)', stroke: checked ? 'var(--accent)' : 'var(--text-3)' }}
          transition={{ duration: 0.15 }}
          strokeWidth="1.5"
        />
        <motion.path
          d="M4.8 8.3 7 10.4 11.2 5.8"
          fill="none"
          stroke="#0f1012"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={false}
          animate={{ pathLength: checked ? 1 : 0, opacity: checked ? 1 : 0 }}
          transition={{ duration: checked ? 0.22 : 0.08, ease: EASE_OUT }}
        />
      </svg>
    </button>
  )
}

type BtnProps = React.ComponentProps<'button'> & { variant?: 'primary' | 'ghost' | 'quiet' | 'danger'; size?: 'sm' | 'md' }
// Daykey's control metrics (DESIGN.md), so swapping in shadcn moves nothing on screen.
const DENSITY = {
  sm: 'h-7 gap-1.5 px-2.5 has-[>svg]:px-2.5 text-[12.5px]',
  md: 'h-[34px] gap-1.5 px-3.5 has-[>svg]:px-3.5 text-[13.5px]',
}
const VARIANT = { primary: 'default', ghost: 'outline', quiet: 'ghost', danger: 'destructive' } as const
export function Button({ variant = 'ghost', size = 'md', className = '', ...p }: BtnProps) {
  // `btn` stays as a hook for the few layout rules in app.css that place a button.
  return <UiButton {...p} variant={VARIANT[variant]} size={size === 'sm' ? 'sm' : 'default'} className={cn('btn', DENSITY[size], variant === 'quiet' && 'text-(--text-2)', variant === 'ghost' && 'dark:bg-(--raised) dark:hover:bg-(--raised-2)', className)} />
}

export function IconButton({ label, children, className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <UiButton {...p} variant="ghost" size="icon-sm" aria-label={label} title={label} className={cn('icon-btn size-7 text-muted-foreground', className)}>
      {children}
    </UiButton>
  )
}

export function Kbd({ children }: { children: ReactNode }) {
  return <UiKbd className="kbd">{children}</UiKbd>
}

export function Empty({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <p className="empty-title">{title}</p>
      <p className="empty-body">{body}</p>
      {action}
    </div>
  )
}

export function ViewHeader({ title, meta, children }: { title: string; meta?: ReactNode; children?: ReactNode }) {
  return (
    <header className="view-header drag">
      <div className="view-title">
        <h1>{title}</h1>
        {meta && <span className="view-meta">{meta}</span>}
      </div>
      <div className="view-actions no-drag">{children}</div>
    </header>
  )
}

export function ShowSelect({ value, onChange, allowNone = true, noneLabel = 'No show' }: { value: string | null; onChange: (v: string | null) => void; allowNone?: boolean; noneLabel?: string }) {
  const shows = useStore(useShallow((s) => s.shows.filter((x) => !x.archived)))
  return (
    <NativeSelect className="select" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      {allowNone && <NativeSelectOption value="">{noneLabel}</NativeSelectOption>}
      {shows.map((s) => (
        <NativeSelectOption key={s.id} value={s.id}>{s.name}</NativeSelectOption>
      ))}
    </NativeSelect>
  )
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <Tabs className="seg" value={value} onValueChange={(v) => onChange(v as T)}>
      <TabsList className="group-data-[orientation=horizontal]/tabs:h-[30px] p-0.5 border border-[var(--line)]">
        {options.map((o) => (
          <TabsTrigger key={o.value} value={o.value} className="px-3 text-[12.5px] data-[state=active]:bg-secondary">
            {o.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}

/** Up/Down (and j/k) move focus between sibling rows marked data-row inside a data-rows container. */
export function rowNav(e: React.KeyboardEvent<HTMLElement>) {
  const k = e.key
  if (!['ArrowDown', 'ArrowUp', 'j', 'k'].includes(k)) return false
  if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'TEXTAREA') return false
  const box = e.currentTarget.closest('[data-rows]')
  if (!box) return false
  const rows = Array.from(box.querySelectorAll<HTMLElement>('[data-row]'))
  const i = rows.indexOf(e.currentTarget)
  const next = rows[k === 'ArrowDown' || k === 'j' ? i + 1 : i - 1]
  if (next) {
    e.preventDefault()
    next.focus()
  }
  return true
}

export function Progress({ pct, color = 'var(--text-2)' }: { pct: number; color?: string }) {
  return (
    <UiProgress
      value={Math.min(100, Math.round(pct * 100))}
      className="h-1 bg-secondary *:data-[slot=progress-indicator]:bg-(--bar)"
      style={{ '--bar': color } as React.CSSProperties}
    />
  )
}

/** A shadcn Dialog that is open while it is mounted: closing unmounts it, as the overlays here always have. */
export function Modal({ label, onClose, className, children, ...p }: React.ComponentProps<typeof DialogContent> & { label: string; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        {...p}
        showCloseButton={false}
        aria-describedby={undefined}
        className={cn('sm:max-w-[calc(100vw-48px)]', className)}
        // A field with autoFocus keeps focus; otherwise the dialog takes it, not its first button.
        onOpenAutoFocus={(e) => { e.preventDefault(); const el = e.currentTarget as HTMLElement; if (!el.contains(document.activeElement)) el.focus() }}
        // The toast's Undo sits above a dialog; pressing it is not a click outside.
        onInteractOutside={(e) => { if ((e.target as Element | null)?.closest?.('.toast-region')) e.preventDefault() }}
      >
        <DialogTitle className="sr-only">{label}</DialogTitle>
        {children}
      </DialogContent>
    </Dialog>
  )
}
