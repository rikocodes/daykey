import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { differenceInCalendarDays, format, parseISO } from 'date-fns'
import { ChevronRight, Copy, FilePen, FilePlus2, FileSymlink, FileX2, Folder, FolderOpen, Share2 } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { EASE_IN, EASE_OUT } from '../lib/theme'
import { useStore } from '../store'
import { useWorkspace } from '../lib/workspace'
import { baseName, changeText, entryTitle, folderOf, timeline, type TeamEntry, type TeamKind, type TeamName } from '../lib/team'
import { Empty, IconButton, ShowDot, ViewHeader, rowNav, Button } from '../components/ui'
import { chooseTeamFolder, removeTeamFolder, team, useTeamData, useTeams } from '../components/useTeam'
import { ShareSheet } from '../components/ShareSheet'
import type { Show } from '../types'

const PAGE = 200
/** Opening a file takes you to its app. Only a longer time away starts a new "new since". */
const AWAY_MS = 5 * 60000
const dayOf = (iso: string) => format(parseISO(iso), 'yyyy-MM-dd')
const clock = (iso: string) => format(parseISO(iso), 'HH:mm')
const daysAgo = (iso: string) => differenceInCalendarDays(new Date(), parseISO(iso))
function dayLabel(day: string) {
  const ago = daysAgo(day)
  return ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : format(parseISO(day), ago < 300 ? 'EEE d MMM' : 'd MMM yyyy')
}
/** A moment, short: the time today, otherwise with its day. */
function moment(iso: string) {
  const ago = daysAgo(iso)
  return ago === 0 ? clock(iso) : ago === 1 ? `yesterday, ${clock(iso)}` : format(parseISO(iso), 'd MMM, HH:mm')
}

const ICONS: Record<TeamKind, typeof Folder> = {
  added: FilePlus2, version: FilePen, deleted: FileX2, renamed: FilePen, moved: FileSymlink, movedRenamed: FileSymlink, folderRenamed: Folder, folderMoved: Folder,
}

/** Every change to the files of each project's team folder. */
export function Team({ onEditShow }: { onEditShow: (id: string) => void }) {
  const folders = useTeams((s) => s.folders)
  const { shows, showFilter } = useStore(useShallow((s) => ({ shows: s.shows, showFilter: s.showFilter })))
  const noun = useWorkspace().vocab.project.toLowerCase()
  const [share, setShare] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  const listed = shows.filter((s) => !s.archived && folders.some((f) => f.id === s.id) && (!showFilter || s.id === showFilter))
  const filtered = shows.find((s) => s.id === showFilter)

  return (
    <div className="page team-page">
      <ViewHeader title="Team folder" meta={filtered ? `Filtered to ${filtered.name}` : undefined}>
        {listed.length > 0 && <Button size="sm" ref={btn} onClick={() => setShare(true)}><Share2 size={13} /> Share</Button>}
      </ViewHeader>
      {listed.length === 0 && filtered && (
        <Empty
          title={`${filtered.name} has no team folder`}
          body="Choose the folder your team works in, and every change to its files shows up here."
          action={<Button onClick={() => onEditShow(filtered.id)}>Edit {noun}</Button>}
        />
      )}
      {listed.map((s) => <Section key={s.id} show={s} noun={noun} />)}
      <AnimatePresence>{share && <ShareSheet onClose={() => { setShare(false); btn.current?.focus() }} />}</AnimatePresence>
    </div>
  )
}

