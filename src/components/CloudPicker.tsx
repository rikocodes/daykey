import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Check, ChevronRight, File, Folder, Search } from 'lucide-react'
import { errorText, fmtBytes, providerById, storage, type CloudItem, type CloudListing } from '../lib/connections'
import { parseCloudLink, type CloudLink } from '../lib/cloudLink'
import { Modal, rowNav, Button } from './ui'
import { Input } from '@/components/ui/input'


/** A dialog over everything, from inside a panel. Its keys stay its own. */
export function Sheet({ label, className = '', onClose, children }: { label: string; className?: string; onClose: () => void; children: ReactNode }) {
  return (
    <Modal label={label} className={`dialog ${className}`} onClose={onClose} onKeyDown={(e) => e.stopPropagation()}>
      {children}
    </Modal>
  )
}

/** Pick files that are already in MEGA. They stay where they are. */
export function MegaPicker({ connId, account, attached, onAttach, onClose }: {
  connId: string
  account: string
  /** Node ids this task, shot or note already has. */
  attached: Set<string>
  onAttach: (files: CloudItem[]) => void
  onClose: () => void
}) {
  const [folder, setFolder] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [data, setData] = useState<CloudListing | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [picked, setPicked] = useState<Map<string, CloudItem>>(new Map())
  const turn = useRef(0)
  const opened = useRef(false)
  const listRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  const load = useCallback(async (where: string | null, find: string) => {
    const mine = ++turn.current
    setError(null)
    // The first look asks MEGA again, so files added elsewhere since sign-in are there.
    const res = await storage.list(connId, { folder: where, q: find.trim(), fresh: !opened.current })
    if (mine !== turn.current) return
    if (!res.ok) {
      setError(res.error === 'notfound' ? 'That folder isn’t in MEGA any more.' : errorText(res.error, providerById('mega')))
      return
    }
    opened.current = true
    setData(res)
  }, [connId])

  useEffect(() => {
    // Typing settles before a search runs; opening a folder doesn't wait.
    const t = window.setTimeout(() => load(folder, q), q ? 150 : 0)
    return () => window.clearTimeout(t)
  }, [folder, q, load])
  // The row or button you pressed is gone once the list changes. Keep focus in the dialog, on the new list.
  useEffect(() => {
    if (document.activeElement && document.activeElement !== document.body) return
    const row = listRef.current?.querySelector<HTMLElement>('[data-row]')
    ;(row ?? searchRef.current)?.focus({ preventScroll: true })
  }, [data, error])
  // A late answer must not land in a closed picker.
  useEffect(() => () => { turn.current = -1 }, [])

  const enter = (id: string | null) => {
    setQ('')
    setFolder(id)
    if (listRef.current) listRef.current.scrollTop = 0
  }
  const toggle = (f: CloudItem) => setPicked((m) => {
    const next = new Map(m)
    if (!next.delete(f.id)) next.set(f.id, f)
    return next
  })
  const onListKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (rowNav(e)) return
    if (e.key === 'Backspace' && !q && data?.path.length) { e.preventDefault(); enter(data.path.at(-2)?.id ?? null) }
  }
  const crumbs = [{ id: null as string | null, name: 'Cloud Drive' }, ...(data?.path ?? [])]

  return (
    <Sheet label="Choose from MEGA" className="cloud-picker" onClose={onClose}>
      <h2 className="dialog-title">Choose from MEGA</h2>
      <p className="dialog-sub">{account ? `${account}. ` : ''}Files stay where they are and open as a downloaded copy.</p>
      <label className="cloud-search">
        <Search size={14} strokeWidth={1.75} aria-hidden />
        <Input
          ref={searchRef} autoFocus className="input" aria-label="Search your MEGA files" placeholder="Search your MEGA files" value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); listRef.current?.querySelector<HTMLElement>('[data-row]')?.focus() }
            if (e.key === 'Escape' && q) { e.stopPropagation(); setQ('') }
          }}
        />
      </label>
      <nav className="cloud-path" aria-label="Folder">
        {q.trim()
          ? <span>{data && !error ? `${data.items.length + data.more} found` : 'Searching…'}</span>
          : crumbs.map((c, i) => (
            <span key={c.id ?? 'root'} className="cloud-crumb">
              {i > 0 && <ChevronRight size={12} aria-hidden />}
              {i === crumbs.length - 1 ? <span aria-current="page">{c.name}</span> : <button type="button" onClick={() => enter(c.id)}>{c.name}</button>}
            </span>
          ))}
      </nav>

      <div className="cloud-list" data-rows ref={listRef} aria-busy={!data && !error}>
        {error ? (
          <div className="cloud-note" role="alert">
            <p>{error}</p>
            <Button size="sm" type="button" onClick={() => (folder && opened.current ? enter(null) : load(folder, q))}>{folder && opened.current ? 'Back to Cloud Drive' : 'Try again'}</Button>
          </div>
        ) : !data ? (
          <p className="cloud-note">Loading your MEGA files…</p>
        ) : data.items.length === 0 ? (
          <p className="cloud-note">{q.trim() ? `Nothing in MEGA matches “${q.trim()}”.` : 'This folder is empty.'}</p>
        ) : (
          <>
            {data.items.map((f) => {
              const has = attached.has(f.id)
              const on = picked.has(f.id)
              return f.dir ? (
                <button key={f.id} type="button" className="cloud-row" data-row onClick={() => enter(f.id)} onKeyDown={onListKey}>
                  <Folder size={15} strokeWidth={1.75} />
                  <span className="cloud-name">{f.name}{f.in !== undefined && <small>{f.in || 'Cloud Drive'}</small>}</span>
                  <ChevronRight size={14} className="cloud-go" aria-hidden />
                </button>
              ) : (
                <button key={f.id} type="button" role="checkbox" aria-checked={on || has} disabled={has} className={`cloud-row ${on ? 'on' : ''}`} data-row={has ? undefined : true} onClick={() => toggle(f)} onKeyDown={onListKey}>
                  {on ? <Check size={15} strokeWidth={2.25} className="cloud-tick" /> : <File size={15} strokeWidth={1.75} />}
                  <span className="cloud-name">{f.name}{f.in !== undefined && <small>{f.in || 'Cloud Drive'}</small>}</span>
                  <span className="cloud-size mono">{has ? 'Attached' : fmtBytes(f.size)}</span>
                </button>
              )
            })}
            {data.more > 0 && <p className="cloud-note">{data.more.toLocaleString()} more not shown. Search to narrow it down.</p>}
          </>
        )}
      </div>

      <div className="dialog-actions">
        <Button type="button" onClick={onClose}>Cancel</Button>
        <Button variant="primary" type="button" disabled={!picked.size} onClick={() => onAttach([...picked.values()])}>
          {picked.size > 1 ? `Attach ${picked.size} files` : 'Attach file'}
        </Button>
      </div>
    </Sheet>
  )
}

