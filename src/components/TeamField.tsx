import { useEffect, useRef, useState } from 'react'
import { FolderOpen } from 'lucide-react'
import { IconButton, Button } from './ui'
import { chooseTeamFolder, removeTeamFolder, team, useTeams } from './useTeam'

/** The folder a project's team works in. Chosen and removed at once, apart from the form around it. */
export function TeamField({ id, name, noun }: { id: string; name: string; noun: string }) {
  const folder = useTeams((s) => s.folders.find((f) => f.id === id))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  // The button you pressed is replaced by others. Keep focus in the dialog, so Escape still closes it.
  const has = !!folder
  const used = useRef(false)
  useEffect(() => {
    if (used.current && !busy && (document.activeElement === document.body || !document.activeElement)) box.current?.querySelector('button')?.focus()
  }, [has, busy])
  if (!team) return null
  const choose = async () => {
    used.current = true
    setBusy(true)
    setError(null)
    const r = await chooseTeamFolder(id, noun)
    setBusy(false)
    setError(r.error)
  }
  return (
    <div ref={box} className="field" role="group" aria-label="Team folder">
      <span>Team folder <em className="optional">optional</em></span>
      {folder ? (
        <div className="team-field">
          <span className="team-field-path" title={folder.folder}>{folder.folder}</span>
          <IconButton type="button" label="Open the folder" onClick={() => team!.show(id)}><FolderOpen size={14} /></IconButton>
          <Button variant="quiet" size="sm" type="button" disabled={busy} onClick={choose}>{busy ? 'Reading…' : 'Change'}</Button>
          <Button variant="quiet" size="sm" type="button" disabled={busy} onClick={() => { used.current = true; setError(null); removeTeamFolder(id, name) }}>Remove</Button>
        </div>
      ) : (
        <div className="team-field unset">
          <span className="team-field-hint">Choose a folder MEGA’s desktop app syncs, and see every change made in it.</span>
          <Button size="sm" type="button" disabled={busy} onClick={choose}>{busy ? 'Reading…' : 'Choose folder'}</Button>
        </div>
      )}
      {error && <span role="alert" className="field-error">{error}</span>}
    </div>
  )
}
