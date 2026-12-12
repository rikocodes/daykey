import { useMemo, useState } from 'react'
import { addWeeks, eachDayOfInterval, endOfMonth, endOfWeek, format, isWithinInterval, parseISO, startOfMonth, startOfWeek, addMonths } from 'date-fns'
import { ChevronLeft, ChevronRight, Download, FileText, Pencil, Plus, Trash2 } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { InvoiceDialog } from '../components/InvoiceDialog'
import { Detected } from '../components/Detected'
import { amount, totals } from '../lib/invoice'
import { waitMsInRange } from '../lib/waits'
import { saveInvoicePdf } from '../lib/pdf'
import { useData } from '../store'
import { useWorkspace } from '../lib/workspace'
import { dayKey, earnings, entryMinutes, fmtWeekRange, fmtMinutes, money, timerSeconds } from '../lib/util'
import { Button, Empty, IconButton, Segmented, ShowDot, ShowSelect, ViewHeader, hueOf, useNow } from '../components/ui'
import { Input } from '@/components/ui/input'

type Range = 'week' | 'month'

export function TimeView({ onEditShow, onAddShow }: { onEditShow: (id: string) => void; onAddShow: () => void }) {
  const s = useData()
  const { modules, vocab, role } = useWorkspace()
  const billing = modules.billing
  const games = role.industry !== 'film'
  const now = useNow(30000)
  const [range, setRange] = useState<Range>('week')
  const [offset, setOffset] = useState(0)
  const [adding, setAdding] = useState(false)
  const [invoicing, setInvoicing] = useState(false)
  const invoices = s.invoices.filter((i) => !s.showFilter || i.showId === s.showFilter)

  const interval = useMemo(() => {
    const base = range === 'week' ? addWeeks(new Date(), offset) : addMonths(new Date(), offset)
    return range === 'week'
      ? { start: startOfWeek(base, { weekStartsOn: 1 }), end: endOfWeek(base, { weekStartsOn: 1 }) }
      : { start: startOfMonth(base), end: endOfMonth(base) }
  }, [range, offset])

  const entries = s.time
    .filter((e) => (!s.showFilter || e.showId === s.showFilter) && isWithinInterval(parseISO(e.start), interval))
    .sort((a, b) => b.start.localeCompare(a.start))
  const running = s.timer && (!s.showFilter || s.timer.showId === s.showFilter) && isWithinInterval(new Date(), interval) ? s.timer : null
  const runMin = running ? timerSeconds(running, now) / 60 : 0

  const perShow = s.shows
    .map((show) => {
      const min = entries.filter((e) => e.showId === show.id).reduce((a, e) => a + entryMinutes(e), 0) + (running?.showId === show.id ? runMin : 0)
      return { show, min, days: min / 60 / show.hoursPerDay, amount: earnings(min, show) }
    })
    .filter((x) => x.min > 0)
    .sort((a, b) => b.min - a.min)

  const totalMin = perShow.reduce((a, x) => a + x.min, 0)
  const currencies = [...new Set(perShow.filter((x) => x.amount > 0).map((x) => x.show.currency))]
  const totalsByCur = currencies.map((c) => ({ c, v: perShow.filter((x) => x.show.currency === c).reduce((a, x) => a + x.amount, 0) }))

  const days = range === 'week' ? eachDayOfInterval(interval) : []
  const waited = waitMsInRange(s.waits, interval.start.getTime(), interval.end.getTime() + 1)
  const dayMin = (d: Date) => entries.filter((e) => e.start.startsWith(dayKey(d))).reduce((a, e) => a + entryMinutes(e), 0) + (running && dayKey(d) === dayKey(new Date()) ? runMin : 0)
  const maxDay = Math.max(600, ...days.map(dayMin))

  const exportCsv = () => {
    const rows = [['Date', 'Start', 'End', 'Hours', 'Show', 'Client', 'Shot', 'Note', 'Amount', 'Currency']]
    for (const e of [...entries].reverse()) {
      const show = s.shows.find((x) => x.id === e.showId)
      const shot = s.shots.find((x) => x.id === e.shotId)
      const m = entryMinutes(e)
      rows.push([format(parseISO(e.start), 'yyyy-MM-dd'), format(parseISO(e.start), 'HH:mm'), format(parseISO(e.end), 'HH:mm'), (m / 60).toFixed(2), show?.name ?? '', show?.client ?? '', shot?.code ?? '', e.note, show ? earnings(m, show).toFixed(2) : '', show?.currency ?? ''])
    }
    const csv = rows.map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `daykey-time-${format(interval.start, 'yyyy-MM-dd')}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const label = range === 'week' ? fmtWeekRange(interval.start, interval.end) : format(interval.start, 'MMMM yyyy')

  return (
    <div className="page time-page">
      <ViewHeader title={billing ? 'Time & billing' : 'Time'} meta={label}>
        <div className="cal-nav">
          <IconButton label="Previous" onClick={() => setOffset((o) => o - 1)}><ChevronLeft size={16} /></IconButton>
          <Button size="sm" onClick={() => setOffset(0)}>{range === 'week' ? 'This week' : 'This month'}</Button>
          <IconButton label="Next" onClick={() => setOffset((o) => o + 1)}><ChevronRight size={16} /></IconButton>
        </div>
        <Segmented<Range> value={range} onChange={(r) => { setRange(r); setOffset(0) }} options={[{ value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }]} />
        <Button size="sm" onClick={exportCsv} disabled={!entries.length}><Download size={13} /> Export CSV</Button>
        {billing && <Button size="sm" variant="primary" onClick={() => setInvoicing(true)} disabled={!s.shows.some((x) => !x.archived)}><FileText size={13} /> New invoice</Button>}
      </ViewHeader>

      <p className="dayline">
        <span><b className="num">{fmtMinutes(totalMin)}</b> logged</span>
        {billing && (
          <>
            <span aria-hidden>·</span>
            <span><b className="num">{totalsByCur.length ? totalsByCur.map((t) => money(t.v, t.c)).join(' + ') : '—'}</b> billable</span>
          </>
        )}
        {waited.ms > 0 && (
          <>
            <span aria-hidden>·</span>
            <span title={`${waited.count} shader ${waited.count === 1 ? 'compile' : 'compiles'}`}><b className="num">{fmtMinutes(Math.max(1, waited.ms / 60000))}</b> waiting on Unreal</span>
          </>
        )}
      </p>
      {range === 'week' && (
        <div className="day-hours" aria-label="Hours per day">
          {days.map((d) => {
            const m = dayMin(d)
            const isToday = dayKey(d) === dayKey(new Date())
            return (
              <div key={d.toISOString()} className={`dh ${isToday ? 'today' : ''}`}>
                <span className="dh-day">{format(d, 'EEE d')}</span>
                <span className="dh-val mono">{m ? fmtMinutes(m) : '—'}</span>
                <span className="dh-bar"><span style={{ width: `${(m / maxDay) * 100}%` }} /></span>
              </div>
            )
          })}
        </div>
      )}

      <h2 className="section-title">By {vocab.project.toLowerCase()}</h2>
      {s.shows.length === 0 ? (
        <Empty
          title={`Add a ${vocab.project.toLowerCase()} to track time against`}
          body={billing ? 'Each one carries its own day rate, so hours turn into days and money for your invoices.' : 'Hours are logged per project, so you can see where your week went.'}
          action={<Button variant="primary" onClick={onAddShow}><Plus size={14} /> Add {vocab.project.toLowerCase()}</Button>}
        />
      ) : perShow.length === 0 ? (
        <p className="quiet-line">No time logged in this range. Start the timer in the sidebar, or add hours by hand below.</p>
      ) : (
        <table className="table bill-table">
          <thead><tr><th>{vocab.project}</th><th>{games ? 'Studio' : 'Client'}</th><th className="r">Hours</th><th className="r">Days</th>{billing && <><th className="r">Day rate</th><th className="r">Amount</th></>}<th /></tr></thead>
          <tbody>
            {perShow.map(({ show, min, days, amount }) => (
              <tr key={show.id}>
                <td><span className="show-cell"><ShowDot show={show} /> {show.name}</span></td>
                <td className="dim">{show.client}</td>
                <td className="mono r">{(min / 60).toFixed(1)}</td>
                <td className="mono r">{days.toFixed(2)}</td>
                {billing && (
                  <>
                    <td className="mono r dim">{show.dayRate ? `${money(show.dayRate, show.currency)} / ${show.hoursPerDay}h` : 'Not billed'}</td>
                    <td className="mono r strong">{show.dayRate ? money(amount, show.currency) : '—'}</td>
                  </>
                )}
                <td className="r"><IconButton label={`Edit ${show.name}`} onClick={() => onEditShow(show.id)}><Pencil size={13} /></IconButton></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <Detected interval={interval} />

      <div className="side-head entries-head">
        <h2 className="section-title">Entries</h2>
        <Button size="sm" onClick={() => setAdding((a) => !a)}><Plus size={13} /> Add hours</Button>
      </div>
      {adding && <ManualEntry onDone={() => setAdding(false)} />}
      {entries.length === 0 && !running ? (
        <Empty title="No entries" body="Time you track with the timer, or add by hand, lands here grouped by day." />
      ) : (
        <div className="entries">
          {running && (
            <div className="entry running">
              <ShowDot show={s.shows.find((x) => x.id === running.showId)} />
              <span className="mono">{format(parseISO(running.start), 'EEE d · HH:mm')}–now</span>
              <span className="entry-what">{s.shots.find((x) => x.id === running.shotId)?.code ?? s.shows.find((x) => x.id === running.showId)?.name}</span>
              <span className="mono r">{fmtMinutes(runMin)}</span>
              <span />
            </div>
          )}
          {entries.map((e) => {
            const show = s.shows.find((x) => x.id === e.showId)
            return (
              <div key={e.id} className="entry" style={{ ['--hue' as string]: hueOf(show) }}>
                <ShowDot show={show} />
                <span className="mono">{format(parseISO(e.start), 'EEE d · HH:mm')}–{format(parseISO(e.end), 'HH:mm')}</span>
                <span className="entry-what">
                  {s.shots.find((x) => x.id === e.shotId)?.code ?? show?.name}
                  {e.note && <span className="dim"> · {e.note}</span>}
                </span>
                <span className="mono r">{e.invoiceId && <span className="billed" title={`On invoice ${s.invoices.find((i) => i.id === e.invoiceId)?.number}`}>Billed</span>}{fmtMinutes(entryMinutes(e))}</span>
                <IconButton label="Delete entry" className="subtle" onClick={() => s.removeTime(e.id)}><Trash2 size={13} /></IconButton>
              </div>
            )
          })}
        </div>
      )}

      {billing && invoices.length > 0 && (
        <section>
          <h2 className="section-title">Invoices <span className="count num">{invoices.length}</span></h2>
          <div className="entries">
            {[...invoices].reverse().map((inv) => {
              const show = s.shows.find((x) => x.id === inv.showId)
              return (
                <div key={inv.id} className="invoice-row">
                  <ShowDot show={show} />
                  <span className="mono strong">{inv.number}</span>
                  <span className="entry-what">{show?.name ?? 'Deleted'} <span className="dim">{format(parseISO(inv.issued), 'd MMM yyyy')}, due {format(parseISO(inv.due), 'd MMM')}</span></span>
                  <span className="mono r strong">{amount(totals(inv.lines, inv.taxPct).total, inv.currency)}</span>
                  <Button size="sm" onClick={async () => {
                    const res = await saveInvoicePdf(inv, s.business, show?.name ?? 'Invoice')
                    if (res === 'saved') s.notify(`Saved invoice ${inv.number}`)
                    if (res === 'failed') s.notify('The PDF didn’t save. Try another folder')
                  }}>Save PDF</Button>
                  <IconButton label={`Delete invoice ${inv.number}`} className="subtle" onClick={() => s.removeInvoice(inv.id)}><Trash2 size={13} /></IconButton>
                </div>
              )
            })}
          </div>
        </section>
      )}
      <AnimatePresence>
        {invoicing && <InvoiceDialog initialShowId={s.showFilter} from={dayKey(interval.start)} to={dayKey(interval.end)} onClose={() => setInvoicing(false)} />}
      </AnimatePresence>
    </div>
  )
}

function ManualEntry({ onDone }: { onDone: () => void }) {
  const s = useData()
  const [showId, setShowId] = useState<string | null>(s.showFilter ?? s.shows.find((x) => !x.archived)?.id ?? null)
  const [date, setDate] = useState(dayKey(new Date()))
  const [from, setFrom] = useState('09:00')
  const [to, setTo] = useState('18:00')
  const [note, setNote] = useState('')
  const valid = showId && from < to
  return (
    <form
      className="manual-entry"
      onSubmit={(e) => {
        e.preventDefault()
        if (!valid) return
        s.addTime({ showId: showId!, shotId: null, start: new Date(`${date}T${from}:00`).toISOString(), end: new Date(`${date}T${to}:00`).toISOString(), note })
        s.notify('Hours added')
        onDone()
      }}
    >
      <ShowSelect value={showId} onChange={setShowId} allowNone={false} />
      <Input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
      <Input type="time" className="input" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" />
      <Input type="time" className="input" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />
      <Input className="input grow" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
      <Button type="submit" variant="primary" size="sm" disabled={!valid}>Add</Button>
      {from >= to && <span className="field-error">End time must be after start.</span>}
    </form>
  )
}
