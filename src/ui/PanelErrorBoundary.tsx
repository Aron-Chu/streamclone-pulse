import { t } from './uiText.ts'
import { FeedbackButton } from './FeedbackButton.tsx'
import { Component, type ErrorInfo, type ReactNode } from 'react'
import { requestExtensionErrorShownAnalytics } from '../shared/extensionAnalytics.ts'
import { EXTENSION_DIAGNOSTICS_INGEST_ENABLED } from '../shared/diagnosticsConsent.ts'
import {
  classifyDiagnosticsError,
  emitExtensionDiagnostic,
  framesFromErrorStack,
} from '../shared/extensionDiagnostics.ts'

export const reloadPage = (): void => window.location.reload()
export const ReloadButton = () => <button type="button" className="pulse-primary-btn" onClick={reloadPage}>{t('Reload page')}</button>

/**
 * The panel's wait and error card (board :16411): a calm 15 px title with its
 * icon and the text in one alert, then what sits under them (a countdown stays
 * outside the alert, so it isn't read out every second), then the buttons.
 * The icon is a CSS mask in shadow.css, by tone: amber warning by default, `i`
 * violet reload, `e` red cross.
 */
export function StateCard({ tone, title, text, after, children }: {
  tone?: 'i' | 'e'
  title: string
  text: string
  after?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="pulse-error-block">
      <div role="alert">
        <h2 className="pulse-error-title" data-i={tone}>{title}</h2>
        <p className="pulse-state-text">{text}</p>
      </div>
      {after}
      <div className="pulse-footer-actions">{children}</div>
    </section>
  )
}

interface PanelErrorBoundaryProps {
  children: ReactNode
}

interface PanelErrorBoundaryState {
  hasError: boolean
}

/** Prevent a single chart/runtime throw from blanking the whole Pulse sidebar. */
export class PanelErrorBoundary extends Component<PanelErrorBoundaryProps, PanelErrorBoundaryState> {
  state: PanelErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): PanelErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(error: Error, _info: ErrorInfo): void {
    // Diagnostics upload is compiled off, so a report would be dropped unsent.
    // This check keeps the report code out of the content script.
    if (EXTENSION_DIAGNOSTICS_INGEST_ENABLED) {
      // NEVER send error.message or raw stack — enums + sanitized frames only.
      void emitExtensionDiagnostic({
        feature: 'overlay',
        event: 'render_error',
        error: classifyDiagnosticsError(error),
        frames: framesFromErrorStack(error.stack),
      })
    }
    // User-visible error UI is about to render — coarse analytics only (consent + kill switch gated).
    requestExtensionErrorShownAnalytics()
  }

  render(): ReactNode {
    if (this.state.hasError) {
      // The error class goes to diagnostics above, never into viewer copy.
      return (
        <div data-testid="pulse-panel-error">
          <StateCard
            tone="e"
            title="Pulse couldn’t draw this panel"
            text="Reload this tab to try again."
          >
            <ReloadButton />
            <FeedbackButton area="panel" />
          </StateCard>
        </div>
      )
    }
    return this.props.children
  }
}
