import { useEffect, useRef, useState, type ReactNode } from 'react'
import { resizeBlock } from '../lib/calDrag'

type Span = { start: number; end: number }
type Edge = 'start' | 'end'

/**
 * The top and bottom edges of a calendar box, as drag handles. `live` is the snapped span while an edge moves;
 * nothing is saved until release, and Escape puts it back.
 */
export function useBlockResize(span: Span, edges: Edge[], save: (next: Span) => void): { live: Span | null; handles: ReactNode } {
  const [live, setLive] = useState<Span | null>(null)
  const drag = useRef<{ edge: Edge; y: number; from: Span; col: HTMLElement; top: number; next: Span | null } | null>(null)

  const stop = () => {
    drag.current = null
    setLive(null)
    document.body.classList.remove('resizing')
  }

  useEffect(() => {
    if (!live) return
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      stop()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [live])
  // The box can go away mid-drag, when a sync removes it.
  useEffect(() => () => document.body.classList.remove('resizing'), [])

  const handle = (edge: Edge) => (
    <span
      key={edge}
      className={`cal-edge ${edge}`}
      aria-hidden
      // Keeps the box's own drag and drop from starting.
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.stopPropagation()
        const col = e.currentTarget.closest('.day-col') as HTMLElement
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { edge, y: e.clientY, from: span, col, top: col.getBoundingClientRect().top, next: null }
        document.body.classList.add('resizing')
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d) return
        // Measured against the column, so scrolling while dragging counts too.
        const dy = e.clientY - d.y - (d.col.getBoundingClientRect().top - d.top)
        if (!d.next && Math.abs(dy) < 3) return
        const next = resizeBlock(d.edge, d.from.start, d.from.end, dy)
        if (d.next && d.next.start === next.start && d.next.end === next.end) return
        d.next = next
        setLive(next)
      }}
      onPointerUp={() => {
        const d = drag.current
        stop()
        if (d?.next && (d.next.start !== d.from.start || d.next.end !== d.from.end)) save(d.next)
      }}
      onPointerCancel={stop}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    />
  )
  return { live, handles: edges.map(handle) }
}
