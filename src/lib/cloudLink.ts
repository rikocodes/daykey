// Share links to files already in Google Drive or MEGA. Opened in the browser, so no sign-in is needed here.
// electron/storage.cjs checks the address again before it opens one.

export interface CloudLink {
  where: 'gdrive' | 'mega'
  ref: string
  url: string
  /** What to call it when no name is given. */
  label: string
}

const DOCS: Record<string, string> = { document: 'Google Doc', spreadsheets: 'Google Sheet', presentation: 'Google Slides', forms: 'Google Form', drawings: 'Google Drawing' }

/** A pasted Drive, Docs or MEGA link, or null when it isn't one that leads to a file or folder. */
export function parseCloudLink(text: string): CloudLink | null {
  const s = text.trim()
  let u: URL
  try {
    u = new URL(/^(drive|docs)\.google\.com\/|^mega\.(nz|co\.nz)\//i.test(s) ? `https://${s}` : s)
  } catch {
    return null
  }
  if (u.protocol !== 'https:' || u.port || u.username || u.password) return null
  const at = u.pathname + u.hash
  let m: RegExpMatchArray | null

  if (u.hostname === 'drive.google.com') {
    if ((m = u.pathname.match(/^\/file\/(?:u\/\d+\/)?d\/([\w-]{10,})/))) return { where: 'gdrive', ref: m[1], url: u.href, label: 'Google Drive file' }
    if ((m = u.pathname.match(/^\/drive\/(?:u\/\d+\/)?folders\/([\w-]{10,})/))) return { where: 'gdrive', ref: m[1], url: u.href, label: 'Google Drive folder' }
    const id = u.searchParams.get('id') ?? ''
    if (/^\/(open|uc)$/.test(u.pathname) && /^[\w-]{10,}$/.test(id)) return { where: 'gdrive', ref: id, url: u.href, label: 'Google Drive file' }
    return null
  }
  if (u.hostname === 'docs.google.com') {
    m = u.pathname.match(/^\/(\w+)\/(?:u\/\d+\/)?d\/([\w-]{10,})/)
    return m && DOCS[m[1]] ? { where: 'gdrive', ref: m[2], url: u.href, label: DOCS[m[1]] } : null
  }
  if (u.hostname === 'mega.nz' || u.hostname === 'mega.co.nz') {
    if ((m = at.match(/^\/(file|folder)\/([\w-]{8})/))) return { where: 'mega', ref: m[2], url: u.href, label: m[1] === 'file' ? 'MEGA file' : 'MEGA folder' }
    if ((m = at.match(/^\/#(F?)!([\w-]{8})/))) return { where: 'mega', ref: m[2], url: u.href, label: m[1] ? 'MEGA folder' : 'MEGA file' }
  }
  return null
}
