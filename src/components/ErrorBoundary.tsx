import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    let readable = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; path?: string; operationType?: string };
      if (parsed.error) {
        readable = `Unable to ${parsed.operationType || 'complete action'} on ${parsed.path || 'database'}: ${parsed.error}`;
      }
    } catch {
      // Keep original message
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('BiteBuddy ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#FAFAFA] px-6 py-16">
          <div className="max-w-md w-full bg-white border border-[#E6E6E3] p-8 rounded-xl">
            <h2 className="text-xl font-semibold text-[#171717] mb-2">Something interrupted your session</h2>
            <p className="text-sm text-[#5C5C58] mb-6 leading-relaxed">{this.state.message}</p>
            <button
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="px-4 py-2.5 text-sm font-medium bg-[#171717] text-white rounded-lg hover:bg-[#333333] transition-colors whitespace-nowrap"
            >
              Try again
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
