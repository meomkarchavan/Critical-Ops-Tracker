import { motion, useReducedMotion } from 'motion/react';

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
  className = '',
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
      className={`grid gap-2.5 ${className}`.trim()}
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map((item, idx) => {
        const isHighlighted = idx === resolvedHighlightIndex;
        const pct = Math.max(
          16,
          Math.min(100, Math.round((item.value / Math.max(1, computedMax)) * 100))
        );
        const barColorClass = isHighlighted
          ? 'bg-accent-btn accent-glow'
          : PASTEL_COLORS[pastelCursor++ % PASTEL_COLORS.length];

        return (
          <div
            key={`${item.label}-${idx}`}
            className={`hatch-track relative flex ${heightClass} flex-col justify-end overflow-hidden rounded-[16px] p-1.5`}
          >
            <motion.div
              initial={prefersReducedMotion ? { height: `${pct}%` } : { height: '0%' }}
              animate={{ height: `${pct}%` }}
              transition={{
                duration: prefersReducedMotion ? 0 : 0.45,
                delay: prefersReducedMotion ? 0 : idx * 0.08,
                ease: 'easeOut',
              }}
              className={`relative flex w-full flex-col justify-between rounded-[12px] p-2 ${barColorClass}`}
            >
              <span
                className={`truncate text-[11px] font-medium leading-tight ${
                  isHighlighted ? 'text-accent-btn-fg' : 'text-ink'
                }`}
              >
                {item.label}
              </span>
              <span className="self-start rounded-full bg-surface px-2 py-0.5 text-[11px] font-medium text-ink tabular-nums">
                {item.displayValue ?? `${Math.round(item.value)}%`}
              </span>
            </motion.div>
          </div>
        );
      })}
    </div>
  );
}
