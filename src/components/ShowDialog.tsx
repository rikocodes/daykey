import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { useWorkspace } from '../lib/workspace'
import type { Show, TapeColor } from '../types'
import { TeamField } from './TeamField'
import { HUES, HUE_NAMES } from '../lib/theme'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Button, Modal } from './ui'

const CURRENCIES = ['EUR', 'USD', 'GBP', 'CAD', 'AUD', 'INR', 'MAD', 'JPY']

export function ShowDialog({ id, onClose }: { id: string | 'new'; onClose: () => void }) {
  const existing = useStore((s) => (id === 'new' ? null : s.shows.find((x) => x.id === id) ?? null))
  const addShow = useStore((s) => s.addShow)
  const updateShow = useStore((s) => s.updateShow)
  const notify = useStore((s) => s.notify)
  const { vocab, modules, role } = useWorkspace()
  const noun = vocab.project.toLowerCase()
  // A new project starts on the first hue no other project wears, so two are never the same by default.
  const freeHue = useStore((s) => {
    const worn = new Set(s.shows.filter((x) => !x.archived).map((x) => x.tape))
    const order: TapeColor[] = ['blue', ...(Object.keys(HUES) as TapeColor[])]
    return order.find((c) => !worn.has(c)) ?? 'blue'
  })
  const [f, setF] = useState<Omit<Show, 'id'>>(
    existing ?? { name: '', client: '', tape: freeHue, dayRate: 400, currency: 'EUR', hoursPerDay: 10 },
  )
  const up = (p: Partial<Show>) => setF((x) => ({ ...x, ...p }))
  const valid = f.name.trim().length > 0

  // On the window: an Undo in the toast takes focus out of the form, and Escape still closes it.
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])

  const save = () => {
    if (!valid) return
    if (existing) updateShow({ id: existing.id, ...f })
    else {
      addShow({ ...f, name: f.name.trim() })
      notify(`Added ${f.name.trim()}`)
    }
    onClose()
  }

  return (
    <Modal label={existing ? `Edit ${noun}` : `Add ${noun}`} onClose={onClose} className="dialog">
      <form className="contents" onSubmit={(e) => { e.preventDefault(); save() }}>
        <h2 className="dialog-title">{existing ? `Edit ${noun}` : `Add ${noun}`}</h2>
        <p className="dialog-sub">Its color marks every task{modules.tracker !== 'none' ? `, ${vocab.newItem}` : ''}{modules.time ? ' and hour' : ''} you log for it.</p>
        <label className="field">
          <span>{vocab.project} name</span>
          <Input autoFocus className="input" value={f.name} placeholder={role.industry === 'games' ? 'Project Ember' : 'Northlight'} onChange={(e) => up({ name: e.target.value })} />
        </label>
        <label className="field">
          <span>{role.industry === 'games' ? 'Studio' : 'Client or studio'}</span>
          <Input className="input" value={f.client} placeholder="Optional" onChange={(e) => up({ client: e.target.value })} />
        </label>
        <div className="field">
          <span>Color</span>
          <div className="swatches" role="radiogroup" aria-label={`${vocab.project} color`}>
            {(Object.keys(HUES) as TapeColor[]).map((c) => (
              <button
                type="button"
                key={c}
                role="radio"
                aria-checked={f.tape === c}
                aria-label={HUE_NAMES[c]}
                className={`swatch ${f.tape === c ? 'on' : ''}`}
                style={{ background: HUES[c] }}
                onClick={() => up({ tape: c })}
              />
            ))}
          </div>
        </div>
        {modules.time && <div className="field-row">
          {modules.billing && <><label className="field">
            <span>Day rate</span>
            <Input className="input mono" type="number" min={0} value={f.dayRate} onChange={(e) => up({ dayRate: +e.target.value })} />
          </label>
          <label className="field">
            <span>Currency</span>
            <NativeSelect className="select" value={f.currency} onChange={(e) => up({ currency: e.target.value })}>
              {CURRENCIES.map((c) => <NativeSelectOption key={c}>{c}</NativeSelectOption>)}
            </NativeSelect>
          </label></>}
          <label className="field">
            <span>Hours per day</span>
            <Input className="input mono" type="number" min={1} max={24} value={f.hoursPerDay} onChange={(e) => up({ hoursPerDay: Math.max(1, +e.target.value) })} />
          </label>
        </div>}
        {existing && !existing.archived && <TeamField id={existing.id} name={existing.name} noun={noun} />}
        <div className="dialog-actions">
          {existing && (
            <Button variant="quiet" type="button" style={{ marginRight: 'auto' }} onClick={() => { updateShow({ id: existing.id, archived: true }); onClose() }}>
              Archive {noun}
            </Button>
          )}
          <Button type="button" onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" disabled={!valid}>{existing ? 'Save changes' : `Add ${noun}`}</Button>
        </div>
      </form>
    </Modal>
  )
}