/** Attach a file by its share link. The link is kept, never the file. */
export function LinkForm({ onAttach, onClose }: { onAttach: (link: CloudLink, name: string) => void; onClose: () => void }) {
  const [url, setUrl] = useState('')
  const [name, setName] = useState('')
  const [bad, setBad] = useState(false)
  const help = useId()
  const link = parseCloudLink(url)
  return (
    <Sheet label="Paste a share link" onClose={onClose}>
      <h2 className="dialog-title">Paste a share link</h2>
      <p className="dialog-sub">For a file already in Google Drive or MEGA. It opens in your browser.</p>
      <form className="link-form" onSubmit={(e) => {
        e.preventDefault()
        if (!link) return setBad(true)
        onAttach(link, name.trim() || link.label)
      }}>
        <label className="field">
          <span>Link</span>
          <Input
            autoFocus className={`input ${bad ? 'invalid' : ''}`} value={url} spellCheck={false} placeholder="https://drive.google.com/file/d/…"
            aria-invalid={bad} aria-describedby={bad ? help : undefined}
            onChange={(e) => { setUrl(e.target.value); setBad(false) }}
          />
          {bad && <span id={help} role="alert" className="field-error">That isn’t a link to a Google Drive or MEGA file. In Drive, use Share, then Copy link.</span>}
        </label>
        <label className="field">
          <span>Name <em className="optional">optional</em></span>
          <Input className="input" value={name} placeholder={link?.label ?? 'Explosion reference'} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="dialog-actions">
          <Button type="button" onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" disabled={!url.trim()}>Attach link</Button>
        </div>
      </form>
    </Sheet>
  )
}
