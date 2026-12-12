import { useEffect, useState } from 'react'
import { Input } from '@/components/ui/input'
import type { FlamencoState } from '../store'
import { Button } from './ui'

const errorText = (s: FlamencoState, typed: string) =>
  s.error === 'badaddress'
    ? 'Enter the Manager’s address, like http://localhost:8080'
    : s.error === 'unreachable'
      ? `Couldn’t reach the Manager at ${s.tried ?? typed}`
      : null

/** Flamenco: read a render farm Manager's jobs into the render queue. Desktop app only. */
export function FlamencoBlock() {
  const api = window.dailies?.flamenco
  const [state, setState] = useState<FlamencoState | null>(null)
  const [address, setAddress] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!api) return
    api.get().then(setState)
    return api.onStatus(setState)
  }, [api])

  if (!api) return null

  const connect = async () => {
    setBusy(true)
    try {
      setState(await api.connect(address))
    } finally {
      setBusy(false)
    }
  }
  const error = state && !state.connected ? errorText(state, address.trim()) : null

  return (
    <section className="link-block">
      <div className="link-head">
        <h4>Flamenco</h4>
      </div>
      <p className="field-help">Daykey reads your Manager’s jobs every 15 seconds while it’s open. Nothing is changed on the farm.</p>
      {state?.connected ? (
        <>
          <p className="unreal-line">
            {state.version ? <>Connected to Flamenco {state.version} at </> : 'Connected to '}<span className="mono">{state.address}</span>
          </p>
          {state.error === 'lost' && (
            <p className="unreal-line warn" aria-live="polite">
              Lost the Manager at <span className="mono">{state.address}</span>. Trying again
            </p>
          )}
          <div className="link-actions">
            <Button size="sm" variant="quiet" onClick={async () => setState(await api.disconnect())}>Disconnect</Button>
          </div>
        </>
      ) : (
        <form
          className="link-actions"
          onSubmit={(e) => {
            e.preventDefault()
            if (!busy) connect()
          }}
        >
          <Input
            className={`input mono flamenco-address ${error ? 'invalid' : ''}`}
            aria-label="Flamenco Manager address"
            placeholder="http://localhost:8080"
            spellCheck={false}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />
          <Button size="sm" variant="primary" type="submit" disabled={busy || !address.trim()}>{busy ? 'Connecting…' : 'Connect'}</Button>
        </form>
      )}
      {error && <p className="field-error" aria-live="polite">{error}</p>}
    </section>
  )
}
