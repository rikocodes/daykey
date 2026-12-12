import { useCallback, useEffect, useId, useState, type FormEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { format, formatDistanceToNowStrict, parseISO } from 'date-fns'
import { ArrowLeft, Check, ExternalLink, HardDrive, Info, Lock,Plug, Radio, RefreshCw, RotateCcw, SlidersHorizontal, Unplug, UserRound, X } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { useStore, type SettingsSection } from '../store'
import { defaultModules, INDUSTRY_LABEL, roleById, ROLES, type Industry, type WorkMode } from '../lib/roles'
import { conn, errorText, fmtBytes, google, GROUP_LABEL, hasDesktop, isCalendar, isStorage, PROVIDERS, providerById, storage, type BackupFile, type Provider, type ProviderGroup } from '../lib/connections'
import { EASE_IN, EASE_OUT, HUES, HUE_NAMES } from '../lib/theme'
import type { Connection, ProviderId, TapeColor } from '../types'
import { ModulesEditor, Switch } from './Modules'
import { BrandIcon } from '../lib/brands'
import { AvatarPicker } from './Profile'
import { LinksPane } from './LinksPane'
import { AboutPane } from './AboutPane'
import { IconButton, Modal, Segmented, ShowSelect, useNow, Button } from './ui'
import { useWorkspace } from '../lib/workspace'
import { isWorkProvider, linkedShow } from '../lib/assigned'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'


const SECTIONS: { id: SettingsSection; label: string; icon: typeof UserRound }[] = [
  { id: 'profile', label: 'Profile', icon: UserRound },
  { id: 'workspace', label: 'Role and tools', icon: SlidersHorizontal },
  { id: 'apps', label: 'Connected apps', icon: Plug },
  { id: 'links', label: 'Render and activity', icon: Radio },
  { id: 'data', label: 'Data', icon: HardDrive },
  { id: 'about', label: 'About', icon: Info },
]

export function SettingsDialog() {
  const section = useStore((s) => s.settings) ?? 'profile'
  const set = useStore((s) => s.set)
  const close = () => set({ settings: null })
  return (
    <Modal label="Settings" onClose={close} className="dialog settings">
        <nav className="settings-nav" aria-label="Settings sections">
          <h2 className="settings-heading">Settings</h2>
          {SECTIONS.map((s) => (
            <button key={s.id} className={`nav-item ${section === s.id ? 'on' : ''}`} aria-current={section === s.id ? 'page' : undefined} onClick={() => set({ settings: s.id })}>
              {section === s.id && <motion.span layoutId="settings-active" className="nav-active" transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }} />}
              <s.icon size={16} strokeWidth={1.75} />
              <span className="nav-label">{s.label}</span>
            </button>
          ))}
        </nav>
        <div className="settings-body">
          <IconButton label="Close settings" className="settings-close" onClick={close}><X size={16} /></IconButton>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={section}
              className="settings-pane"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.18, ease: EASE_OUT } }}
              exit={{ opacity: 0, transition: { duration: 0.07, ease: EASE_IN } }}
            >
              {section === 'profile' && <ProfilePane />}
              {section === 'workspace' && <WorkspacePane />}
              {section === 'apps' && <AppsPane />}
              {section === 'data' && <DataPane />}
              {section === 'links' && <LinksPane />}
              {section === 'about' && <AboutPane />}
            </motion.div>
          </AnimatePresence>
        </div>
    </Modal>
  )
}

function ProfilePane() {
  const profile = useStore((s) => s.profile)
  const setProfile = useStore((s) => s.setProfile)
  // Erasing everything takes the profile away while this dialog is still on its way out.
  if (!profile) return null
  return (
    <>
      <h3 className="settings-title">Profile</h3>
      <p className="settings-lede">How you appear in the sidebar. Nothing here leaves this computer.</p>
      <div className="field">
        <span>Photo</span>
        <AvatarPicker name={profile.name} value={profile.avatar} onChange={(avatar) => setProfile({ ...profile, avatar })} />
      </div>
      <label className="field">
        <span>Name</span>
        <Input className="input" value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} placeholder="Your name" autoComplete="name" />
      </label>
    </>
  )
}

