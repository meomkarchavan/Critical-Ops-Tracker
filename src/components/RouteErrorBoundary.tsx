import { Component, type ErrorInfo, type ReactNode } from 'react';
import { PebbleCard } from '@/src/components/ui/PebbleCard';

interface RouteErrorBoundaryProps {
  children: ReactNode;
}

interface RouteErrorBoundaryState {
  hasError: boolean;
}

export class RouteErrorBoundary extends Component<
  RouteErrorBoundaryProps,
  RouteErrorBoundaryState
> {
  state: RouteErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): RouteErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Handled by fallback UI
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="mx-auto max-w-md py-12">
          <PebbleCard className="space-y-3 text-center">
            <h1 className="text-lg font-semibold text-ink">
              Update available or view failed to load
            </h1>
            <p className="text-[13px] text-ink-2">
              A newer version of CopsHub may have been deployed. Reload the page to fetch the latest assets.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex cursor-pointer items-center justify-center rounded-full bg-accent-btn px-4 py-2 text-[13px] font-medium text-accent-btn-fg transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent"
            >
              Reload
            </button>
          </PebbleCard>
        </div>
      );
    }

    return this.props.children;
  }
}
