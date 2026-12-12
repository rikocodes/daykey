import type { Business, Invoice } from '../types'
import { invoiceHtml } from './invoice'

/** The desktop app writes a PDF where you choose; the browser preview opens its print dialog. */
export async function saveInvoicePdf(inv: Invoice, business: Business, projectName: string): Promise<'saved' | 'cancelled' | 'printing' | 'failed'> {
  const html = invoiceHtml(inv, business, projectName)
  const name = `Invoice ${inv.number} ${projectName}`.replace(/[\\/:*?"<>|]+/g, '-').trim() + '.pdf'
  if (window.dailies?.invoice) {
    const res = await window.dailies.invoice.pdf(html, name)
    return res.ok ? 'saved' : res.cancelled ? 'cancelled' : 'failed'
  }
  const frame = document.createElement('iframe')
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0'
  frame.onload = () => {
    frame.contentWindow?.print()
    window.setTimeout(() => frame.remove(), 60000)
  }
  frame.srcdoc = html
  document.body.appendChild(frame)
  return 'printing'
}