function WorkspacePane() {
  const profile = useStore((s) => s.profile)!
  const setProfile = useStore((s) => s.setProfile)
  const role = roleById(profile.roleId)
  const mode = profile.workMode
  return (
    <>
      <h3 className="settings-title">Role and tools</h3>
      <p className="settings-lede">Daykey shows the tools your role uses. Turning a tool off hides it. Nothing you’ve logged is deleted.</p>
      <label className="field"><span>Role</span>
        <NativeSelect
          className="select"
          value={profile.roleId}
          onChange={(e) => {
            const r = roleById(e.target.value)
            setProfile({ ...profile, roleId: r.id, modules: defaultModules(r, mode) })
          }}
        >
          {(['film', 'games', 'other'] as Industry[]).map((g) => (
            <optgroup key={g} label={INDUSTRY_LABEL[g]}>
              {ROLES.filter((r) => r.industry === g).map((r) => <NativeSelectOption key={r.id} value={r.id}>{r.label}</NativeSelectOption>)}
            </optgroup>
          ))}
        </NativeSelect>
      </label>
      <div className="field">
        <span>How you work</span>
        <Segmented<WorkMode>
          value={mode}
          onChange={(m) => setProfile({ ...profile, workMode: m, modules: { ...profile.modules, billing: m !== 'studio' && profile.modules.time } })}
          options={[{ value: 'freelance', label: 'Freelance' }, { value: 'studio', label: 'Studio' }, { value: 'both', label: 'Both' }]}
        />
      </div>
      <div className="field">
        <span>Tools</span>
        <ModulesEditor value={profile.modules} onChange={(modules) => setProfile({ ...profile, modules })} role={role} film={role.industry === 'film'} />
      </div>
    </>
  )
}

/* ---------- Connected apps ---------- */

const GROUP_ORDER: Record<Industry, ProviderGroup[]> = {
  film: ['calendar', 'pipeline', 'tasks', 'storage'],
  games: ['calendar', 'tasks', 'pipeline', 'storage'],
  other: ['calendar', 'tasks', 'pipeline', 'storage'],
}

function ProviderMark({ id, tape }: { id: ProviderId; tape?: TapeColor }) {
  return (
    <span className="provider-mark" aria-hidden>
      <BrandIcon id={id} />
      {tape && <span className="provider-dot" style={{ background: HUES[tape] }} />}
    </span>
  )
}

function AppsPane() {
  const [adding, setAdding] = useState<ProviderId | null>(null)
  const connections = useStore((s) => s.connections)
  const industry = roleById(useStore((s) => s.profile?.roleId)).industry
  const [oauth, setOauth] = useState(false)
  useEffect(() => {
    google.available().then(setOauth)
  }, [])

  // Two-way Google Calendar is stored as 'gcal' but offered under the Google Calendar row.
  const linked = new Set<ProviderId>(connections.map((c) => (c.provider === 'gcal' ? 'google' : c.provider)))

  if (adding) return <ConnectForm provider={providerById(adding)} onDone={() => setAdding(null)} />

  return (
    <>
      <h3 className="settings-title">Connected apps</h3>
      <p className="settings-lede">Bring your calendars and assigned work into Daykey. {oauth ? 'Google Calendar works both ways; other calendars are read-only.' : 'Calendars are read-only.'} Tasks you finish here are marked done in Todoist and Linear. Google Drive and MEGA hold the files you attach, and your backups.</p>
      {connections.length > 0 && (
        <section className="conn-section" aria-label="Connected">
          <h4 className="conn-group">Connected</h4>
          <div className="conn-list">
            {connections.map((c) => <ConnectedRow key={c.id} c={c} />)}
          </div>
        </section>
      )}
      {GROUP_ORDER[industry].map((g) => (
        <section key={g} className="conn-section" aria-label={GROUP_LABEL[g]}>
          <h4 className="conn-group">{GROUP_LABEL[g]}</h4>
          <div className="conn-list">
            {PROVIDERS.filter((p) => p.group === g && !p.hidden).map((p) => (
              <div key={p.id} className="conn-row">
                <ProviderMark id={p.id} />
                <span className="conn-text">
                  <span className="conn-name">{p.name}</span>
                  <span className="conn-sub">{p.id === 'google' && oauth ? 'Your events, two-way' : p.line}</span>
                </span>
                {linked.has(p.id) ? (
                  <>
                    <span className="conn-linked"><Check size={13} aria-hidden /> Connected</span>
                    <Button variant="quiet" size="sm" onClick={() => setAdding(p.id)} aria-label={`Connect another ${p.name} account`}>Add another</Button>
                  </>
                ) : (
                  <Button size="sm" onClick={() => setAdding(p.id)} aria-label={`Connect ${p.name}`}>Connect</Button>
                )}
              </div>
            ))}
          </div>
        </section>
      ))}
    </>
  )
}

