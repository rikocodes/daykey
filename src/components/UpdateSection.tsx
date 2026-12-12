import { formatDistanceToNowStrict } from 'date-fns'
import type { UpdateCode, UpdateState } from '../store'
import { Switch } from './Modules'
import { Button, useNow } from './ui'
import { useUpdates } from './useUpdates'

const PROBLEM: Record<UpdateCode, string> = {
  offline: 'Couldn’t reach the update server. Check your connection.',
  notfound: 'No release was found.',
  signature: 'The update information couldn’t be verified, so nothing was downloaded.',
  manifest: 'The update information couldn’t be verified, so nothing was downloaded.',
  mismatch: 'The download was incomplete or altered and has been deleted.',
  disk: 'Couldn’t save the download. Check free space.',
  blocked: 'Windows or your antivirus stopped the installer.',
}

const ago = (iso: string) => (Date.now() - Date.parse(iso) < 60000 ? 'just now' : formatDistanceToNowStrict(new Date(iso), { addSuffix: true }))

const percent = (u: UpdateState) => (u.total ? Math.floor(((u.received ?? 0) / u.total) * 100) : 0)

function words(u: UpdateState): { title: string; line: string } {
  const v = u.version ? `Daykey ${u.version}` : 'Updates'
  switch (u.status) {
    case 'unavailable': return { title: 'Updates', line: 'Updates work in the installed app.' }
    case 'idle': return { title: 'Updates', line: u.checkedAt ? `Last checked ${ago(u.checkedAt)}.` : 'Not checked yet.' }
    case 'checking': return { title: 'Updates', line: 'Checking…' }
    case 'current': return { title: 'Updates', line: u.checkedAt ? `Up to date. Checked ${ago(u.checkedAt)}.` : 'Up to date.' }
    case 'available': return { title: `${v} is available`, line: '' }
    case 'downloading': return { title: v, line: `Downloading… ${percent(u)} %` }
    case 'ready': return { title: `${v} is ready`, line: '' }
    case 'error': return { title: v, line: PROBLEM[u.code ?? 'offline'] }
  }
}

export function UpdateSection() {
  const update = useUpdates((s) => s.update)
  const restart = useUpdates((s) => s.restart)
  const bridge = window.dailies?.update
  useNow(30000)
  const { title, line } = words(update)
  const notes = (update.status === 'available' || update.status === 'ready') && update.notes?.length ? update.notes : null

  const button = (label: string, run: () => void, primary = false, disabled = false) => (
    <Button variant={primary ? 'primary' : 'ghost'} size="sm" className="push" disabled={disabled} onClick={run}>{label}</Button>
  )

  return (
    <section className="backup update" aria-label="Updates">
      <div className="backup-row">
        <span className="conn-text" aria-live={update.status === 'downloading' ? 'off' : 'polite'}>
          <span className="conn-name">{title}</span>
          {line && <span className={`conn-sub ${update.status === 'error' ? 'err' : ''}`}>{line}</span>}
        </span>
        {bridge && (update.status === 'idle' || update.status === 'current') && button('Check for updates', () => bridge.check())}
        {bridge && update.status === 'checking' && button('Check for updates', () => {}, false, true)}
        {bridge && update.status === 'available' && button('Download update', () => bridge.download(), true)}
        {bridge && update.status === 'downloading' && button('Cancel', () => bridge.cancel())}
        {bridge && update.status === 'ready' && button('Restart to update', restart, true)}
        {bridge && update.status === 'error' && button('Try again', () => (update.during === 'check' ? bridge.check() : bridge.download()))}
      </div>
      {update.status === 'downloading' && (
        <div className="update-bar" role="progressbar" aria-label="Download" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent(update)}>
          <span style={{ transform: `scaleX(${percent(update) / 100})` }} />
        </div>
      )}
      {notes && (
        <ul className="update-notes" aria-label="What changed">
          {notes.map((n) => <li key={n}>{n}</li>)}
        </ul>
      )}
      {bridge && update.status !== 'unavailable' && (
        <div className="backup-row">
          <span className="conn-text"><span className="conn-name">Check automatically once a day</span></span>
          <Switch on={update.auto} label="Check automatically once a day" onChange={(on) => bridge.setAuto(on)} />
        </div>
      )}
    </section>
  )
}
