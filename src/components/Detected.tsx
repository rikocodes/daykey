import { format, isWithinInterval, parseISO } from 'date-fns'
import { Plus, X } from 'lucide-react'
import { useData } from '../store'
import { MIN_BLOCK_MIN, alreadyLogged, blockMinutes } from '../lib/activity'
import { fmtMinutes } from '../lib/util'
import { Button, IconButton } from './ui'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'

/** Work seen in 3D apps, waiting to be added to the time log. */
export function Detected({ interval }: { interval: { start: Date; end: Date } }) {
  const s = useData()
  const blocks = s.activity
    .filter((b) => b.state === 'new' && blockMinutes(b) >= MIN_BLOCK_MIN && isWithinInterval(parseISO(b.start), interval))
    .filter((b) => !s.showFilter || b.showId === s.showFilter || !b.showId)
    .sort((a, b) => b.start.localeCompare(a.start))

  if (!s.tracking && !blocks.length) {
    return (
      <p className="quiet-line">
        Daykey can note which file is open in Blender, Maya, Unreal and other 3D apps, and suggest the hours.{' '}
        <button className="link" onClick={() => s.set({ settings: 'links' })}>Set up activity tracking</button>
      </p>
    )
  }

  const ready = blocks.filter((b) => b.showId && !alreadyLogged(b, s.time))

  return (
    <section>
      <div className="side-head">
        <h2 className="section-title">Seen in your apps <span className="count num">{blocks.length}</span></h2>
        {ready.length > 1 && <Button size="sm" onClick={() => s.addActivity(ready.map((b) => b.id))}><Plus size={13} /> Add all {ready.length} matched</Button>}
      </div>
      {!blocks.length ? (
        <p className="quiet-line">Nothing waiting. Work of {MIN_BLOCK_MIN} minutes or more in a 3D app shows up here.</p>
      ) : (
        <div className="entries">
          {blocks.map((b) => {
            const logged = alreadyLogged(b, s.time)
            return (
              <div key={b.id} className="detected">
                <span className="mono">{format(parseISO(b.start), 'EEE d · HH:mm')}–{format(parseISO(b.end), 'HH:mm')}</span>
                <span className="entry-what" title={b.title}>{b.app} <span className="dim">{b.title}</span></span>
                <span className="mono r">{fmtMinutes(blockMinutes(b))}</span>
                <NativeSelect
                  className="select"
                  aria-label={`Where to log ${b.title}`}
                  value={b.shotId ? `s:${b.shotId}` : b.showId ? `p:${b.showId}` : ''}
                  onChange={(e) => {
                    const [kind, id] = e.target.value.split(':')
                    const shot = kind === 's' ? s.shots.find((x) => x.id === id) : undefined
                    s.updateActivity({ id: b.id, shotId: shot?.id ?? null, showId: shot ? shot.showId : id || null })
                  }}
                >
                  <NativeSelectOption value="">Choose where</NativeSelectOption>
                  {s.shows.filter((x) => !x.archived).map((show) => (
                    <optgroup key={show.id} label={show.name}>
                      <NativeSelectOption value={`p:${show.id}`}>{show.name}</NativeSelectOption>
                      {s.shots.filter((x) => x.showId === show.id).map((x) => <NativeSelectOption key={x.id} value={`s:${x.id}`}>{x.code}</NativeSelectOption>)}
                    </optgroup>
                  ))}
                </NativeSelect>
                {logged ? <span className="field-help">Already logged</span> : <Button size="sm" disabled={!b.showId} onClick={() => s.addActivity([b.id])}>Add</Button>}
                <IconButton label="Dismiss" onClick={() => s.updateActivity({ id: b.id, state: 'dismissed' })}><X size={13} /></IconButton>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
