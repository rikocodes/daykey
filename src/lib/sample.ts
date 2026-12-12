import type { Data } from '../types'

/** A fresh, empty workspace. Daykey ships with no sample content. */
export function emptyData(): Data {
  return { version: 1, profile: null, sample: false, shows: [], shots: [], tasks: [], events: [], renders: [], time: [], timer: null, notes: [], connections: [], backup: { connId: null, daily: true, last: null }, invoices: [], business: { from: '', payment: '' }, tracking: false, activity: [], unrealWatch: false, unrealProject: null, waits: [], guide: null }
}
