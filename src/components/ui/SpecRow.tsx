import type { ReactNode } from 'react';

export interface SpecRowProps {
  icon?: ReactNode;
  label: string;
  value: ReactNode;
  highlightValue?: boolean;
  onClick?: () => void;
  className?: string;
}

export function SpecRow({
  icon,
  label,
  value,
  highlightValue = false,
  onClick,
  className = '',
}: SpecRowProps) {
  const isClickable = typeof onClick === 'function';
  const baseClass =
    'flex w-full items-center justify-between gap-3 rounded-[14px] bg-inset px-3.5 py-2.5 text-left';
  const interactiveClass = isClickable
    ? 'cursor-pointer transition-colors hover:bg-skeleton/70 focus-visible:outline-2 focus-visible:outline-accent'
    : '';

  const content = (
    <>
      <span className="flex min-w-0 items-center gap-2.5">
        {icon ? (
          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-surface text-ink-2">
            {icon}
          </span>
        ) : null}
        <span className="truncate text-[13px] font-normal text-ink-2">{label}</span>
      </span>
      <span
        className={`shrink-0 text-[13px] font-medium tabular-nums ${
          highlightValue ? 'text-accent-text' : 'text-ink'
        }`}
      >
        {value}
      </span>
    </>
  );

  if (isClickable) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`${baseClass} ${interactiveClass} ${className}`.trim()}
      >
        {content}
      </button>
    );
  }

  return <div className={`${baseClass} ${className}`.trim()}>{content}</div>;
}
