import { LogoMark } from './Logo'
import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, Boxes, CalendarDays, Clapperboard, Cpu, ListTodo, NotebookPen, Sun, Timer } from 'lucide-react'
import { useStore } from '../store'
import { defaultModules, INDUSTRY_LABEL, roleById, ROLES, vocabFor, type Industry, type Modules, type WorkMode } from '../lib/roles'
import { EASE_IN, EASE_OUT, HUES, HUE_NAMES } from '../lib/theme'
import type { TapeColor } from '../types'
import { ModulesEditor } from './Modules'
import { Avatar, AvatarPicker } from './Profile'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Button } from './ui'

const STEPS = ['You', 'Role', 'Tools', 'First project'] as const

const MODES: { id: WorkMode; title: string; body: string }[] = [
  { id: 'freelance', title: 'Freelance', body: 'Several clients, day rates, invoices' },
  { id: 'studio', title: 'Studio', body: 'One employer, no rates to track' },
  { id: 'both', title: 'Both', body: 'Staff job plus freelance on the side' },
]

export function Onboarding() {
  const setProfile = useStore((s) => s.setProfile)
  const addShow = useStore((s) => s.addShow)
  const startGuide = useStore((s) => s.startGuide)

  const [step, setStep] = useState(0)
  const [dir, setDir] = useState(1)
  const [name, setName] = useState('')
  const [avatar, setAvatar] = useState<string | undefined>()
  const [roleId, setRoleId] = useState<string | null>(null)
  const [mode, setMode] = useState<WorkMode>('freelance')
  const [override, setOverride] = useState<Modules | null>(null)
  const [project, setProject] = useState({ name: '', client: '', tape: 'blue' as TapeColor, dayRate: 400, currency: 'EUR' })

  const role = roleById(roleId ?? undefined)
  const modules = override ?? defaultModules(role, mode)
  const vocab = vocabFor(role.industry, modules.tracker === 'none' ? 'assets' : modules.tracker)
  const canNext = step === 0 ? name.trim().length > 0 : step === 1 ? !!roleId : true

  const go = (to: number) => {
    setDir(to > step ? 1 : -1)
    setStep(to)
  }

  const finish = (withProject: boolean) => {
    setProfile({ name: name.trim(), roleId: role.id, workMode: mode, modules, avatar, createdAt: new Date().toISOString() })
    if (withProject && project.name.trim()) {
      addShow({ name: project.name.trim(), client: project.client.trim(), tape: project.tape, dayRate: modules.billing ? project.dayRate : 0, currency: project.currency, hoursPerDay: 8 })
    }
    startGuide()
  }

  const skipAll = () => {
    const r = roleById('generalist')
    setProfile({ name: name.trim(), roleId: r.id, workMode: 'both', modules: defaultModules(r, 'both'), avatar, createdAt: new Date().toISOString() })
    startGuide()
  }

  const groups = useMemo(() => (['film', 'games', 'other'] as Industry[]).map((g) => [g, ROLES.filter((r) => r.industry === g)] as const), [])

  return (
    <motion.div className="onboarding" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.3, ease: EASE_OUT } }} exit={{ opacity: 0, transition: { duration: 0.14, ease: EASE_IN } }}>
      <div className="titlebar drag onb-titlebar">
        <span className="wordmark"><LogoMark size={15} />Daykey</span>
      </div>

      <div className="onb-body">
        <section className="onb-main">
          <header className="onb-head">
            {step > 0 ? (
              <Button variant="quiet" size="sm" className="onb-back" onClick={() => go(step - 1)}><ArrowLeft size={14} /> Back</Button>
            ) : <span />}
            <ol className="onb-steps" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
              {STEPS.map((s, i) => (
                <li key={s} className={i < step ? 'done' : i === step ? 'now' : ''} aria-current={i === step ? 'step' : undefined}>
                  <span className="onb-step-bar" />
                  <span className="onb-step-label">{s}</span>
                </li>
              ))}
            </ol>
            <Button variant="quiet" size="sm" onClick={skipAll}>Skip setup</Button>
          </header>

          <div className="onb-stage">
            <AnimatePresence mode="wait" initial={false} custom={dir}>
              <motion.form
                key={step}
                className="onb-step"
                custom={dir}
                initial={{ opacity: 0, x: 16 * dir }}
                animate={{ opacity: 1, x: 0, transition: { duration: 0.24, ease: EASE_OUT } }}
                exit={{ opacity: 0, x: -8 * dir, transition: { duration: 0.1, ease: EASE_IN } }}
                onSubmit={(e) => {
                  e.preventDefault()
                  if (!canNext) return
                  if (step < STEPS.length - 1) go(step + 1)
                  else finish(true)
                }}
              >
                {step === 0 && (
                  <>
                    <h1 className="onb-title">Set up your planner</h1>
                    <p className="onb-lede">Daykey plans your day around the work you actually do: tasks, calendar and notes, plus shots, assets, renders and billable time when your role needs them. Three questions, about a minute.</p>
                    <label className="field onb-field">
                      <span>Your name</span>
                      <Input autoFocus className="input input-lg" value={name} onChange={(e) => setName(e.target.value)} placeholder="Sam Okafor" autoComplete="given-name" />
                      <small className="field-help">Shown in your sidebar. Everything you enter stays on this computer.</small>
                    </label>
                    <div className="field onb-field">
                      <span>Photo <span className="optional">optional</span></span>
                      <AvatarPicker name={name} value={avatar} onChange={setAvatar} size={56} />
                    </div>
                  </>
                )}

                {step === 1 && (
                  <>
                    <h1 className="onb-title">What do you do{name.trim() ? `, ${name.trim().split(' ')[0]}` : ''}?</h1>
                    <p className="onb-lede">Daykey shows the tools your role uses and hides the rest. You can change this any time from your profile.</p>
                    <div className="role-groups" role="radiogroup" aria-label="Your role">
                      {groups.map(([g, roles]) => (
                        <fieldset key={g} className="role-group">
                          <legend>{INDUSTRY_LABEL[g]}</legend>
                          <div className="role-grid">
                            {roles.map((r) => (
                              <label key={r.id} className={`role-card ${roleId === r.id ? 'on' : ''}`}>
                                <input type="radio" name="role" value={r.id} checked={roleId === r.id} onChange={() => { setRoleId(r.id); setOverride(null) }} />
                                <span className="role-label">{r.label}</span>
                                <span className="role-line">{r.line}</span>
                              </label>
                            ))}
                          </div>
                        </fieldset>
                      ))}
                    </div>
                  </>
                )}

                {step === 2 && (
                  <>
                    <h1 className="onb-title">How do you work?</h1>
                    <p className="onb-lede">This decides whether Daykey tracks day rates. The tools below are picked for your role. Switch any of them on or off.</p>
                    <div className="mode-grid" role="radiogroup" aria-label="How you work">
                      {MODES.map((m) => (
                        <label key={m.id} className={`role-card ${mode === m.id ? 'on' : ''}`}>
                          <input type="radio" name="mode" value={m.id} checked={mode === m.id} onChange={() => { setMode(m.id); if (override) setOverride({ ...override, billing: m.id !== 'studio' && override.time }) }} />
                          <span className="role-label">{m.title}</span>
                          <span className="role-line">{m.body}</span>
                        </label>
                      ))}
                    </div>
                    <h2 className="onb-sub">Tools</h2>
                    <ModulesEditor value={modules} onChange={setOverride} role={role} film={role.industry === 'film'} />
                  </>
                )}

                {step === 3 && (
                  <>
                    <h1 className="onb-title">Add your first {vocab.project.toLowerCase()}</h1>
                    <p className="onb-lede">{vocab.projects} color-code your tasks{modules.tracker !== 'none' ? `, ${vocab.newItem}s` : ''}{modules.time ? ' and hours' : ''} so you can filter your whole day to one of them.</p>
                    <label className="field onb-field">
                      <span>{vocab.project} name</span>
                      <Input autoFocus className="input input-lg" value={project.name} onChange={(e) => setProject({ ...project, name: e.target.value })} placeholder={role.industry === 'games' ? 'Project Ember' : 'Northlight'} />
                    </label>
                    <label className="field onb-field">
                      <span>{role.industry === 'games' ? 'Studio' : 'Client or studio'} <em className="optional">optional</em></span>
                      <Input className="input" value={project.client} onChange={(e) => setProject({ ...project, client: e.target.value })} />
                    </label>
                    <div className="field onb-field">
                      <span>Color</span>
                      <div className="swatches" role="radiogroup" aria-label="Color">
                        {(Object.keys(HUES) as TapeColor[]).map((c) => (
                          <button type="button" key={c} role="radio" aria-checked={project.tape === c} aria-label={HUE_NAMES[c]} className={`swatch ${project.tape === c ? 'on' : ''}`} style={{ background: HUES[c] }} onClick={() => setProject({ ...project, tape: c })} />
                        ))}
                      </div>
                    </div>
                    {modules.billing && (
                      <div className="field-row onb-field">
                        <label className="field"><span>Day rate</span><Input className="input mono" type="number" min={0} value={project.dayRate} onChange={(e) => setProject({ ...project, dayRate: +e.target.value })} /></label>
                        <label className="field"><span>Currency</span>
                          <NativeSelect className="select" value={project.currency} onChange={(e) => setProject({ ...project, currency: e.target.value })}>
                            {['EUR', 'USD', 'GBP', 'CAD', 'AUD', 'INR', 'MAD', 'JPY'].map((c) => <NativeSelectOption key={c}>{c}</NativeSelectOption>)}
                          </NativeSelect>
                        </label>
                      </div>
                    )}
                  </>
                )}

                <div className="onb-actions">
                  {step === STEPS.length - 1 ? (
                    <>
                      <Button variant="quiet" type="button" onClick={() => finish(false)}>Skip for now</Button>
                      <Button variant="primary" type="submit" disabled={!project.name.trim()}>Open my workspace</Button>
                    </>
                  ) : (
                    <Button variant="primary" type="submit" disabled={!canNext}>Continue</Button>
                  )}
                </div>
              </motion.form>
            </AnimatePresence>
          </div>
        </section>

        <WorkspacePreview name={name} avatar={avatar} roleLabel={roleId ? role.label : ''} modules={modules} trackerLabel={vocab.tracker} projectsLabel={vocab.projects} project={step === 3 ? project : null} />
      </div>
    </motion.div>
  )
}

