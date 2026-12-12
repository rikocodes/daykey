import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { useShallow } from 'zustand/react/shallow'
import { EASE_IN, EASE_OUT } from '../lib/theme'
import { useStore } from '../store'
import { guideCard, guideNow } from '../lib/guide'
import { providerById } from '../lib/connections'
import { useWorkspace } from '../lib/workspace'
import type { GuideStep } from '../types'
import { Kbd, Button } from './ui'

/** How long a finished step shows its tick, the same beat a finished task gets. */
const HOLD = 700

// Narrower than this, the calendar hides Unscheduled. In step with the narrow windows rule in app.css.
const wide = window.matchMedia('(min-width: 1241px)')
const onWide = (cb: () => void) => {
  wide.addEventListener('change', cb)
  return () => wide.removeEventListener('change', cb)
}

/** The getting started guide as the workspace sees it: the card's content, and the control to ring. Null when it isn't running. */
export function useGuide() {
  const { modules, vocab, role } = useWorkspace()
  const guide = useStore((s) => s.guide)
  const tray = useSyncExternalStore(onWide, () => wide.matches)
  const covered = useStore((s) => !!s.guide && (s.paletteOpen || s.quickAddOpen || !!s.settings))
  const ctx = useStore(useShallow((s) => {
    const t = s.tasks.filter((x) => !x.done && !x.source).at(-1)
    return {
      view: s.view,
      timerOn: !!s.timer,
      hasProject: s.shows.some((x) => !x.archived),
      hasCalendar: s.connections.some((c) => providerById(c.provider).group === 'calendar'),
      hasTask: !!t, date: t?.date ?? null, time: t?.time ?? null,
    }
  }))

  const now = guide ? guideNow(guide, modules) : null
  const next = now?.step ?? null
  const [shown, setShown] = useState<GuideStep | null>(next)
  // A step just finished stays up with its tick. It waits for whatever covers the sidebar to close, so the tick is seen.
  const holding = !!guide && shown !== null && shown !== next && guide.done.includes(shown)
  useEffect(() => {
    if (shown === next) return
    if (!holding) { setShown(next); return }
    if (covered) return
    const t = window.setTimeout(() => setShown(next), HOLD)
    return () => window.clearTimeout(t)
  }, [shown, next, holding, covered])

  if (!now) return null
  const step = holding ? shown : next
  const card = guideCard(step, {
    ...ctx, tray, industry: role.industry, modules, project: vocab.project, trackerLabel: vocab.tracker, item: vocab.newItem,
    task: ctx.hasTask ? { date: ctx.date, time: ctx.time } : null,
  })
  return {
    step, card, holding,
    ring: holding ? null : card.ring,
    count: step ? `${holding && next ? now.at - 1 : now.at} of ${now.total}` : 'Done',
    release: () => setShown(next),
  }
}

export function GuideCard({ g, onAddShow }: { g: NonNullable<ReturnType<typeof useGuide>>; onAddShow: () => void }) {
  const set = useStore((s) => s.set)
  const go = useStore((s) => s.go)
  const skipGuideStep = useStore((s) => s.skipGuideStep)
  const hideGuide = useStore((s) => s.hideGuide)
  const closeRef = useRef<HTMLButtonElement>(null)
  const skipped = useRef(false)
  const { step, card, holding } = g

  // Skipping the last step takes the Skip button away, so focus moves to what is left.
  useEffect(() => {
    if (!step && skipped.current) closeRef.current?.focus()
  }, [step])

  const focusNew = () => document.querySelector<HTMLElement>('.new-btn')?.focus({ preventScroll: true })

  const act = () => {
    const run = card.action!.run
    if (run === 'new') set({ quickAddOpen: true })
    else if (run === 'project') onAddShow()
    else if (run === 'search') set({ paletteOpen: true })
    else if (run === 'apps') { hideGuide(true); set({ settings: 'apps' }) }
    else go(run)
  }

  const skip = () => {
    if (holding) return g.release()
    skipped.current = true
    skipGuideStep(step!)
    if (!useStore.getState().guide) focusNew()
  }

  return (
    <motion.section
      className="guide"
      aria-label="Getting started"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.24, ease: EASE_OUT } }}
      exit={{ opacity: 0, transition: { duration: 0.1, ease: EASE_IN } }}
    >
      <header className="guide-head">
        <span className="guide-count num">{g.count}</span>
        <AnimatePresence>{(holding || !step) && <Tick />}</AnimatePresence>
        <button ref={closeRef} className="guide-link" onClick={() => { hideGuide(!step); focusNew() }}>{step ? 'Hide' : 'Close'}</button>
      </header>
      <div className="guide-stage" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={step ?? 'end'}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.2, ease: EASE_OUT } }}
            exit={{ opacity: 0, transition: { duration: 0.1, ease: EASE_IN } }}
          >
            <h2 className="guide-title">{card.title}</h2>
            <p className="guide-body">{card.body}</p>
          </motion.div>
        </AnimatePresence>
      </div>
      {(card.action || step) && (
        <footer className="guide-foot">
          {card.action && (
            <Button size="sm" onClick={holding ? g.release : act}>
              {card.action.label}{card.action.keys && <Kbd>{card.action.keys}</Kbd>}
            </Button>
          )}
          {step && <button className="guide-link" onClick={skip}>Skip</button>}
        </footer>
      )}
    </motion.section>
  )
}

/** The app's completion check, without the button. */
function Tick() {
  return (
    <motion.svg viewBox="0 0 16 16" width="14" height="14" role="img" aria-label="Done" exit={{ opacity: 0, transition: { duration: 0.1 } }}>
      <motion.circle cx="8" cy="8" r="7" fill="var(--accent)" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }} />
      <motion.path
        d="M4.8 8.3 7 10.4 11.2 5.8" fill="none" stroke="var(--bg)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
        initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.22, ease: EASE_OUT }}
      />
    </motion.svg>
  )
}
