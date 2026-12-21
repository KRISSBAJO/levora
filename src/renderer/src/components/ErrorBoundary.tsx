import { Component, type ErrorInfo, type ReactNode } from 'react'
import { bridge } from '../bridge'
import { Icon } from './Icon'

interface Props {
  children: ReactNode
  /** Name of the area, shown in the message and the error log. */
  area: string
  /** When this value changes, the boundary clears its error (e.g. on navigation). */
  resetKey?: unknown
}

interface State {
  error: Error | null
}

/**
 * Contains a failure to one screen. The navigation and, from Phase 2, the
 * audio engine stay alive, so a broken page can never silence a performance.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    void bridge
      .reportError({
        source: 'renderer',
        message: error.message,
        stack: `${error.stack ?? ''}\n${info.componentStack ?? ''}`,
        context: this.props.area
      })
      .catch(() => {})
  }

  componentDidUpdate(prev: Props): void {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null })
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div role="alert" className="m-8 max-w-xl rounded-2xl border border-danger/40 bg-surface p-6">
        <div className="flex items-center gap-3 text-danger">
          <Icon name="alert" />
          <h2 className="text-lg font-semibold">{this.props.area} hit a problem</h2>
        </div>
        <p className="mt-3 text-sm text-muted">
          The rest of Levora is still running. The problem has been recorded in the local error log.
        </p>
        <pre className="mt-4 max-h-32 overflow-auto rounded-lg bg-raised p-3 text-xs text-muted">
          {this.state.error.message}
        </pre>
        <button
          type="button"
          onClick={() => this.setState({ error: null })}
          className="mt-5 min-h-11 rounded-xl bg-accent px-5 font-semibold text-accent-ink"
        >
          Try again
        </button>
      </div>
    )
  }
}
