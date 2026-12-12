import { useEffect, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { LogoMark } from './Logo'
import { UpdateSection } from './UpdateSection'
import { useStore } from '../store'
import { Button } from './ui'

type Info = { version: string; electron: string; windows: string }

// Libraries that ship inside the app. Keep in step with package.json.
const OPEN_SOURCE: [string, string][] = [
  ['Electron', 'MIT'],
  ['React', 'MIT'],
  ['Zustand', 'MIT'],
  ['Motion', 'MIT'],
  ['date-fns', 'MIT'],
  ['ical.js', 'MPL 2.0'],
  ['MEGAJS', 'MIT'],
  ['Lucide icons', 'ISC'],
  ['Simple Icons', 'CC0 1.0'],
  ['JetBrains Mono', 'OFL 1.1'],
]

export function AboutPane() {
  const startGuide = useStore((s) => s.startGuide)
  const set = useStore((s) => s.set)
  const [info, setInfo] = useState<Info | null>(null)
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null)
  useEffect(() => {
    window.dailies?.appInfo?.().then(setInfo)
  }, [])
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(null), 2000)
    return () => clearTimeout(t)
  }, [copied])

  const copy = () => {
    if (!info) return
    navigator.clipboard.writeText(`Daykey ${info.version} · Electron ${info.electron} · Windows ${info.windows}`)
      .then(() => setCopied('yes'), () => setCopied('failed'))
  }

  return (
    <>
      <h3 className="settings-title">About</h3>
      <div className="about-id">
        <LogoMark size={36} />
        <span className="conn-text">
          <span className="about-name">Daykey</span>
          <span className="conn-sub num">{info ? `Version ${info.version}` : window.dailies ? '' : 'Browser preview'}</span>
        </span>
        {info && (
          <Button size="sm" onClick={copy} title="Copies the app, Electron and Windows versions">
            {copied === 'yes' ? <Check size={14} /> : <Copy size={14} />}
            <span aria-live="polite">{copied === 'yes' ? 'Copied' : copied === 'failed' ? 'Couldn’t copy' : 'Copy version info'}</span>
          </Button>
        )}
      </div>
      <UpdateSection />
      <section className="backup" aria-label="Getting started">
        <div className="backup-row">
          <span className="conn-text">
            <span className="conn-name">Getting started guide</span>
            <span className="conn-sub">The first few things to do in Daykey, one at a time, in the sidebar</span>
          </span>
          <Button size="sm" className="push" onClick={() => { startGuide(); set({ settings: null }) }}>Show the guide</Button>
        </div>
      </section>
      <p className="about-text">
        A day planner for 3D, VFX, film and game artists. There’s no account and no analytics. Your work stays on this computer, apart from what you send to apps you connect and your cloud backups.
      </p>
      <p className="about-text">Daykey was called Dailies before version 0.2.0.</p>
      <section className="conn-section" aria-label="Open-source software">
        <h4 className="conn-group">Built with open-source software</h4>
        <ul className="conn-list about-libs">
          {OPEN_SOURCE.map(([name, license]) => (
            <li key={name}>
              <span>{name}</span>
              <span className="conn-sub">{license}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
