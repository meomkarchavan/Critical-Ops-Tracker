export interface LocalHourSlot {
  utcHour: number;
  localHour: number;
  localMinute: number;
  label: string;
}

/**
 * Converts a UTC hour (0..23) into the target IANA timezone's local hour/minute
 * using Intl.DateTimeFormat (handles fractional offsets like +5:30/+5:45 and DST).
 */
export function convertUtcHourToZone(
  utcHour: number,
  timeZone?: string,
  referenceDate: Date = new Date()
): LocalHourSlot {
  const safeUtcHour = ((Math.floor(utcHour) % 24) + 24) % 24;
  const probe = new Date(
    Date.UTC(
      referenceDate.getUTCFullYear(),
      referenceDate.getUTCMonth(),
      referenceDate.getUTCDate(),
      safeUtcHour,
      0,
      0
    )
  );

  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: timeZone || undefined,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(probe);
  const hourPart = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const minutePart = parts.find((p) => p.type === 'minute')?.value ?? '00';
  const localHour = Number(hourPart) % 24;
  const localMinute = Number(minutePart) % 60;

  return {
    utcHour: safeUtcHour,
    localHour,
    localMinute,
    label: `${String(localHour).padStart(2, '0')}:${String(localMinute).padStart(2, '0')}`,
  };
}

export function getBrowserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function buildHeatmapHours(useUtc: boolean, timeZone?: string): LocalHourSlot[] {
  const tz = useUtc ? 'UTC' : timeZone || getBrowserTimeZone();
  const ref = new Date();
  return Array.from({ length: 24 }, (_, utcHour) =>
    convertUtcHourToZone(utcHour, tz, ref)
  );
}
