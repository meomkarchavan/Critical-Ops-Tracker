import type { HTMLAttributes, ReactNode } from 'react';

export interface PebbleCardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  interactive?: boolean;
  inset?: boolean;
}

export function PebbleCard({
  children,
  interactive = false,
  inset = false,
  className = '',
  ...rest
}: PebbleCardProps) {
  const surfaceClass = inset ? 'bg-inset rounded-[14px]' : 'bg-surface rounded-[22px]';
  const interactiveClass = interactive
    ? 'cursor-pointer hover:-translate-y-0.5 transition-transform duration-200 focus-visible:outline-2 focus-visible:outline-accent'
    : '';

  return (
    <div
      className={`pebble-card p-4 ${surfaceClass} ${interactiveClass} ${className}`.trim()}
      {...rest}
    >
      {children}
    </div>
  );
}
