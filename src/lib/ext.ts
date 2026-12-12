import { isSameDay, parseISO } from 'date-fns'
import { useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useStore } from '../store'
import type { ExtEvent } from '../types'
import { nearDays } from './calDrag'
import { HUES } from './theme'
import { dayKey } from './util'

/** Every event from connected calendars, flat. With days, only those near them: a feed holds months, and a view asks about each event on each day. */
export function useExtEvents(from?: Date, to?: Date): ExtEvent[] {
  const all = useStore(useShallow((s) => s.connections.flatMap((c) => {
    const evs = s.ext[c.id]?.events ?? []
    return c.hidden?.length ? evs.filter((e) => !e.cal || !c.hidden!.includes(e.cal)) : evs
  })))
  const lo = from?.getTime()
  const hi = to?.getTime()
  return useMemo(() => (lo !== undefined && hi !== undefined ? nearDays(all, lo, hi) : all), [all, lo, hi])
}

/** Color for a connected calendar's events. */
export function useConnHue() {
  const conns = useStore((s) => s.connections)
  return (connId: string) => HUES[conns.find((c) => c.id === connId)?.tape ?? 'blue']
}

export function onDay(e: ExtEvent, day: Date) {
  if (!e.allDay) return isSameDay(parseISO(e.start), day)
  const k = dayKey(day)
  return dayKey(parseISO(e.start)) <= k && k < dayKey(parseISO(e.end))
}

/** Side-by-side columns for overlapping blocks in one day. */
export function layoutLanes(items: { id: string; start: number; end: number }[]) {
  const out = new Map<string, { lane: number; lanes: number }>()
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end)
  let cluster: { id: string; end: number; lane: number }[] = []
  let clusterEnd = -Infinity
  const flush = () => {
    const lanes = cluster.reduce((m, c) => Math.max(m, c.lane + 1), 1)
    for (const c of cluster) out.set(c.id, { lane: c.lane, lanes })
    cluster = []
  }
  for (const it of sorted) {
    if (it.start >= clusterEnd) {
      flush()
      clusterEnd = -Infinity
    }
    const taken = new Set(cluster.filter((c) => c.end > it.start).map((c) => c.lane))
    let lane = 0
    while (taken.has(lane)) lane++
    cluster.push({ id: it.id, end: it.end, lane })
    clusterEnd = Math.max(clusterEnd, it.end)
  }
  flush()
  return out
}

export const laneStyle = (l?: { lane: number; lanes: number }) =>
  l && l.lanes > 1 ? { left: `calc(${(l.lane / l.lanes) * 100}% + 2px)`, width: `calc(${100 / l.lanes}% - 4px)`, right: 'auto' } : {}
