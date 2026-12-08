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
  const isWarning = variant === 'warning' || code === 'rate_limited' || code === 'insufficient_permissions';

  const borderClass = isSetup
    ? 'border-amber-500/30 bg-amber-500/[0.07]'
    : isWarning
      ? 'border-amber-500/25 bg-amber-500/[0.06]'
      : 'border-red-500/25 bg-red-500/[0.07]';

  const iconClass = isSetup || isWarning ? 'text-amber-400' : 'text-red-400';

  return (
    <div
      role="alert"
      className={`flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between ${borderClass}`}
    >
      <div className="flex items-start gap-3">
        <div className={`mt-0.5 shrink-0 ${iconClass}`}>
          {isSetup ? (
            <KeyRound className="h-5 w-5" />
          ) : isWarning ? (
            <ShieldAlert className="h-5 w-5" />
          ) : (
            <AlertTriangle className="h-5 w-5" />
          )}
        </div>
        <div className="space-y-1">
          <p className="text-sm font-semibold text-white">{title}</p>
          <p className="text-sm leading-relaxed text-slate-300">{message}</p>
        </div>
      </div>

      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-2 self-start rounded-md border border-white/15 bg-white/[0.05] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-white/[0.1] whitespace-nowrap shrink-0 sm:self-center cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      )}
    </div>
  );
}
