import { Component, useEffect, type ErrorInfo, type ReactNode } from 'react'
import { useStore } from '../store'
import { LogoMark } from './Logo'
import { Button, Empty } from './ui'

type Props = {
  children: ReactNode
  /** What to show in place of the part that failed. `retry` renders the children again. */
  fallback: (error: Error, retry: () => void) => ReactNode
  onError?: (error: Error) => void
}

/** Keeps an error in one part of the window from taking the rest of it down. */
export class ErrorBoundary extends Component<Props, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack)
    this.props.onError?.(error)
  }

  retry = () => this.setState({ error: null })

  render() {
    return this.state.error ? this.props.fallback(this.state.error, this.retry) : this.props.children
  }
}

const details = (where: string, error: Error) => `Daykey · ${where}\n${error.stack ?? error.message}`

/** One view failed: the sidebar and the other views keep working. */
export function ViewGuard({ name, children }: { name: string; children: ReactNode }) {
  return (
    <ErrorBoundary
      fallback={(error, retry) => (
        <div className="page" role="alert">
          <Empty
            title={`${name} hit a problem`}
            body="Your data is saved and nothing was changed. Try again, or open another view from the sidebar."
            action={
              <div className="empty-actions">
                <Button
                  onClick={() => {
                    // What was open or selected is the likeliest cause, so it is let go before trying again.
                    useStore.setState({ selectedShotId: null, selectedNoteId: null })
                    retry()
                  }}
                >
                  Try again
                </Button>
                <Button
                  variant="quiet"
                  onClick={() => navigator.clipboard.writeText(details(name, error)).then(() => useStore.getState().notify('Copied the error details'))}
                >
                  Copy error details
                </Button>
              </div>
            }
          />
        </div>
      )}
    >
      {children}
    </ErrorBoundary>
  )
}

/** A dialog, quick add or the palette failed: it closes, and the window behind it stays. */
export function OverlayGuard({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  return (
    <ErrorBoundary
      onError={() => {
        onClose()
        useStore.getState().notify('That window hit a problem and was closed. Your data is saved')
      }}
      fallback={(_error, retry) => <Reopen retry={retry} />}
    >
      {children}
    </ErrorBoundary>
  )
}

/** Renders nothing, and clears the error once the failed overlay is gone so the next one can open. */
function Reopen({ retry }: { retry: () => void }) {
  useEffect(retry, [retry])
  return null
}

/** Everything failed. Shown instead of a blank window. */
export function AppGuard({ children }: { children: ReactNode }) {
  return (
    <ErrorBoundary
      fallback={(error) => (
        <div className="onboarding" role="alert">
          <div className="titlebar drag onb-titlebar">
            <span className="wordmark"><LogoMark size={15} />Daykey</span>
          </div>
          <main className="locked">
            <div className="locked-col">
              <h1 className="settings-title">Daykey hit a problem</h1>
              <p className="about-text">Something in the app stopped working. Your data is saved. Reload to carry on where you were.</p>
              <code className="data-path">{error.message}</code>
              <Button variant="primary" className="locked-show" onClick={() => window.location.reload()}>Reload Daykey</Button>
            </div>
          </main>
        </div>
      )}
    >
      {children}
    </ErrorBoundary>
  )
}
