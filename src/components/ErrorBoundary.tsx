import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Wystąpił nieoczekiwany błąd aplikacji.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--canvas)] text-[var(--ink)]">
          <div className="max-w-lg w-full border border-[var(--line)] bg-[var(--surface)] p-8">
            <h1 className="font-display text-2xl font-semibold mb-3">
              Coś poszło nie tak
            </h1>
            <p className="text-sm text-[var(--ink-secondary)] leading-relaxed mb-6">
              Nie udało się wyświetlić widoku. Odśwież stronę, aby spróbować ponownie.
              Twój zapisany postęp w czytaniu pozostaje bezpieczny.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 text-sm font-medium bg-[var(--ink)] text-[var(--surface)] hover:opacity-90 transition-opacity cursor-pointer"
            >
              Odśwież stronę
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
