import { ArrowUpRight } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { ReactNode } from 'react';
import { PebbleCard } from './PebbleCard';

export interface KpiCardProps {
  icon: ReactNode;
  label: string;
  value: string | number;
  subtext?: string;
  onClick?: () => void;
  ariaLabel?: string;
  className?: string;
}

export function KpiCard({
  icon,
  label,
  value,
  subtext,
  onClick,
  ariaLabel,
  className = '',
}: KpiCardProps) {
  const prefersReducedMotion = useReducedMotion();
  const isClickable = typeof onClick === 'function';

  return (
    <PebbleCard
      interactive={isClickable}
      onClick={onClick}
      className={`flex flex-col justify-between ${className}`.trim()}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-inset text-ink">
          {icon}
        </div>
        {isClickable ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClick?.();
            }}
            aria-label={ariaLabel ?? `View details for ${label}`}
            className="grid size-9 shrink-0 place-items-center rounded-full bg-inset text-ink-2 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
          >
            <ArrowUpRight className="size-4" strokeWidth={1.75} />
          </button>
        ) : (
          <span
            aria-hidden="true"
            className="grid size-9 shrink-0 place-items-center rounded-full bg-inset/60 text-ink-2/60"
          >
            <ArrowUpRight className="size-4" strokeWidth={1.75} />
          </span>
        )}
      </div>

      <div className="mt-4">
        <p className="text-[13px] font-normal leading-snug text-ink-2">{label}</p>
        <div className="relative mt-0.5 min-h-[32px] overflow-hidden">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.p
              key={String(value)}
              initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.28, ease: 'easeOut' }}
              className="text-2xl font-medium tracking-tight text-ink tabular-nums"
            >
              {value}
            </motion.p>
          </AnimatePresence>
        </div>
        {subtext ? (
          <p className="mt-0.5 text-[11px] text-ink-2 tabular-nums">{subtext}</p>
        ) : null}
      </div>
    </PebbleCard>
  );
}
