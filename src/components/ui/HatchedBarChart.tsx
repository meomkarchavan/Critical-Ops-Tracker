import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@/src/lib/cn';

export interface HatchedBarItem {
  label: string;
  value: number;
  displayValue?: string;
}

export interface HatchedBarChartProps {
  items: HatchedBarItem[];
  highlightIndex?: number;
  maxValue?: number;
  heightClass?: string;
  className?: string;
}

const PASTEL_COLORS = [
  'bg-chart-lavender',
  'bg-chart-periwinkle',
  'bg-chart-sage',
] as const;

export function HatchedBarChart({
  items,
  highlightIndex,
  maxValue,
  heightClass = 'h-40',
  className,
}: HatchedBarChartProps) {
  const prefersReducedMotion = useReducedMotion();

  if (items.length === 0) {
    return null;
  }

  const computedMax =
    maxValue ?? Math.max(100, ...items.map((item) => item.value));

  const resolvedHighlightIndex =
    typeof highlightIndex === 'number'
      ? highlightIndex
      : items.reduce(
          (bestIdx, item, idx, arr) =>
            item.value > arr[bestIdx].value ? idx : bestIdx,
          0
        );

  let pastelCursor = 0;

  return (
    <div
      className={cn('grid gap-2.5', className)}
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map((item, idx) => {
        const isHighlighted = idx === resolvedHighlightIndex;
        const hasValue = item.value > 0;
        const pct = hasValue
          ? Math.min(100, Math.round((item.value / Math.max(1, computedMax)) * 100))
          : 0;
        const targetHeight = hasValue ? `max(4px, ${pct}%)` : '0px';
        const barColorClass = isHighlighted
          ? 'bg-accent-btn accent-glow'
          : PASTEL_COLORS[pastelCursor++ % PASTEL_COLORS.length];

        return (
          <div key={`${item.label}-${idx}`} className="flex min-w-0 flex-col">
            <div
              className={cn(
                'hatch-track relative flex flex-col justify-end overflow-hidden rounded-row p-1.5',
                heightClass
              )}
            >
              {hasValue ? (
                <motion.div
                  initial={
                    prefersReducedMotion
                      ? { height: targetHeight }
                      : { height: '0px' }
                  }
                  animate={{ height: targetHeight }}
                  transition={{
                    duration: prefersReducedMotion ? 0 : 0.45,
                    delay: prefersReducedMotion ? 0 : idx * 0.08,
                    ease: 'easeOut',
                  }}
                  className={cn(
                    'relative flex w-full flex-col justify-end rounded-[10px] p-1.5',
                    barColorClass
                  )}
                >
                  <span className="self-start rounded-full bg-surface px-2 py-0.5 text-[11px] font-medium text-ink tabular-nums">
                    {item.displayValue ?? `${Math.round(item.value)}%`}
                  </span>
                </motion.div>
              ) : null}
            </div>
            <span
              className={cn(
                'mt-1.5 truncate text-center text-[11px] font-medium',
                isHighlighted ? 'text-ink' : 'text-ink-2'
              )}
            >
              {item.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}
