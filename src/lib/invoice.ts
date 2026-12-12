import { format, parseISO } from 'date-fns'
import type { BillingTerms, Business, Invoice, InvoiceLine, Shot, Show, TimeEntry } from '../types'
import { entryMinutes } from './util'

export const DEFAULT_TERMS: BillingTerms = { mode: 'day', rounding: 'half', overtime: 1.5, kitFee: 0, taxPct: 0, billTo: '' }

const cents = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100
const line = (label: string, qty: number, unit: string, rate: number): InvoiceLine => ({ label, qty: cents(qty), unit, rate: cents(rate), amount: cents(cents(qty) * cents(rate)) })

/** Minutes per calendar day, in local time. */
export function minutesByDay(entries: TimeEntry[]) {
  const m = new Map<string, number>()
  for (const e of entries) {
    const day = format(parseISO(e.start), 'yyyy-MM-dd')
    m.set(day, (m.get(day) ?? 0) + entryMinutes(e))
  }
  return m
}

export function buildLines(entries: TimeEntry[], show: Show, shots: Shot[], terms: BillingTerms, shotPrices: Record<string, number> = {}): InvoiceLine[] {
  const hpd = show.hoursPerDay || 8
  const hourly = show.dayRate / hpd
  const days = [...minutesByDay(entries).values()].filter((m) => m > 0).map((m) => m / 60)
  const lines: InvoiceLine[] = []
  if (terms.mode === 'hour') {
    const hours = days.reduce((a, b) => a + b, 0)
    if (hours) lines.push(line('Work, by the hour', hours, 'h', hourly))
  } else if (terms.mode === 'day') {
    let count = 0
    let extra = 0
    for (const h of days) {
      if (terms.overtime && h > hpd) extra += h - hpd
      // With overtime on, hours past the day are billed on their own line instead of as more days.
      const base = terms.overtime ? Math.min(h, hpd) : h
      if (terms.rounding === 'full') count += Math.ceil(base / hpd - 1e-9)
      else if (terms.rounding === 'half') count += Math.ceil((base / hpd) * 2 - 1e-9) / 2
      else count += base / hpd
    }
    if (count) lines.push(line(`Day rate (${hpd}-hour day)`, count, count === 1 ? 'day' : 'days', show.dayRate))
    if (extra) lines.push(line(`Overtime at ${terms.overtime}×`, extra, 'h', hourly * terms.overtime))
  } else {
    const ids = [...new Set(entries.map((e) => e.shotId).filter(Boolean))] as string[]
    for (const id of ids) {
      const price = shotPrices[id] ?? 0
      const shot = shots.find((s) => s.id === id)
      if (shot && price > 0) lines.push(line(`${shot.code}, ${shot.task}`, 1, shot.kind, price))
    }
  }
  if (terms.kitFee > 0 && days.length && terms.mode !== 'shot') lines.push(line('Kit rental', days.length, days.length === 1 ? 'day' : 'days', terms.kitFee))
  return lines
}

export const extraLine = (label: string, value: number) => line(label, 1, '', value)

export function totals(lines: InvoiceLine[], taxPct: number) {
  const subtotal = cents(lines.reduce((a, l) => a + l.amount, 0))
  const tax = cents((subtotal * taxPct) / 100)
  return { subtotal, tax, total: cents(subtotal + tax) }
}

/** "2026-007" follows "2026-006". Any other style gets its last number bumped. */
export function nextNumber(invoices: Invoice[], year = new Date().getFullYear()): string {
  const m = invoices.at(-1)?.number.match(/^(.*?)(\d+)(\D*)$/)
  if (!m) return `${year}-001`
  if (/^\d{4}-$/.test(m[1]) && m[1] !== `${year}-`) return `${year}-001`
  return `${m[1]}${String(+m[2] + 1).padStart(m[2].length, '0')}${m[3]}`
}

export function amount(v: number, currency: string) {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(v)
  } catch {
    return `${v.toFixed(2)} ${currency}`
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const multiline = (s: string) => esc(s.trim()).replace(/\r?\n/g, '<br>')
const day = (d: string) => format(parseISO(d), 'd MMM yyyy')

/** A self-contained printable page: no scripts, no outside resources. */
export function invoiceHtml(inv: Invoice, business: Business, projectName: string): string {
  const t = totals(inv.lines, inv.taxPct)
  const money = (v: number) => esc(amount(v, inv.currency))
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>Invoice ${esc(inv.number)}</title>
<style>
@page { size: A4; margin: 18mm }
body { font: 11pt/1.5 'Segoe UI', system-ui, sans-serif; color: #16171a; margin: 0 }
h1 { font-size: 20pt; margin: 0 0 2mm }
h2 { font-size: 10pt; color: #5b5e66; margin: 0 0 1mm }
.top, .parties { display: flex; justify-content: space-between; gap: 12mm }
.parties { margin: 10mm 0 8mm }
.parties > div { flex: 1 }
.meta { text-align: right; color: #5b5e66 }
table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums }
th { text-align: left; font-size: 9.5pt; color: #5b5e66; border-bottom: 1px solid #16171a; padding: 2mm 2mm 2mm 0 }
td { padding: 2.5mm 2mm 2.5mm 0; border-bottom: 1px solid #d9dade; vertical-align: top }
th.r, td.r { text-align: right; white-space: nowrap; padding-right: 0; padding-left: 3mm }
.sum { margin: 4mm 0 0 auto; width: 70mm; font-variant-numeric: tabular-nums }
.sum div { display: flex; justify-content: space-between; padding: 1mm 0 }
.sum .total { border-top: 1px solid #16171a; font-weight: 600; font-size: 13pt; margin-top: 1mm; padding-top: 2mm }
footer { margin-top: 12mm; color: #35373d }
</style></head><body>
<div class="top"><div><h1>Invoice ${esc(inv.number)}</h1><div>${esc(projectName)}</div></div>
<div class="meta">Issued ${day(inv.issued)}<br>Due ${day(inv.due)}<br>Work from ${day(inv.periodFrom)} to ${day(inv.periodTo)}</div></div>
<div class="parties"><div><h2>From</h2>${multiline(business.from)}</div><div><h2>Bill to</h2>${multiline(inv.billTo)}</div></div>
<table><thead><tr><th>Item</th><th class="r">Quantity</th><th class="r">Rate</th><th class="r">Amount</th></tr></thead><tbody>
${inv.lines.map((l) => `<tr><td>${esc(l.label)}</td><td class="r">${l.qty}${l.unit ? ' ' + esc(l.unit) : ''}</td><td class="r">${money(l.rate)}</td><td class="r">${money(l.amount)}</td></tr>`).join('\n')}
</tbody></table>
<div class="sum">${inv.taxPct ? `<div><span>Subtotal</span><span>${money(t.subtotal)}</span></div><div><span>Tax ${inv.taxPct}%</span><span>${money(t.tax)}</span></div>` : ''}<div class="total"><span>Total due</span><span>${money(t.total)}</span></div></div>
<footer>${business.payment.trim() ? `<h2>Payment</h2>${multiline(business.payment)}` : ''}${inv.note.trim() ? `<p>${multiline(inv.note)}</p>` : ''}</footer>
</body></html>`
}
