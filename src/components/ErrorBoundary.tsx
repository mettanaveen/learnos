import { Component, lazy, Suspense, type ReactNode } from 'react'
import { appVersion, friendly, getCrashView, reportText } from '../crash.ts'
import { beforeAt, goBack } from '../db.ts'
const Settings = lazy(() => import('./Settings.tsx'))

// Around the whole app, and around the screen inside it: there `at` names the screen (another one clears the error) and onHome/onSettings are the app's own ways.
type P = { children: ReactNode; at?: string; onHome?: () => void; onSettings?: () => void }
type S = { err: unknown; failed: boolean; copied: boolean; before: number; settings: boolean; told: string }
export default class ErrorBoundary extends Component<P, S> {
  state: S = { err: null, failed: false, copied: false, before: 0, settings: false, told: '' }
  private retried = false
  static getDerivedStateFromError(e: unknown): Partial<S> {
    return { err: e ?? new Error('Unknown error'), copied: false }
  }
  componentDidCatch(e: unknown) {
    console.error('learnos crash:', e) // full detail stays in the console
    if (this.retried) this.setState({ failed: true }) // Try again threw straight away: stop offering it
    beforeAt().then((before) => this.setState({ before })).catch(() => {})
  }
  componentDidUpdate(was: P) { if (was.at !== this.props.at && this.state.err != null) this.setState({ err: null, failed: false }) }
  tryAgain = () => {
    this.retried = true
    this.setState({ err: null, failed: false })
    setTimeout(() => { this.retried = false }, 1000)
  }
  // Not back to the place that cannot be drawn: App reads the mark once.
  home = () => { if (this.props.onHome) return this.props.onHome(); try { sessionStorage.setItem('learnos.starthome', '1') } catch { /* then as usual */ } location.href = '/' }
  back = () => { goBack().then(() => location.reload()).catch(() => this.setState({ told: 'The copy could not be brought back. Nothing was changed.' })) }
  copy = async () => {
    const t = reportText(this.state.err, getCrashView(), navigator.userAgent, appVersion())
    try { await navigator.clipboard.writeText(t); this.setState({ copied: true }) } catch { /* clipboard blocked: nothing else to do */ }
  }
  render() {
    if (this.state.err == null) return this.props.children
    const { failed, copied, err, before, settings, told } = this.state
    return (
      <div className={this.props.at === undefined ? 'shell' : ''}>
        <div className="card narrow">
          <h2>Something went wrong on this screen</h2>
          <p className="muted small">{friendly(err)}</p>
          <div className="row">
            {!failed && <button className="primary" onClick={this.tryAgain}>Try again</button>}
            <button className={failed ? 'primary' : ''} onClick={this.home}>Go to my courses</button>
            <button onClick={() => location.reload()}>Reload the app</button>
            <button onClick={this.props.onSettings ?? (() => this.setState({ settings: true }))}>Open Settings</button>
          </div>
          {before > 0 && <><p className="small">Did this start after you restored a file? What was here before is still kept.</p><div className="row"><button onClick={this.back}>{backLabel(before)}</button></div></>}
          {told && <p className="err" role="alert">{told}</p>}
          <p className="small"><button className="link" onClick={this.copy}>Copy details for a bug report</button>{copied && <span className="muted small" role="status"> Copied.</span>}</p>
        </div>
        {settings && <Suspense fallback={null}><Settings open onClose={() => this.setState({ settings: false })} demo={false} onDemo={() => {}} name="" onName={() => {}} aiLine="" onKeysChanged={() => {}} rescue /></Suspense>}
      </div>
    )
  }
}
export const backLabel = (at: number) => `Go back to the copy from before (${new Date(at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })})`
