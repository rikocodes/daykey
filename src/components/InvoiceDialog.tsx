import { useMemo, useState } from 'react'
import { addDays, parseISO } from 'date-fns'
import { useStore } from '../store'
import { useWorkspace } from '../lib/workspace'
import { DEFAULT_TERMS, amount, buildLines, extraLine, nextNumber, totals } from '../lib/invoice'
import { saveInvoicePdf } from '../lib/pdf'
import { dayKey, uid } from '../lib/util'
import type { BillingTerms, Invoice, InvoiceMode } from '../types'
import { Button, Modal, Segmented, ShowSelect } from './ui'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'

const localDay = (iso: string) => dayKey(parseISO(iso))

export function InvoiceDialog({ initialShowId, from: from0, to: to0, onClose }: { initialShowId: string | null; from: string; to: string; onClose: () => void }) {
  const s = useStore()
  const { vocab } = useWorkspace()
  const billable = s.shows.filter((x) => !x.archived)
  const [showId, setShowId] = useState(initialShowId ?? billable.find((x) => s.time.some((e) => e.showId === x.id && !e.invoiceId))?.id ?? billable[0]?.id ?? '')
  const show = s.shows.find((x) => x.id === showId)
  const [from, setFrom] = useState(from0)
  const [to, setTo] = useState(to0)
  const [terms, setTerms] = useState<BillingTerms>(() => ({ ...DEFAULT_TERMS, billTo: show?.client ?? '', ...show?.billing }))
  const [prices, setPrices] = useState<Record<string, number>>({})
  const [extra, setExtra] = useState({ label: '', amount: '' })
  const [number, setNumber] = useState(() => nextNumber(s.invoices))
  const [due, setDue] = useState(dayKey(addDays(new Date(), 30)))
  const [business, setBusiness] = useState(s.business)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const up = (p: Partial<BillingTerms>) => setTerms((t) => ({ ...t, ...p }))

  const pickShow = (id: string) => {
    const next = s.shows.find((x) => x.id === id)
    setShowId(id)
    setTerms({ ...DEFAULT_TERMS, billTo: next?.client ?? '', ...next?.billing })
    setPrices({})
  }

  const inRange = s.time.filter((e) => e.showId === showId && localDay(e.start) >= from && localDay(e.start) <= to)
  const entries = inRange.filter((e) => !e.invoiceId)
  const billed = inRange.length - entries.length
  const days = new Set(entries.map((e) => localDay(e.start)))
  const sameDayBilled = s.time.some((e) => e.showId === showId && e.invoiceId && days.has(localDay(e.start)))
  const shotIds = [...new Set(entries.map((e) => e.shotId).filter(Boolean))] as string[]
  const unshotted = entries.some((e) => !e.shotId)

  const lines = useMemo(() => {
    if (!show) return []
    const out = buildLines(entries, show, s.shots, terms, prices)
    if (extra.label.trim() && +extra.amount) out.push(extraLine(extra.label.trim(), +extra.amount))
    return out
  }, [show, entries, s.shots, terms, prices, extra])
  const t = totals(lines, terms.taxPct)
  const money = (v: number) => amount(v, show?.currency ?? 'EUR')

  const missing = !show ? `Add a ${vocab.project.toLowerCase()} first.`
    : !lines.length ? (terms.mode === 'shot' ? 'Enter a price for at least one shot.' : !entries.length ? 'No unbilled time in these dates.' : `Set a day rate on this ${vocab.project.toLowerCase()} first.`)
    : t.total <= 0 ? `Set a day rate on this ${vocab.project.toLowerCase()} first.`
    : !business.from.trim() ? 'Fill in your details.'
    : !terms.billTo.trim() ? 'Fill in who you’re billing.'
    : !number.trim() ? 'Give the invoice a number.'
    : s.invoices.some((i) => i.number === number.trim()) ? 'That number is already used.' : ''

  const create = async () => {
    if (missing || !show) return
    setBusy(true)
    const inv: Invoice = {
      id: uid(), number: number.trim(), showId: show.id, issued: dayKey(new Date()), due, periodFrom: from, periodTo: to,
      currency: show.currency, lines, taxPct: terms.taxPct, billTo: terms.billTo, note,
    }
    s.createInvoice(inv, entries.map((e) => e.id), terms, business)
    const res = await saveInvoicePdf(inv, business, show.name)
    s.notify(res === 'saved' ? `Saved invoice ${inv.number}` : res === 'failed' ? `Invoice ${inv.number} was created, but the PDF didn’t save. Try Save PDF in the list` : `Created invoice ${inv.number}`)
    onClose()
  }

  return (
    <Modal label="New invoice" onClose={onClose} className="dialog dialog-sheet dialog-invoice">
      <form className="contents" onSubmit={(e) => { e.preventDefault(); create() }}>
        <h2 className="dialog-title">New invoice</h2>

        <div className="field-row">
          <label className="field"><span>{vocab.project}</span><ShowSelect value={showId} onChange={(v) => v && pickShow(v)} allowNone={false} /></label>
          <label className="field"><span>Work from</span><Input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="field"><span>To</span><Input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        </div>

        <div className="field">
          <span>Bill</span>
          <Segmented<InvoiceMode> value={terms.mode} onChange={(mode) => up({ mode })} options={[{ value: 'day', label: 'By the day' }, { value: 'hour', label: 'By the hour' }, { value: 'shot', label: 'Per shot' }]} />
        </div>

        {terms.mode === 'day' && (
          <div className="field-row">
            <label className="field"><span>A part day counts</span>
              <NativeSelect className="select" value={terms.rounding} onChange={(e) => up({ rounding: e.target.value as BillingTerms['rounding'] })}>
                <NativeSelectOption value="exact">As logged</NativeSelectOption><NativeSelectOption value="half">Up to the half day</NativeSelectOption><NativeSelectOption value="full">As a full day</NativeSelectOption>
              </NativeSelect>
            </label>
            <label className="field"><span>Overtime past {show?.hoursPerDay ?? 8}h</span>
              <NativeSelect className="select" value={terms.overtime} onChange={(e) => up({ overtime: +e.target.value })}>
                <NativeSelectOption value={0}>Count as more days</NativeSelectOption><NativeSelectOption value={1}>1×</NativeSelectOption><NativeSelectOption value={1.25}>1.25×</NativeSelectOption><NativeSelectOption value={1.5}>1.5×</NativeSelectOption><NativeSelectOption value={2}>2×</NativeSelectOption>
              </NativeSelect>
            </label>
          </div>
        )}

        {terms.mode === 'shot' && (
          <div className="price-list">
            {shotIds.length === 0 && <p className="quiet-line">No time is linked to a shot in these dates. Track time on a shot to price it.</p>}
            {shotIds.map((id) => (
              <label key={id} className="price-row">
                <span className="mono truncate">{s.shots.find((x) => x.id === id)?.code ?? 'Deleted shot'}</span>
                <Input className="input mono" type="number" min={0} placeholder="Price" value={prices[id] ?? ''} onChange={(e) => setPrices({ ...prices, [id]: +e.target.value })} />
              </label>
            ))}
            {unshotted && <p className="field-help">Time that isn’t linked to a shot is left off a per-shot invoice and stays unbilled.</p>}
          </div>
        )}

        <div className="field-row">
          {terms.mode !== 'shot' && <label className="field"><span>Kit rental per day</span><Input className="input mono" type="number" min={0} value={terms.kitFee} onChange={(e) => up({ kitFee: Math.max(0, +e.target.value) })} /></label>}
          <label className="field"><span>Tax %</span><Input className="input mono" type="number" min={0} max={100} step={0.1} value={terms.taxPct} onChange={(e) => up({ taxPct: Math.max(0, +e.target.value) })} /></label>
          <label className="field grow2"><span>Extra line</span><Input className="input" placeholder="Licence, travel…" value={extra.label} onChange={(e) => setExtra({ ...extra, label: e.target.value })} /></label>
          <label className="field"><span>Amount</span><Input className="input mono" type="number" value={extra.amount} onChange={(e) => setExtra({ ...extra, amount: e.target.value })} /></label>
        </div>

        <div className="invoice-preview" aria-live="polite">
          {lines.map((l, i) => (
            <div key={i}><span className="truncate">{l.label}</span><span className="mono dim">{l.qty}{l.unit ? ` ${l.unit}` : ''} × {money(l.rate)}</span><span className="mono r">{money(l.amount)}</span></div>
          ))}
          {terms.taxPct > 0 && lines.length > 0 && <div><span>Tax {terms.taxPct}%</span><span /><span className="mono r">{money(t.tax)}</span></div>}
          <div className="invoice-total"><span>Total</span><span /><span className="mono r">{money(t.total)}</span></div>
        </div>
        {(billed > 0 || sameDayBilled) && (
          <p className="field-help">
            {billed > 0 && `${billed} ${billed === 1 ? 'entry is' : 'entries are'} already on an invoice and left off. `}
            {sameDayBilled && 'Some of these days also appear on an earlier invoice, so check the day count.'}
          </p>
        )}

        <div className="field-row">
          <label className="field"><span>Your name, address, tax number</span><Textarea className="textarea" rows={3} value={business.from} onChange={(e) => setBusiness({ ...business, from: e.target.value })} /></label>
          <label className="field"><span>Bill to</span><Textarea className="textarea" rows={3} value={terms.billTo} onChange={(e) => up({ billTo: e.target.value })} /></label>
        </div>
        <div className="field-row">
          <label className="field"><span>How to pay you</span><Textarea className="textarea" rows={2} placeholder="Bank details, terms…" value={business.payment} onChange={(e) => setBusiness({ ...business, payment: e.target.value })} /></label>
          <label className="field"><span>Note on this invoice</span><Textarea className="textarea" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        </div>
        <div className="field-row">
          <label className="field"><span>Invoice number</span><Input className="input mono" value={number} onChange={(e) => setNumber(e.target.value)} /></label>
          <label className="field"><span>Payment due</span><Input type="date" className="input" value={due} onChange={(e) => setDue(e.target.value || dayKey(new Date()))} /></label>
        </div>
        <p className="field-help">Invoice rules differ by country. Check this one has what your tax office asks for.</p>

        <div className="dialog-actions">
          {missing && <span className="field-help to-left" role="status">{missing}</span>}
          <Button type="button" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!!missing || busy}>Create invoice and save PDF</Button>
        </div>
      </form>
    </Modal>
  )
}
