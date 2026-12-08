/**
 * Goal ETA Projection Math using recency-weighted Ordinary Least Squares (OLS)
 * over daily snapshot series (last 14-30 days).
 */

export interface DailyMetricPoint {
  date: string; // YYYY-MM-DD
  value: number;
}

export type EtaStatus = 'completed' | 'on_track' | 'off_pace' | 'insufficient_data';

export interface GoalEtaProjection {
  status: EtaStatus;
  progressPct: number;
  dailySlope: number | null;
  expectedDays: number | null;
  optimisticDays: number | null;
  etaDate: string | null;
  optimisticEtaDate: string | null;
  message: string;
}

function parseUtcDayMs(dateStr: string): number {
  const ms = Date.parse(`${dateStr.slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(ms) ? ms : 0;
}

function addDaysUtc(baseDateStr: string, days: number): string {
  const baseMs = parseUtcDayMs(baseDateStr);
  const target = new Date(baseMs + days * 86_400_000);
  return target.toISOString().slice(0, 10);
}

/**
 * Compute recency-weighted OLS slope (units per day) from daily points.
 * Exact on linear trends while emphasizing recent momentum on noisy series.
 */
export function computeWeightedDailySlope(points: DailyMetricPoint[]): number | null {
  // Collapse multiple readings on the same date to the latest value
  const byDate = new Map<string, number>();
  for (const pt of points) {
    if (!pt.date || !Number.isFinite(pt.value)) continue;
    byDate.set(pt.date.slice(0, 10), pt.value);
  }

  const ordered = Array.from(byDate.entries())
    .map(([date, value]) => ({ date, dayMs: parseUtcDayMs(date), value }))
    .filter((p) => p.dayMs > 0)
    .sort((a, b) => a.dayMs - b.dayMs);

  if (ordered.length < 3) return null;

  const firstDayMs = ordered[0].dayMs;
  const xs = ordered.map((p) => (p.dayMs - firstDayMs) / 86_400_000);
  const ys = ordered.map((p) => p.value);
  const maxX = xs[xs.length - 1];

  // Exponential recency weights (half-life ~14 days)
  const ws = xs.map((x) => Math.exp(-0.05 * (maxX - x)));
  const sumW = ws.reduce((s, w) => s + w, 0);
  if (sumW <= 0) return null;

  const meanX = xs.reduce((s, x, i) => s + ws[i] * x, 0) / sumW;
  const meanY = ys.reduce((s, y, i) => s + ws[i] * y, 0) / sumW;

  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i++) {
    const dx = xs[i] - meanX;
    num += ws[i] * dx * (ys[i] - meanY);
    den += ws[i] * dx * dx;
  }

  if (den <= 1e-9) return 0;
  return num / den;
}

export function projectGoalEta(options: {
  startValue: number;
  currentValue: number;
  targetValue: number;
  points: DailyMetricPoint[];
  todayDate?: string;
}): GoalEtaProjection {
  const today = (options.todayDate ?? new Date().toISOString().slice(0, 10)).slice(0, 10);
  const span = options.targetValue - options.startValue;
  const rawProgress =
    span > 0
      ? ((options.currentValue - options.startValue) / span) * 100
      : options.currentValue >= options.targetValue
        ? 100
        : 0;
  const progressPct = Math.min(100, Math.max(0, Math.round(rawProgress)));

  if (options.currentValue >= options.targetValue) {
    return {
      status: 'completed',
      progressPct: 100,
      dailySlope: null,
      expectedDays: 0,
      optimisticDays: 0,
      etaDate: today,
      optimisticEtaDate: today,
      message: 'Goal reached!',
    };
  }

  const slope = computeWeightedDailySlope(options.points);
  if (slope === null) {
    return {
      status: 'insufficient_data',
      progressPct,
      dailySlope: null,
      expectedDays: null,
      optimisticDays: null,
      etaDate: null,
      optimisticEtaDate: null,
      message: 'Need more recent games',
    };
  }

  const roundedSlope = Math.round(slope * 1000) / 1000;
  if (slope <= 0.0005) {
    return {
      status: 'off_pace',
      progressPct,
      dailySlope: roundedSlope,
      expectedDays: null,
      optimisticDays: null,
      etaDate: null,
      optimisticEtaDate: null,
      message: 'Off pace (trending flat/down)',
    };
  }

  const remaining = options.targetValue - options.currentValue;
  const expectedDays = Math.max(1, Math.ceil(remaining / slope - 1e-9));
  const optimisticDays = Math.max(1, Math.ceil(remaining / (slope * 1.25) - 1e-9));

  if (expectedDays > 365) {
    return {
      status: 'off_pace',
      progressPct,
      dailySlope: roundedSlope,
      expectedDays,
      optimisticDays,
      etaDate: null,
      optimisticEtaDate: null,
      message: 'Slow pace (over 1 year at current rate)',
    };
  }

  const etaDate = addDaysUtc(today, expectedDays);
  const optimisticEtaDate = addDaysUtc(today, optimisticDays);

  return {
    status: 'on_track',
    progressPct,
    dailySlope: roundedSlope,
    expectedDays,
    optimisticDays,
    etaDate,
    optimisticEtaDate,
    message:
      optimisticDays === expectedDays
        ? `Est. ${expectedDays}d (${etaDate})`
        : `Est. ${optimisticDays}–${expectedDays}d (${etaDate})`,
  };
}
