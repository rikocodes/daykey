import { useRef, useState, type DragEvent } from 'react'
import { AnimatePresence } from 'motion/react'
import { ExternalLink, FolderOpen, FolderSync, HardDrive, Link, Paperclip, Plug, X } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { useStore, type FileTarget } from '../store'
import { fmtBytes, hasDesktop, isStorage, providerById, storage } from '../lib/connections'
import { BrandIcon } from '../lib/brands'
import type { Attachment } from '../types'
import { IconButton, Button } from './ui'
import { changeWord } from '../lib/team'
import { format, isToday, parseISO } from 'date-fns'
import { LinkForm, MegaPicker } from './CloudPicker'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useTeamFiles, useTeams } from './useTeam'

const DEST_KEY = 'dailies-attach-dest'

function FileIcon({ where }: { where: Attachment['where'] }) {
  if (where === 'local') return <span className="file-icon local" aria-hidden><HardDrive size={12} strokeWidth={1.75} /></span>
  return <BrandIcon id={where} size={18} />
}

/** Files on a task, shot or note: upload to Google Drive or MEGA, or link one on this computer. */
export function Attachments({ target, files = [] }: { target: FileTarget; files?: Attachment[] }) {
  const clouds = useStore(useShallow((s) => s.connections.filter((c) => isStorage(c.provider))))
  const transfers = useStore(useShallow((s) => Object.values(s.transfers).filter((t) => t.kind === 'upload' && t.target?.kind === target.kind && t.target.id === target.id)))
  const opening = useStore(useShallow((s) => Object.values(s.transfers).filter((t) => t.kind === 'open').map((t) => t.id)))
  const { attachFiles, addAttachments, removeAttachment, openAttachment, copyToTeam, set } = useStore(useShallow((s) => ({ attachFiles: s.attachFiles, addAttachments: s.addAttachments, removeAttachment: s.removeAttachment, openAttachment: s.openAttachment, copyToTeam: s.copyToTeam, set: s.set })))
  // The team folder of the project this belongs to.
  const project = useStore((s) => (target.kind === 'task' ? s.tasks : target.kind === 'shot' ? s.shots : s.notes).find((x) => x.id === target.id)?.showId ?? null)
  const teamId = useTeams((s) => s.folders.find((f) => f.id === project && f.status === 'ok')?.id ?? null)
  const inTeam = useTeamFiles(files.filter((f) => f.where === 'local').map((f) => f.ref))
  const [menu, setMenu] = useState(false)
  // The picker that is open: the link form, or a MEGA connection's files.
  const [sheet, setSheet] = useState<'link' | { mega: string } | null>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const [drag, setDrag] = useState(false)
  const depth = useRef(0)

  // Dropped files go where the last upload went, else the first cloud, else stay linked locally.
  const saved = localStorage.getItem(DEST_KEY)
  const dest = clouds.find((c) => c.id === saved)?.id ?? (saved === 'local' ? 'local' : clouds[0]?.id ?? 'local')
  const destName = dest === 'local' ? null : clouds.find((c) => c.id === dest)
  const destLabel = destName ? providerById(destName.provider).name : 'this computer'

  const pickInto = async (where: string) => {
    setMenu(false)
    localStorage.setItem(DEST_KEY, where)
    const picked = await storage.pick()
    if (picked.length) attachFiles(target, where, picked)
  }

  const pickToTeam = async () => {
    setMenu(false)
    const picked = await storage.pick()
    if (picked.length && teamId) copyToTeam(target, teamId, picked)
  }

  const openSheet = (s: 'link' | { mega: string }) => { setMenu(false); setSheet(s) }
  const closeSheet = () => { setSheet(null); btn.current?.focus() }
  const megaConn = sheet && sheet !== 'link' ? clouds.find((c) => c.id === sheet.mega) : undefined

  const isFiles = (e: DragEvent) => hasDesktop && e.dataTransfer.types.includes('Files')
  const onDrop = async (e: DragEvent) => {
    if (!isFiles(e)) return
    e.preventDefault()
    depth.current = 0
    setDrag(false)
    const list = await storage.describe([...e.dataTransfer.files])
    if (list.length) attachFiles(target, dest, list)
  }

  if (!hasDesktop && files.length === 0) return null

  return (
    <div
      className={`files ${drag ? 'drag' : ''}`}
      onDragEnter={(e) => { if (isFiles(e)) { depth.current++; setDrag(true) } }}
      onDragLeave={(e) => { if (isFiles(e) && --depth.current <= 0) { depth.current = 0; setDrag(false) } }}
      onDragOver={(e) => { if (isFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' } }}
      onDrop={onDrop}
    >
      <div className="files-head">
        <span className="files-label">Files{files.length > 0 && <span className="num"> {files.length}</span>}</span>
        {hasDesktop && (
          <div className="attach">
            {/* Not modal: a pick can open a dialog, and a modal menu would leave the page unclickable. */}
            <DropdownMenu open={menu} onOpenChange={setMenu} modal={false}>
              <DropdownMenuTrigger asChild>
                <Button variant="quiet" size="sm" ref={btn} type="button">
                  <Paperclip size={13} /> Attach file
                </Button>
              </DropdownMenuTrigger>
              <AttachMenu clouds={clouds} onPick={pickInto} onTeam={teamId ? pickToTeam : null} onMega={(id) => openSheet({ mega: id })} onLink={() => openSheet('link')} onConnect={() => { setMenu(false); set({ settings: 'apps' }) }} />
            </DropdownMenu>
          </div>
        )}
      </div>

      {(files.length > 0 || transfers.length > 0) && (
        <ul className="file-list">
          {files.map((f) => {
            const busy = opening.find((id) => id === 'open:' + f.id)
            return (
              <li key={f.id} className="file-row">
                <button type="button" className="file-open" onClick={() => openAttachment(f)} title={f.where === 'local' ? f.ref : f.linked ? f.url : `Open from ${providerById(f.where).name}`}>
                  <FileIcon where={f.where} />
                  <span className="file-name">{f.name}</span>
                  <span className="file-size num">{busy ? <OpenProgress id={busy} /> : f.linked ? 'Link' : inTeam[f.ref]?.change ? <TeamChange {...inTeam[f.ref].change!} /> : fmtBytes(f.size)}</span>
                </button>
                {f.where === 'local'
                  ? <IconButton label={`Show “${f.name}” in folder`} className="subtle" onClick={() => storage.reveal(f.ref)}><FolderOpen size={14} /></IconButton>
                  : <IconButton label={`Open “${f.name}”`} className="subtle" onClick={() => openAttachment(f)}><ExternalLink size={14} /></IconButton>}
                <IconButton label={`Remove “${f.name}”`} className="subtle" onClick={() => removeAttachment(target, f.id)}><X size={14} /></IconButton>
              </li>
            )
          })}
          {transfers.map((t) => {
            const pct = t.total ? Math.min(100, Math.round((t.sent / t.total) * 100)) : 0
            return (
              <li key={t.id} className="file-row uploading" aria-live="polite">
                <span className="file-open">
                  <span className="file-icon local" aria-hidden><Paperclip size={12} /></span>
                  <span className="file-name">{t.name}</span>
                  <span className="file-size num">{pct < 100 ? `${pct}%` : 'Finishing…'}</span>
                </span>
                <span className="file-bar" aria-hidden><span style={{ transform: `scaleX(${pct / 100})` }} /></span>
              </li>
            )
          })}
        </ul>
      )}

      {hasDesktop && files.length === 0 && transfers.length === 0 && !drag && (
        <p className="files-empty">Drop files here to {dest === 'local' ? 'link them from this computer' : `upload them to ${destLabel}`}</p>
      )}
      <AnimatePresence>
        {sheet === 'link' && (
          <LinkForm
            key="link"
            onClose={closeSheet}
            onAttach={(l, name) => { addAttachments(target, [{ where: l.where, ref: l.ref, url: l.url, name, size: 0, linked: true }]); closeSheet() }}
          />
        )}
        {megaConn && (
          <MegaPicker
            key="mega"
            connId={megaConn.id}
            account={megaConn.account || megaConn.name}
            attached={new Set(files.filter((f) => f.where === 'mega' && !f.linked).map((f) => f.ref))}
            onClose={closeSheet}
            onAttach={(list) => { addAttachments(target, list.map((f) => ({ where: 'mega', connId: megaConn.id, ref: f.id, name: f.name, size: f.size }))); closeSheet() }}
          />
        )}
      </AnimatePresence>
      {drag && <p className="files-drop">Drop to {dest === 'local' ? 'link from this computer' : `upload to ${destLabel}`}</p>}
    </div>
  )
}

/** What last happened to this file in the team folder. */
function TeamChange({ kind, at }: { kind: Parameters<typeof changeWord>[0]; at: string }) {
  const d = parseISO(at)
  return <span className="file-change">{changeWord(kind)} <span className="mono">{format(d, isToday(d) ? 'HH:mm' : 'd MMM')}</span></span>
}

function OpenProgress({ id }: { id: string }) {
  const t = useStore((s) => s.transfers[id])
  if (!t || !t.total) return <>Opening…</>
  const pct = Math.round((t.sent / t.total) * 100)
  return <>{pct < 100 ? `Downloading ${pct}%` : 'Opening…'}</>
}

function AttachMenu({ clouds, onPick, onTeam, onMega, onLink, onConnect }: {
  clouds: { id: string; provider: 'gdrive' | 'mega' | string; name: string; account: string }[]
  onPick: (where: string) => void
  onTeam: (() => void) | null
  onMega: (connId: string) => void
  onLink: () => void
  onConnect: () => void
}) {
  return (
    <DropdownMenuContent align="end" className="attach-menu min-w-[260px]">
      {clouds.map((c) => (
        <DropdownMenuItem key={c.id} className="menu-item" onSelect={() => onPick(c.id)}>
          <BrandIcon id={c.provider as 'gdrive' | 'mega'} size={18} />
          <span className="menu-text">
            <span>Upload to {providerById(c.provider as 'gdrive').name}</span>
            {(c.account || c.name) && <span className="menu-sub">{c.account || c.name}</span>}
          </span>
        </DropdownMenuItem>
      ))}
      {onTeam && (
        <DropdownMenuItem className="menu-item" onSelect={onTeam}>
          <span className="file-icon local" aria-hidden><FolderSync size={12} strokeWidth={1.75} /></span>
          <span className="menu-text">
            <span>Copy to team folder</span>
            <span className="menu-sub">Everyone it’s shared with can open it</span>
          </span>
        </DropdownMenuItem>
      )}
      {(clouds.length > 0 || onTeam) && <DropdownMenuSeparator />}
      {clouds.filter((c) => c.provider === 'mega').map((c) => (
        <DropdownMenuItem key={c.id} className="menu-item" onSelect={() => onMega(c.id)}>
          <BrandIcon id="mega" size={18} />
          <span className="menu-text">
            <span>Choose from MEGA</span>
            <span className="menu-sub">A file that’s already there</span>
          </span>
        </DropdownMenuItem>
      ))}
      <DropdownMenuItem className="menu-item" onSelect={onLink}>
        <span className="file-icon local" aria-hidden><Link size={12} strokeWidth={1.75} /></span>
        <span className="menu-text">
          <span>Paste a Drive or MEGA link</span>
          <span className="menu-sub">Opens in your browser</span>
        </span>
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem className="menu-item" onSelect={() => onPick('local')}>
        <span className="file-icon local" aria-hidden><HardDrive size={12} strokeWidth={1.75} /></span>
        <span className="menu-text">
          <span>Link a file on this computer</span>
          <span className="menu-sub">Opens from where it is. Nothing is uploaded</span>
        </span>
      </DropdownMenuItem>
      {clouds.length === 0 && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="menu-item" onSelect={onConnect}>
            <span className="file-icon" aria-hidden><Plug size={12} strokeWidth={1.75} /></span>
            <span className="menu-text"><span>Connect Google Drive or MEGA</span></span>
          </DropdownMenuItem>
        </>
      )}
    </DropdownMenuContent>
  )
}
