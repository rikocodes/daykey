import { useEffect, useState } from 'react'
import type { Locked } from '../store'
import { LogoMark } from './Logo'
import { UpdateSection } from './UpdateSection'
import { Button } from './ui'

const BODY: Record<Locked, string> = {
  unreadable: 'The data file is damaged or can’t be read. Daykey hasn’t changed it. Put a good copy in its place, or move it elsewhere, then reopen Daykey.',
  newer: 'Your data was saved by a newer version of Daykey. Install that version or later. Daykey hasn’t changed the file.',
}

/** Shown instead of the app when the data file must not be replaced. */
export function DataLocked({ reason }: { reason: Locked }) {
  const [path, setPath] = useState('')
  useEffect(() => {
    window.dailies?.dataPath().then(setPath)
  }, [])
  return (
    <div className="onboarding">
      <div className="titlebar drag onb-titlebar">
        <span className="wordmark"><LogoMark size={15} />Daykey</span>
      </div>
      <main className="locked">
        <div className="locked-col">
          <h1 className="settings-title">Daykey can’t open your data</h1>
          <p className="about-text">{BODY[reason]}</p>
          <code className="data-path">{path || 'This browser’s local storage'}</code>
          {window.dailies && <Button className="locked-show" onClick={() => window.dailies?.revealData()}>Show file</Button>}
          {reason === 'newer' && <UpdateSection />}
        </div>
      </main>
    </div>
  )
}
