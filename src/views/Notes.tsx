import { format, parseISO } from 'date-fns'
import { Plus, Trash2 } from 'lucide-react'
import { useData } from '../store'
import { Button, Empty, ShowDot, ShowSelect, ViewHeader } from '../components/ui'
import { Attachments } from '../components/Attachments'

export function Notes() {
  const s = useData()
  const list = s.notes.filter((n) => !s.showFilter || n.showId === s.showFilter).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  const current = s.notes.find((n) => n.id === s.selectedNoteId) ?? list[0]

  return (
    <div className="notes-page">
      <aside className="notes-list">
        <ViewHeader title="Notes">
          <Button size="sm" variant="primary" onClick={() => s.addNote({ showId: s.showFilter })}><Plus size={14} /> New</Button>
        </ViewHeader>
        {list.length === 0 && <p className="quiet-line pad">No notes yet. Keep supervisor feedback, farm settings or shot lists here.</p>}
        {list.map((n) => (
          <button key={n.id} className={`note-item ${current?.id === n.id ? 'on' : ''}`} onClick={() => s.set({ selectedNoteId: n.id })}>
            <span className="note-title">
              <ShowDot show={s.shows.find((x) => x.id === n.showId)} /> {n.title || 'Untitled note'}
            </span>
            <span className="note-snippet">{n.body.split('\n').find((l) => l.trim()) ?? 'Empty'}</span>
            <span className="note-date">{format(parseISO(n.updatedAt), 'd MMM, HH:mm')}</span>
          </button>
        ))}
      </aside>
      <section className="note-editor">
        {current ? (
          <>
            <div className="note-bar">
              <ShowSelect value={current.showId} onChange={(v) => s.updateNote({ id: current.id, showId: v })} />
              <span className="dim">Edited {format(parseISO(current.updatedAt), 'd MMM, HH:mm')}</span>
              <Button size="sm" variant="quiet" className="push" onClick={() => s.removeNote(current.id)}><Trash2 size={13} /> Delete note</Button>
            </div>
            <input className="note-title-input" placeholder="Title" value={current.title} onChange={(e) => s.updateNote({ id: current.id, title: e.target.value })} />
            <textarea className="note-body" placeholder="Start writing…" value={current.body} onChange={(e) => s.updateNote({ id: current.id, body: e.target.value })} spellCheck />
            <div className="note-files"><Attachments target={{ kind: 'note', id: current.id }} files={current.files} /></div>
          </>
        ) : (
          <Empty title="Nothing selected" body="Create a note to start writing." action={<Button variant="primary" onClick={() => s.addNote()}><Plus size={14} /> New note</Button>} />
        )}
      </section>
    </div>
  )
}
