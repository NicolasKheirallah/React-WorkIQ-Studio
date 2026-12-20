import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '@fluentui/react-components';
import { ErrorCircle20Regular } from '@fluentui/react-icons';
import { redactText } from '@workiq-studio/core';
import { useAppStore } from '@/app/store';
import { captureCrash } from '@/lib/crash-reports';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

/** Stops an unexpected rendering error in one workspace page from blanking the whole app. */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): State {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'An unexpected rendering error occurred.',
    };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // The console stays local to the webview. The message is redacted so an error string that
    // happens to include a header value cannot leak into a console log.
    console.error('Work IQ Studio UI error:', redactText(error.message), info.componentStack);
    if (useAppStore.getState().settings.localCrashReports) {
      void captureCrash('render-error', error, info.componentStack ?? '').catch(() => undefined);
    }
  }

  override render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="error-boundary" role="alert">
        <div className="error-boundary__card">
          <div className="error-boundary__icon" aria-hidden="true">
            <ErrorCircle20Regular />
          </div>
          <div className="eyebrow">WORKSPACE ERROR</div>
          <h1>This screen hit an unexpected error</h1>
          <p>
            The rest of the app is still intact. Your local traces, collections and profiles have
            not been deleted. Try rendering this screen again, or reload the window if the error
            repeats.
          </p>
          <pre className="error-boundary__detail" tabIndex={0}>
            {redactText(this.state.message)}
          </pre>
          <div className="error-boundary__actions">
            <Button
              appearance="primary"
              onClick={() => this.setState({ hasError: false, message: '' })}
            >
              Try again
            </Button>
            <Button appearance="secondary" onClick={() => window.location.reload()}>
              Reload window
            </Button>
          </div>
        </div>
      </div>
    );
  }
}