/** A live miniature of the sidebar: it changes as you answer, so the setup shows its effect. */
function WorkspacePreview({ name, avatar, roleLabel, modules, trackerLabel, projectsLabel, project }: {
  name: string; avatar?: string; roleLabel: string; modules: Modules; trackerLabel: string; projectsLabel: string
  project: { name: string; tape: TapeColor } | null
}) {
  const items = [
    { id: 'today', label: 'Today', icon: Sun, on: true },
    { id: 'calendar', label: 'Calendar', icon: CalendarDays, on: true },
    { id: 'tasks', label: 'Tasks', icon: ListTodo, on: true },
    { id: 'shots', label: trackerLabel, icon: modules.tracker === 'shots' ? Clapperboard : Boxes, on: modules.tracker !== 'none' },
    { id: 'renders', label: 'Render queue', icon: Cpu, on: modules.renders },
    { id: 'time', label: modules.billing ? 'Time & billing' : 'Time', icon: Timer, on: modules.time },
    { id: 'notes', label: 'Notes', icon: NotebookPen, on: true },
  ]
  return (
    <aside className="onb-preview" aria-label="Preview of your sidebar">
      <p className="onb-preview-cap">Your sidebar</p>
      <div className="mini-rail">
        <div className="mini-new">New</div>
        <ul className="mini-nav">
          <AnimatePresence initial={false}>
            {items.filter((i) => i.on).map((i) => (
              <motion.li
                key={i.id}
                layout="position"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 32, transition: { duration: 0.22, ease: EASE_OUT } }}
                exit={{ opacity: 0, height: 0, transition: { duration: 0.12, ease: EASE_IN } }}
                className={i.id === 'today' ? 'on' : ''}
              >
                <i.icon size={15} strokeWidth={1.75} />
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.span key={i.label} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}>{i.label}</motion.span>
                </AnimatePresence>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
        <p className="mini-heading">{projectsLabel}</p>
        {project?.name.trim() ? (
          <div className="mini-show"><span className="dot" style={{ width: 8, height: 8, background: HUES[project.tape] }} />{project.name}</div>
        ) : (
          <div className="mini-show empty">None yet</div>
        )}
        <div className="mini-profile">
          <Avatar name={name} src={avatar} />
          <span className="mini-profile-text">
            <span className="mini-name">{name.trim() || 'Your name'}</span>
            <span className="mini-role">{roleLabel || 'Your role'}</span>
          </span>
        </div>
      </div>
    </aside>
  )
}
