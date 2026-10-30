import { Component, type ReactNode } from 'react';
import { COPY } from '../copy';
import { ErrorState } from '../states/ErrorState';

interface State {
  readonly failed: boolean;
}

/** Catches render errors in a surface and offers a retry instead of a blank iframe. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <ErrorState
        error={{
          code: 'INTERNAL',
          message: COPY.error.unexpected,
          retryable: true,
          requestId: 'render',
        }}
        onRetry={() => {
          this.setState({ failed: false });
        }}
      />
    );
  }
}
