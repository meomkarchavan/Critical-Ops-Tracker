import { AlertTriangle, KeyRound, RefreshCw, ShieldAlert } from 'lucide-react';

interface ApiBannerProps {
  title: string;
  message: string;
  code?: string;
  variant?: 'error' | 'warning' | 'setup';
  onRetry?: () => void;
}

export function ApiBanner({
  title,
  message,
  code,
  variant = 'error',
  onRetry,
}: ApiBannerProps) {
  const isSetup = variant === 'setup' || code === 'api_key_not_configured';
  const isWarning =
    variant === 'warning' ||
    code === 'rate_limited' ||
    code === 'insufficient_permissions';

  return (
    <div
      role="alert"
      className="pebble-card flex flex-col gap-3 rounded-card bg-surface p-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-inset text-accent-text">
          {isSetup ? (
            <KeyRound className="h-4 w-4" />
          ) : isWarning ? (
            <ShieldAlert className="h-4 w-4" />
          ) : (
            <AlertTriangle className="h-4 w-4" />
          )}
        </div>
        <div className="space-y-0.5">
          <p className="text-sm font-semibold text-ink">{title}</p>
          <p className="text-[13px] leading-relaxed text-ink-2">{message}</p>
        </div>
      </div>

      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex shrink-0 cursor-pointer items-center gap-2 self-start whitespace-nowrap rounded-full bg-inset px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-skeleton/70 focus-visible:outline-2 focus-visible:outline-accent sm:self-center"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      )}
    </div>
  );
}