function Section({ show, noun }: { show: Show; noun: string }) {
  const [limit, setLimit] = useState(PAGE)
  const data = useTeamData(show.id, limit)
  const [error, setError] = useState<string | null>(null)
  // What counts as new is settled when you arrive, and again when you come back after a while.
  const [since, setSince] = useState<string | null>(null)
  const [restarted, setRestarted] = useState(false)
  useEffect(() => {
    if (!data) return
    if (since === null) setSince(data.seenAt)
    if (data.restarted) setRestarted(true)
  }, [data, since])
  useEffect(() => {
    const arrived = Date.now()
    let gone = 0
    const left = () => {
      gone = Date.now()
      if (gone - arrived > 500) team?.seen(show.id)
    }
    const back = async () => {
      if (!gone || Date.now() - gone < AWAY_MS) return
      const d = await team?.get(show.id, 0)
      if (d) setSince(d.seenAt)
    }
    window.addEventListener('blur', left)
    window.addEventListener('focus', back)
    return () => {
      window.removeEventListener('blur', left)
      window.removeEventListener('focus', back)
      left()
    }
  }, [show.id])

  if (!data || since === null) return null
  const choose = async () => setError((await chooseTeamFolder(show.id, noun)).error)
  const items = timeline(data.entries, since, dayOf)
  const fresh = data.entries.filter((e) => e.at > since).length
  const count = fresh === limit ? `${limit}+` : fresh

  return (
    <section className="team-section" aria-label={show.name}>
      <header className="assigned-head">
        <ShowDot show={show} />
        <h2 className="section-title">{show.name}</h2>
        <span className="assigned-sub" title={data.folder}>{data.folder}</span>
        <span className="conn-status">{data.status === 'looking' ? 'Looking through the folder…' : fresh > 0 ? `${count} new` : ''}</span>
        <IconButton label={`Open ${show.name}’s folder`} onClick={() => team?.show(show.id)}><FolderOpen size={14} /></IconButton>
      </header>
      <span className="sr-only" aria-live="polite">{fresh > 0 ? `${count} new in ${show.name}` : ''}</span>

      {data.status === 'missing' && (
        <Notice text="Daykey can’t find this folder. It may have moved, or its drive may be disconnected. Nothing is marked as deleted.">
          <Button size="sm" onClick={() => team?.look(show.id)}>Look again</Button>
          <Button size="sm" onClick={choose}>Choose folder</Button>
          <Button variant="quiet" size="sm" onClick={() => removeTeamFolder(show.id, show.name)}>Remove</Button>
        </Notice>
      )}
      {data.status === 'different' && (
        <Notice text="This looks like a different folder: most of the files Daykey knew aren’t here. Nothing is marked as deleted.">
          <Button size="sm" onClick={choose}>Choose folder</Button>
          <Button variant="quiet" size="sm" onClick={() => team?.adopt(show.id)}>Use this folder</Button>
        </Notice>
      )}
      {data.status === 'toomany' && (
        <Notice text={`This folder has more than ${data.max.toLocaleString('en-US')} files, so Daykey stopped following it. It goes on when there are fewer, or you can choose a smaller folder.`}>
          <Button size="sm" onClick={choose}>Choose folder</Button>
        </Notice>
      )}
      {error && <p role="alert" className="field-error team-error">{error}</p>}
      {restarted && <p className="quiet-line">The saved history couldn’t be read, so it starts again from here.</p>}

      {items.length > 0 ? (
        <div className="team-list" data-rows>
          {items.map((i) => {
            if (i.type === 'day') return <h3 key={`d${i.day}`} className="team-day">{dayLabel(i.day)}</h3>
            if (i.type === 'new') return <p key="new" className="team-new"><span>New since {moment(i.since)}</span></p>
            return <Row key={i.e.id} id={show.id} e={i.e} />
          })}
        </div>
      ) : data.status === 'ok' && <p className="quiet-line">No changes yet. Anything added, changed, moved or deleted in the folder shows up here.</p>}
      {data.total > data.entries.length
        ? <Button variant="quiet" size="sm" className="team-more" onClick={() => setLimit((n) => n + PAGE)}>Show older changes</Button>
        : items.length > 0 && <p className="quiet-line team-end">Following since {moment(data.linkedAt)}</p>}
    </section>
  )
}

function Notice({ text, children }: { text: string; children: ReactNode }) {
  return (
    <div className="team-notice" role="status">
      <p>{text}</p>
      <div className="team-notice-actions">{children}</div>
    </div>
  )
}

async function act(what: 'open' | 'show' | 'path', id: string, entry: string, name: string | undefined, title: string) {
  const r = await team?.[what](id, entry, name)
  const { notify } = useStore.getState()
  if (!r) return
  if (!r.ok) notify(r.error === 'noapp' ? `Windows has no app set up to open “${title}”` : `“${title}” isn’t there any more`)
  else if (r.revealed) notify(`Daykey doesn’t run programs from a team folder. “${title}” is shown in its folder`)
  else if (what === 'path') notify('Copied the path')
}

