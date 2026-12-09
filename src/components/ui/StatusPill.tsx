import type { ReactNode } from 'react';
import { cn } from '@/src/lib/cn';

export type StatusPillVariant = 'neutral' | 'warn' | 'win' | 'loss';

export interface StatusPillProps {
  variant?: StatusPillVariant;
  children: ReactNode;
  className?: string;
}

export function StatusPill({
  variant = 'neutral',
  children,
  className,
}: StatusPillProps) {
  const variantClasses: Record<StatusPillVariant, string> = {
    neutral: 'bg-inset text-ink-2',
    warn: 'bg-inset text-accent-text',
    win: 'bg-inset text-ink',
    loss: 'bg-inset text-ink-2',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium leading-none',
        variantClasses[variant],
        className
      )}
    >
      {variant === 'win' ? (
        <span aria-hidden="true" className="size-1.5 rounded-full bg-chart-sage" />
      ) : null}
      {variant === 'loss' ? (
        <span aria-hidden="true" className="size-1.5 rounded-full bg-ink-2/40" />
      ) : null}
      {children}
    </span>
  );
}