function ConnectedRow({ c }: { c: Connection }) {
  const st = useStore(useShallow((s) => s.ext[c.id]))
  const { syncConnection, removeConnection, updateConnection, linkConnectionShow } = useStore(useShallow((s) => ({ syncConnection: s.syncConnection, removeConnection: s.removeConnection, updateConnection: s.updateConnection, linkConnectionShow: s.linkConnectionShow })))
  const { vocab } = useWorkspace()
  const link = useStore((s) => linkedShow(c, s.shows))
  const shownCals = st?.calendars?.filter((x) => x.selected) ?? []
  const imported = useStore((s) => s.tasks.filter((t) => t.source?.connId === c.id && !t.done).length)
  const [confirm, setConfirm] = useState(false)
  useNow(30000)
  const p = providerById(c.provider)
  const cal = isCalendar(c.provider)
  const cloud = isStorage(c.provider)
  const space = st?.storage
  const status = st?.syncing
    ? 'Syncing…'
    : st?.error
      ? 'Sync failed'
      : st?.syncedAt
        ? `${cloud ? (space?.total ? `${fmtBytes(space.used)} of ${fmtBytes(space.total)} used` : `${fmtBytes(space?.used ?? 0)} used`) : cal ? `${st.events.length} events` : `${imported} open`} · synced ${Date.now() - Date.parse(st.syncedAt) < 60000 ? 'just now' : formatDistanceToNowStrict(new Date(st.syncedAt), { addSuffix: true })}`
        : 'Not synced yet'

  return (
    <div className="conn-item">
      <div className="conn-row">
        <ProviderMark id={c.provider} tape={cal ? c.tape : undefined} />
        <span className="conn-text">
          <span className="conn-name">{c.name}</span>
          <span className="conn-sub">{[p.name, c.account && c.account !== c.name ? c.account : ''].filter(Boolean).join(' · ')}</span>
        </span>
        <span className={`conn-status ${st?.error ? 'err' : ''}`} aria-live="polite">{status}</span>
        <IconButton label={`Sync ${c.name} now`} disabled={st?.syncing} onClick={() => syncConnection(c.id)}>
          <RefreshCw size={15} className={st?.syncing ? 'spin' : ''} />
        </IconButton>
        <IconButton label={`Disconnect ${c.name}`} onClick={() => setConfirm(true)}><Unplug size={15} /></IconButton>
      </div>
      {st?.error && !confirm && <p className="conn-error">{st.error}</p>}
      {isWorkProvider(p.group) && !confirm && (
        <label className="conn-show">
          <span>{vocab.project}</span>
          <ShowSelect value={link} noneLabel={`No ${vocab.project.toLowerCase()}`} onChange={(v) => linkConnectionShow(c.id, v)} />
          <span className="conn-show-hint">{link ? `New tasks from ${c.name} go to this ${vocab.project.toLowerCase()}` : `Tasks from ${c.name} count toward a ${vocab.project.toLowerCase()} once you pick one`}</span>
        </label>
      )}
      {(c.provider === 'kitsu' || c.provider === 'ftrack' || c.provider === 'jira') && !confirm && <HandInSelect c={c} />}
      {c.provider === 'gcal' && shownCals.length > 1 && !confirm && (
        <div className="gcal-list" aria-label={`Calendars in ${c.name}`}>
          {shownCals.map((x) => {
            const on = !c.hidden?.includes(x.id)
            return (
              <div key={x.id} className="gcal-item">
                <span className="gcal-name">{x.name}{!x.writable && <span className="optional">view only</span>}</span>
                <Switch
                  on={on}
                  label={`Show ${x.name}`}
                  onChange={(v) => updateConnection({ id: c.id, hidden: v ? (c.hidden ?? []).filter((h) => h !== x.id) : [...(c.hidden ?? []), x.id] })}
                />
              </div>
            )
          })}
        </div>
      )}
      <AnimatePresence initial={false}>
        {confirm && (
          <motion.div
            className="conn-confirm"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto', transition: { duration: 0.18, ease: EASE_OUT } }}
            exit={{ opacity: 0, height: 0, transition: { duration: 0.08, ease: EASE_IN } }}
          >
            <span>Disconnect {c.name}? {cal ? 'Its events leave your calendar.' : cloud ? 'Files stay in ' + p.name + '. They open again if you reconnect the same account.' : 'Tasks already imported stay in your list.'}</span>
            <Button variant="quiet" size="sm" onClick={() => setConfirm(false)}>Keep</Button>
            <Button variant="danger" size="sm" onClick={() => removeConnection(c.id)}>Disconnect</Button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

type HandInList = { loading: boolean; error: boolean; options: { id: string; name: string }[]; suggested: string | null }

/** Kitsu, ftrack, Jira: which status ticking a task sets in the tracker. Daykey suggests one until you pick. */
function HandInSelect({ c }: { c: Connection }) {
  const setHandIn = useStore((s) => s.setHandIn)
  const p = providerById(c.provider)
  const labelId = useId()
  const [list, setList] = useState<HandInList>({ loading: hasDesktop, error: false, options: [], suggested: null })
  const load = useCallback(async () => {
    if (!hasDesktop) return
    setList((l) => ({ ...l, loading: true, error: false }))
    const r = await conn.statuses(c.id)
    setList(r.ok ? { loading: false, error: false, options: r.options, suggested: r.suggested } : { loading: false, error: true, options: [], suggested: null })
  }, [c.id])
  useEffect(() => {
    load()
  }, [load])
  // A saved pick stays listed even if the tracker stops offering it.
  const options = c.handIn && !list.options.some((o) => o.id === c.handIn!.id) ? [c.handIn, ...list.options] : list.options
  const value = c.handIn?.id ?? list.suggested ?? ''
  const placeholder = !hasDesktop ? 'Works in the desktop app' : list.loading ? 'Loading statuses…' : !options.length ? 'No statuses to choose from' : !value ? 'Choose a status' : null

  return (
    <div className="conn-show">
      <span id={labelId}>When you tick a task, set it to</span>
      <NativeSelect
        className="select"
        aria-labelledby={labelId}
        disabled={!hasDesktop || list.loading || !options.length}
        value={placeholder && !value ? '' : value}
        onChange={(e) => setHandIn(c.id, options.find((o) => o.id === e.target.value) ?? null)}
      >
        {placeholder && <NativeSelectOption value="">{placeholder}</NativeSelectOption>}
        {options.map((o) => <NativeSelectOption key={o.id} value={o.id}>{o.name}</NativeSelectOption>)}
      </NativeSelect>
      {list.error ? (
        <span className="conn-show-hint warn">Couldn’t load {p.name}’s statuses. <button type="button" className="link" onClick={load}>Try again</button></span>
      ) : c.handIn && hasDesktop ? (
        <button type="button" className="link conn-show-hint" onClick={() => setHandIn(c.id, null)}>Use Daykey’s suggestion</button>
      ) : list.suggested ? (
        <span className="conn-show-hint">Suggested. Retakes reopen the task here</span>
      ) : null}
    </div>
  )
}

function ConnectForm({ provider: p, onDone }: { provider: Provider; onDone: () => void }) {
  const addConnection = useStore((s) => s.addConnection)
  const notify = useStore((s) => s.notify)
  const used = useStore(useShallow((s) => s.connections.map((c) => c.tape)))
  const cal = p.group === 'calendar'
  const firstFree = (Object.keys(HUES) as TapeColor[]).find((t) => !used.includes(t)) ?? 'blue'
  const [values, setValues] = useState<Record<string, string>>({})
  const [name, setName] = useState('')
  const [tape, setTape] = useState<TapeColor>(firstFree)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const filled = p.fields.every((f) => (values[f.key] ?? '').trim())

  // Google offers a real sign-in when this build has an OAuth client; the private address stays as a fallback.
  const [oauth, setOauth] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [showAddress, setShowAddress] = useState(false)
  useEffect(() => {
    if (p.id === 'google' || p.id === 'gdrive') google.available().then(setOauth)
  }, [p.id])
  const driveOnly = p.id === 'gdrive'
  const cloud = p.group === 'storage'
  const [code, setCode] = useState('')
  const [needCode, setNeedCode] = useState(false)
  useEffect(() => () => { if (waiting) google.cancel() }, [waiting])
  const addressOpen = !driveOnly && (!oauth || showAddress)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!filled || busy) return
    setBusy(true)
    setError('')
    const res = p.id === 'mega'
      ? await storage.megaConnect({ email: values.email ?? '', password: values.password ?? '', code: needCode ? code : undefined })
      : await conn.connect(p.id, values)
    setBusy(false)
    if (!res.ok) {
      if (res.error === 'mfa') setNeedCode(true)
      setError(p.id === 'mega' && res.error === 'auth' ? 'MEGA didn’t accept that email and password. Check them and try again.' : p.id === 'mega' && res.error === 'mfa' && needCode ? 'That code didn’t work. Enter the newest one from your authenticator app.' : errorText(res.error, p))
      return
    }
    const account = (res.account || '').toLowerCase()
    if (account && useStore.getState().connections.some((c) => c.provider === p.id && (c.account || '').toLowerCase() === account)) {
      void conn.remove(res.id) // drop the second key that was just saved
      setError(`${res.account} is already connected to ${p.name}.`)
      return
    }
    addConnection({ id: res.id, provider: p.id, name: name.trim() || res.account || p.name, account: res.account, tape, addedAt: new Date().toISOString() })
    if (cal) notify(`${p.name} connected. Its events are in your calendar`)
    if (cloud) notify(`${p.name} connected. Attach files from any task, shot or note`)
    onDone()
  }

  const signIn = async () => {
    setWaiting(true)
    setError('')
    const res = await google.signIn(driveOnly ? 'drive' : 'calendar')
    setWaiting(false)
    if (!res.ok) {
      setError(errorText(res.error, p))
      return
    }
    // The same Google account signed in again: main refreshed that connection's key, nothing to add.
    if (res.existing && useStore.getState().connections.some((c) => c.id === res.id)) {
      void useStore.getState().syncConnection(res.id)
      notify(`${res.account || 'This account'} is already connected to ${driveOnly ? 'Google Drive' : 'Google Calendar'}. Its sign-in is renewed`)
      onDone()
      return
    }
    if (driveOnly) {
      addConnection({ id: res.id, provider: 'gdrive', name: name.trim() || res.account || 'Google Drive', account: res.account, tape, addedAt: new Date().toISOString() })
      notify('Google Drive connected. Attach files from any task, shot or note')
    } else {
      addConnection({ id: res.id, provider: 'gcal', name: name.trim() || res.account || 'Google Calendar', account: res.account, tape, addedAt: new Date().toISOString() })
      notify('Google Calendar connected. Move, rename or add events here and they change in Google too')
    }
    onDone()
  }

  const nameRow = (
    <div className="field-row">
      <label className="field">
        <span>Name in Daykey <span className="optional">optional</span></span>
        <Input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={cal || cloud ? 'Studio, Personal…' : p.name} />
      </label>
      {cal && (
        <div className="field">
          <span>Event color</span>
          <div className="swatches" role="radiogroup" aria-label="Event color">
            {(Object.keys(HUES) as TapeColor[]).map((c) => (
              <button type="button" key={c} role="radio" aria-checked={tape === c} aria-label={HUE_NAMES[c]} className={`swatch ${tape === c ? 'on' : ''}`} style={{ background: HUES[c] }} onClick={() => setTape(c)} />
            ))}
          </div>
        </div>
      )}
    </div>
  )

  return (
    <form className="connect-form" onSubmit={submit}>
      <Button variant="quiet" size="sm" className="settings-back" type="button" onClick={() => { if (waiting) google.cancel(); onDone() }}><ArrowLeft size={14} /> All apps</Button>
      <h3 className="settings-title">Connect {p.name}</h3>

      {driveOnly && !oauth && (
        <p className="settings-lede">{errorText('noclient', p)} See docs/google-sign-in.md to set up a Google sign-in key.</p>
      )}

      {oauth && (
        <>
          <p className="settings-lede">{driveOnly
            ? 'Upload files to tasks, shots and notes, and keep a daily backup of Daykey. Everything goes in a Daykey folder in your Drive, sorted by project.'
            : 'See your Google events next to your tasks. Move, rename, delete or add them in Daykey and the change goes straight to Google.'}</p>
          {nameRow}
          <div className="g-signin">
            <Button variant="primary" type="button" onClick={signIn} disabled={waiting}>
              {waiting ? 'Waiting for Google…' : 'Sign in with Google'}
            </Button>
            {waiting ? (
              <span className="g-wait">
                Finish signing in in the browser tab that just opened.
                <Button variant="quiet" size="sm" type="button" onClick={() => google.cancel()}>Cancel</Button>
              </span>
            ) : (
              <small className="field-help conn-safe"><Lock size={12} /> {driveOnly
                ? 'Daykey can only see the files it adds to your Drive, nothing else. It keeps one sign-in key, encrypted on this computer.'
                : 'Daykey asks to see your calendar list and to see and edit events. It keeps one sign-in key, encrypted on this computer.'}</small>
            )}
          </div>
          {error && !showAddress && <p className="conn-error" role="alert">{error}</p>}
          {!driveOnly && <button type="button" className="text-link as-button" aria-expanded={showAddress} onClick={() => { setShowAddress((v) => !v); setError('') }}>
            {showAddress ? 'Hide the private address option' : 'Use a private address instead (read-only)'}
          </button>}
        </>
      )}

      {addressOpen && !oauth && <p className="settings-lede">{p.line}.</p>}

      <AnimatePresence initial={false}>
        {addressOpen && (
          <motion.div
            className="connect-address"
            initial={oauth ? { opacity: 0, height: 0 } : false}
            animate={{ opacity: 1, height: 'auto', transition: { duration: 0.2, ease: EASE_OUT } }}
            exit={{ opacity: 0, height: 0, transition: { duration: 0.1, ease: EASE_IN } }}
          >
            <ol className="conn-steps">
              {p.steps.map((s) => <li key={s}>{s}</li>)}
            </ol>
            {p.link && (
              <a className="text-link" href={p.link.href} target="_blank" rel="noreferrer">
                {p.link.label} <ExternalLink size={12} />
              </a>
            )}
            {p.fields.map((f, i) => (
              <label key={f.key} className="field">
                <span>{f.label}</span>
                <Input
                  className={`input ${error ? 'invalid' : ''}`}
                  autoFocus={!oauth && i === 0}
                  type={f.type === 'password' ? 'password' : f.type === 'email' ? 'email' : 'text'}
                  inputMode={f.type === 'url' ? 'url' : undefined}
                  spellCheck={false}
                  autoComplete="off"
                  placeholder={f.placeholder}
                  value={values[f.key] ?? ''}
                  onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                />
              </label>
            ))}
            {needCode && (
              <label className="field">
                <span>Two-step code</span>
                <Input className="input mono" autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={8} placeholder="6-digit code" value={code} onChange={(e) => setCode(e.target.value)} />
              </label>
            )}
            {!oauth && nameRow}
            {error && <p className="conn-error" role="alert">{error}</p>}
            <div className="dialog-actions">
              <small className="field-help conn-safe"><Lock size={12} /> {p.id === 'mega'
                ? 'Daykey signs in once and keeps only the session MEGA gives back, encrypted on this computer. Your password isn’t saved.'
                : `Stored encrypted on this computer and only sent to ${p.name}.`}</small>
              <Button type="button" onClick={onDone}>Cancel</Button>
              <Button type="submit" variant={oauth ? 'ghost' : 'primary'} disabled={!filled || busy || (needCode && code.trim().length < 6)}>{busy ? (p.id === 'mega' ? 'Signing in…' : 'Connecting…') : oauth ? 'Connect address' : `Connect ${p.name}`}</Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </form>
  )
}


/* ---------- Data ---------- */

function DataPane() {
  const reset = useStore((s) => s.reset)
  const industry = roleById(useStore((s) => s.profile?.roleId)).industry
  const [path, setPath] = useState('')
  const [confirm, setConfirm] = useState(false)
  useEffect(() => {
    window.dailies?.dataPath().then(setPath)
  }, [])
  return (
    <>
      <h3 className="settings-title">Data</h3>
      <p className="settings-lede">Everything is saved on this computer. Connect Google Drive or MEGA to keep a copy in the cloud as well.</p>
      <div className="field">
        <span>Saved to</span>
        <code className="data-path">{path || 'This browser’s local storage'}</code>
      </div>
      {hasDesktop && <BackupSection />}
      <div className="danger-zone">
        <span className="conn-text">
          <span className="conn-name">Erase all data</span>
          <span className="conn-sub">Removes every task, {industry === 'film' ? 'show' : 'project'}, note, hour and connected app, then restarts setup.</span>
        </span>
        {confirm ? (
          <span className="erase-confirm">
            <span>This can’t be undone.</span>
            <Button variant="quiet" size="sm" onClick={() => setConfirm(false)}>Keep data</Button>
            <Button variant="danger" size="sm" onClick={reset}>Erase everything</Button>
          </span>
        ) : (
          <Button size="sm" onClick={() => setConfirm(true)}>Erase all data…</Button>
        )}
      </div>
    </>
  )
}

/* ---------- Cloud backup ---------- */

const when = (iso: string) => format(parseISO(iso), 'd MMM yyyy, HH:mm')

function BackupSection() {
  const { backup, connections, backingUp, backupError, set, backupNow, restoreBackup } = useStore(useShallow((s) => ({
    backup: s.backup, connections: s.connections, backingUp: s.backingUp, backupError: s.backupError, set: s.set, backupNow: s.backupNow, restoreBackup: s.restoreBackup,
  })))
  const clouds = connections.filter((c) => isStorage(c.provider))
  const target = clouds.find((c) => c.id === backup.connId)
  const [list, setList] = useState<BackupFile[] | null>(null)
  const [listError, setListError] = useState('')
  const [loading, setLoading] = useState(false)
  const [confirm, setConfirm] = useState<BackupFile | null>(null)
  const [restoring, setRestoring] = useState(false)
  useNow(30000)

  const load = async () => {
    if (!target) return
    setLoading(true)
    setListError('')
    const res = await storage.backups(target.id)
    setLoading(false)
    if (res.ok) setList(res.backups)
    else setListError(errorText(res.error, providerById(target.provider)))
  }

  if (clouds.length === 0) {
    return (
      <div className="field">
        <span>Cloud backup</span>
        <div className="backup-empty">
          <span className="conn-sub">Keep a daily copy of your tasks, notes, hours and projects in Google Drive or MEGA.</span>
          <Button size="sm" onClick={() => set({ settings: 'apps' })}>Connect a cloud</Button>
        </div>
      </div>
    )
  }

  const last = backup.last
    ? `Last backup ${Date.now() - Date.parse(backup.last) < 60000 ? 'just now' : formatDistanceToNowStrict(new Date(backup.last), { addSuffix: true })}`
    : 'No backup yet'

  return (
    <div className="field">
      <span>Cloud backup</span>
      <div className="backup">
        <div className="backup-row">
          {clouds.length > 1 ? (
            <NativeSelect className="select" aria-label="Back up to" value={backup.connId ?? ''} onChange={(e) => { useStore.setState({ backup: { ...backup, connId: e.target.value } }); setList(null) }}>
              {clouds.map((c) => <NativeSelectOption key={c.id} value={c.id}>{providerById(c.provider).name} · {c.account || c.name}</NativeSelectOption>)}
            </NativeSelect>
          ) : target && (
            <span className="backup-target"><BrandIcon id={target.provider} size={18} /> {providerById(target.provider).name}<span className="conn-sub">{target.account || target.name}</span></span>
          )}
          <Button size="sm" className="push" disabled={backingUp || !target} onClick={() => backupNow(true).then((ok) => { if (ok && list) load() })}>
            {backingUp ? 'Backing up…' : 'Back up now'}
          </Button>
        </div>
        <div className="backup-row">
          <span className="conn-text">
            <span className="conn-name">Back up every day</span>
            <span className={`conn-sub ${backupError ? 'err' : ''}`} aria-live="polite">{backupError ? `Last backup failed. ${backupError}` : last}. Daykey keeps the 10 most recent.</span>
          </span>
          <Switch on={backup.daily} label="Back up every day" onChange={(v) => useStore.setState({ backup: { ...backup, daily: v } })} />
        </div>
        <div className="backup-restore">
          {list === null ? (
            <button className="text-link as-button" disabled={loading} onClick={load}><RotateCcw size={12} /> {loading ? 'Looking for backups…' : 'Restore from a backup…'}</button>
          ) : list.length === 0 ? (
            <p className="conn-sub">No backups in {target ? providerById(target.provider).name : 'this cloud'} yet.</p>
          ) : (
            <ul className="backup-list" aria-label="Backups">
              {list.map((b) => (
                <li key={b.ref} className="backup-item">
                  <span className="num">{when(b.createdAt)}</span>
                  <span className="conn-sub num">{fmtBytes(b.size)}</span>
                  <Button variant="quiet" size="sm" className="push" disabled={restoring} onClick={() => setConfirm(b)}>Restore</Button>
                </li>
              ))}
            </ul>
          )}
          {listError && <p className="conn-error" role="alert">{listError}</p>}
          <AnimatePresence initial={false}>
            {confirm && target && (
              <motion.div
                className="conn-confirm"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto', transition: { duration: 0.18, ease: EASE_OUT } }}
                exit={{ opacity: 0, height: 0, transition: { duration: 0.08, ease: EASE_IN } }}
              >
                <span>Replace everything in Daykey with the backup from {when(confirm.createdAt)}? What you have now is backed up first.</span>
                <Button variant="quiet" size="sm" onClick={() => setConfirm(null)}>Keep current</Button>
                <Button variant="danger" size="sm"
                 
                  disabled={restoring}
                  onClick={async () => {
                    setRestoring(true)
                    const ok = await restoreBackup(target.id, confirm.ref, when(confirm.createdAt))
                    setRestoring(false)
                    setConfirm(null)
                    if (ok) set({ settings: null })
                  }}
                >{restoring ? 'Restoring…' : 'Restore backup'}</Button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}