function Tools({ id, entry, name, title }: { id: string; entry: string; name?: string; title: string }) {
  return (
    <span className="team-tools">
      <IconButton label={`Show “${title}” in its folder`} className="subtle" onClick={() => act('show', id, entry, name, title)}><FolderOpen size={14} /></IconButton>
      <IconButton label={`Copy the path of “${title}”`} className="subtle" onClick={() => act('path', id, entry, name, title)}><Copy size={14} /></IconButton>
    </span>
  )
}

function Row({ id, e }: { id: string; e: TeamEntry }) {
  const [open, setOpen] = useState(false)
  const folder = e.kind.startsWith('folder')
  const batch = !!e.count && !folder
  const Icon = ICONS[e.kind]
  const onKey = (k: KeyboardEvent<HTMLElement>) => { rowNav(k) }
  const cells = (
    <>
      <Icon size={15} strokeWidth={1.75} aria-hidden className="team-icon" />
      <span className="team-name">{entryTitle(e)}</span>
      <span className="team-what">{changeText(e)}{folder && `, ${e.count!.toLocaleString('en-US')} files`}</span>
      <span className="team-dir">{folderOf(e.path)}</span>
      {e.closed
        ? <span className="team-when" title={`Changed while Daykey was closed. Noticed at ${clock(e.at)}`}>while closed</span>
        : <time className="team-when mono" dateTime={e.at} title={e.mtime ? `File dated ${format(new Date(e.mtime), 'd MMM yyyy, HH:mm')}` : undefined}>{clock(e.at)}</time>}
    </>
  )
  if (batch) {
    return (
      <div>
        <div className="team-row">
          <button type="button" className="team-main" data-row aria-expanded={open} onClick={() => setOpen((v) => !v)} onKeyDown={onKey}>{cells}</button>
          <span className="team-tools"><ChevronRight size={14} className={`team-chevron ${open ? 'open' : ''}`} aria-hidden /></span>
        </div>
        <AnimatePresence initial={false}>
          {open && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.15, ease: EASE_OUT } }} exit={{ opacity: 0, transition: { duration: 0.06, ease: EASE_IN } }}>
              <Names id={id} e={e} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    )
  }
  if (!e.here) {
    return (
      <div className="team-row gone" tabIndex={0} data-row onKeyDown={onKey}>
        <div className="team-main">{cells}</div>
        <span className="team-tools" />
      </div>
    )
  }
  return (
    <div className="team-row">
      <button type="button" className="team-main" data-row onClick={() => act('open', id, e.id, undefined, baseName(e.here!))} onKeyDown={onKey} title={e.program ? 'A program or script. Shows it in its folder' : e.here}>{cells}</button>
      <Tools id={id} entry={e.id} title={baseName(e.here)} />
    </div>
  )
}

/** The files of a batch, loaded when it opens. */
function Names({ id, e }: { id: string; e: TeamEntry }) {
  const rev = useTeams((s) => s.rev[id] ?? 0)
  const [names, setNames] = useState<TeamName[] | null>(null)
  useEffect(() => {
    let live = true
    team?.names(id, e.id).then((n) => { if (live) setNames(n) })
    return () => { live = false }
  }, [id, e.id, e.count, rev])
  if (!names) return null
  return (
    <ul className="team-names">
      {names.map((n) => {
        const title = baseName(n.path)
        const text = <><span className="team-name">{title}</span>{n.from && <span className="team-what">{changeText({ kind: e.kind, path: n.path, from: n.from })}</span>}</>
        return (
          <li key={n.path} className="team-row">
            {n.here
              ? <button type="button" className="team-main" title={n.program ? 'A program or script. Shows it in its folder' : undefined} onClick={() => act('open', id, e.id, n.path, title)}>{text}</button>
              : <span className="team-main gone">{text}</span>}
            {n.here ? <Tools id={id} entry={e.id} name={n.path} title={title} /> : <span className="team-tools" />}
          </li>
        )
      })}
      {e.count! > names.length && <li className="quiet-line">{(e.count! - names.length).toLocaleString('en-US')} more not listed</li>}
    </ul>
  )
}
