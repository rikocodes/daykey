import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { useWorkspace } from '../lib/workspace'
import { FIELD_LABEL, guessMapping, parseTable, planImport, readRows, type Field } from '../lib/shotImport'
import { Button, Modal, ShowSelect } from './ui'
import { Textarea } from '@/components/ui/textarea'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'

const FIELDS = Object.keys(FIELD_LABEL) as Field[]

export function ImportShots({ onClose }: { onClose: () => void }) {
  const s = useStore()
  const { vocab, modules, role } = useWorkspace()
  const assets = modules.tracker === 'assets'
  const noun = vocab.newItem
  const [table, setTable] = useState<string[][] | null>(null)
  const [mapping, setMapping] = useState<Field[]>([])
  const [showId, setShowId] = useState<string | null>(s.showFilter ?? s.shows.find((x) => !x.archived)?.id ?? null)
  const [paste, setPaste] = useState('')
  const [error, setError] = useState('')

  const load = (text: string) => {
    const t = parseTable(text)
    if (t.length < 2) return setError('That needs a header row and at least one row under it.')
    setError('')
    setTable(t)
    setMapping(guessMapping(t[0]))
  }

  const pick = async (file: File) => {
    if (/\.(xlsx|xls|numbers|ods)$/i.test(file.name)) return setError('Save the sheet as CSV first, or copy the cells and paste them below.')
    if (file.size > 5_000_000) return setError('That file is over 5 MB. Export just the sheet with your list.')
    load(await file.text())
  }

  const rows = useMemo(() => (table && mapping.includes('code') ? readRows(table, mapping) : []), [table, mapping])
  const plan = useMemo(() => (showId ? planImport(rows, s.shots, s.shows, showId) : null), [rows, s.shots, s.shows, showId])
  const count = plan ? plan.add.length + plan.update.length : 0

  const run = () => {
    if (!plan || !count) return
    const before = useStore.getState().shots
    for (const x of plan.update) s.updateShot(x)
    for (const x of plan.add) s.addShot({ kind: assets ? 'asset' : 'shot', task: role.taskTypes[0], ...x })
    const parts = [plan.add.length && `${plan.add.length} added`, plan.update.length && `${plan.update.length} updated`].filter(Boolean)
    s.notify(`Imported: ${parts.join(', ')}`, () => useStore.setState({ shots: before }))
    onClose()
  }

  return (
    <Modal label={`Import a ${noun} list`} onClose={onClose} className="dialog dialog-sheet">
        <h2 className="dialog-title">Import {assets ? 'an asset' : 'a shot'} list</h2>
        {!showId ? (
          <p className="dialog-sub">Add a {vocab.project.toLowerCase()} first. Every {noun} belongs to one.</p>
        ) : !table ? (
          <>
            <p className="dialog-sub">Use the sheet your client sent: a CSV file, or cells copied from Google Sheets or Excel, header row included.</p>
            <label className="field">
              <span>CSV file</span>
              <input autoFocus type="file" className="file-input" accept=".csv,.tsv,.txt,text/csv" onChange={(e) => e.target.files?.[0] && pick(e.target.files[0])} />
            </label>
            <label className="field">
              <span>Or paste the cells</span>
              <Textarea className="textarea mono" rows={6} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'Shot\tFrames\tStatus\tBid days'} />
            </label>
          </>
        ) : (
          <>
            <p className="dialog-sub">Check what each column means. A {noun} with the same code is updated, not added twice.</p>
            <div className="sheet-map">
              <table className="table">
                <thead>
                  <tr>
                    {table[0].map((h, i) => (
                      <th key={i}>
                        <span className="sheet-head truncate">{h || `Column ${i + 1}`}</span>
                        <NativeSelect
                          className="select"
                          aria-label={`Column ${h || i + 1} is`}
                          value={mapping[i]}
                          onChange={(e) => setMapping(mapping.map((m, j) => (j === i ? (e.target.value as Field) : m === e.target.value ? 'skip' : m)))}
                        >
                          {FIELDS.map((f) => <NativeSelectOption key={f} value={f}>{FIELD_LABEL[f]}</NativeSelectOption>)}
                        </NativeSelect>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {table.slice(1, 5).map((r, i) => (
                    <tr key={i}>{table[0].map((_, j) => <td key={j} className={mapping[j] === 'skip' ? 'dim' : ''}>{r[j]}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
            <label className="field">
              <span>{mapping.includes('project') ? `${vocab.project} for rows without a matching name` : `Import into`}</span>
              <ShowSelect value={showId} onChange={setShowId} allowNone={false} />
            </label>
            <p className="sheet-summary" aria-live="polite">
              {!mapping.includes('code')
                ? 'Mark the column that holds the code to continue.'
                : `${plan!.add.length} new, ${plan!.update.length} to update${table.length - 1 - rows.length > 0 ? `, ${table.length - 1 - rows.length} rows without a code skipped` : ''}.`}
              {!!plan?.unknown.length && ` No ${vocab.project.toLowerCase()} named ${plan.unknown.slice(0, 3).join(', ')}, so those rows go to the one above.`}
            </p>
          </>
        )}
        {error && <p className="field-error" role="alert">{error}</p>}
        <div className="dialog-actions">
          {table && <Button variant="quiet" className="to-left" onClick={() => setTable(null)}>Choose another list</Button>}
          <Button onClick={onClose}>Cancel</Button>
          {!table ? (
            <Button variant="primary" disabled={!paste.trim() || !showId} onClick={() => load(paste)}>Read pasted cells</Button>
          ) : (
            <Button variant="primary" disabled={!count} onClick={run}>Import {count || ''} {count === 1 ? noun : `${noun}s`}</Button>
          )}
        </div>
      </Modal>
  )
}
