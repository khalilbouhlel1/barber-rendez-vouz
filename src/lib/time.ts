const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let cached = formatterCache.get(timeZone);
  if (!cached) {
    cached = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    formatterCache.set(timeZone, cached);
  }
  return cached;
}

export type ZonedParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number;
};

export function zonedParts(value: Date | number, timeZone: string): ZonedParts {
  const date = typeof value === 'number' ? new Date(value) : value;
  const parts = formatter(timeZone).formatToParts(date);
  const read = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);
  const year = read('year');
  const month = read('month');
  const day = read('day');
  return {
    year,
    month,
    day,
    hour: read('hour'),
    minute: read('minute'),
    second: read('second'),
    weekday: new Date(Date.UTC(year, month - 1, day)).getUTCDay(),
  };
}

function offsetMs(utcMs: number, timeZone: string): number {
  const parts = zonedParts(utcMs, timeZone);
  return (
    Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - utcMs
  );
}

/**
 * Converts a shop-local wall time to a UTC instant. Returns `valid: false` for wall times that
 * do not exist (spring-forward gap). Ambiguous fall-back times resolve deterministically to one
 * of the two occurrences.
 */
export function zonedTimeToUtc(
  date: string,
  time: string,
  timeZone: string,
): { iso: string; epochMs: number; valid: boolean } {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  let epochMs = guess - offsetMs(guess, timeZone);
  epochMs = guess - offsetMs(epochMs, timeZone);
  const parts = zonedParts(epochMs, timeZone);
  const valid =
    parts.year === year &&
    parts.month === month &&
    parts.day === day &&
    parts.hour === hour &&
    parts.minute === minute;
  return { iso: new Date(epochMs).toISOString(), epochMs, valid };
}

export function formatDateInZone(value: Date | number | string, timeZone: string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  const parts = zonedParts(date, timeZone);
  return `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

export function formatTimeInZone(value: Date | number | string, timeZone: string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  const parts = zonedParts(date, timeZone);
  return `${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`;
}

export function weekdayOfDate(date: string): number {
  return new Date(`${date}T00:00:00.000Z`).getUTCDay();
}

export function addDays(date: string, days: number): string {
  const base = new Date(`${date}T00:00:00.000Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

export function todayInZone(now: Date, timeZone: string): string {
  return formatDateInZone(now, timeZone);
}

export function isValidDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

export function isValidTime(time: string): boolean {
  if (!/^\d{2}:\d{2}$/.test(time)) return false;
  const [hour, minute] = time.split(':').map(Number);
  return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59;
}

export function timeToMinutes(time: string): number {
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
}

export function minutesToTime(minutes: number): string {
  const normalized = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(normalized / 60)).padStart(2, '0')}:${String(normalized % 60).padStart(2, '0')}`;
}

/**
 * First UTC instant that belongs to the given shop-local calendar date. Tries midnight first and
 * falls back to later hours for zones where DST skips midnight. The next date's start minus this
 * one gives the real 23/24/25-hour day length.
 */
export function startOfDateUtc(date: string, timeZone: string): number {
  for (let hour = 0; hour < 4; hour += 1) {
    const candidate = zonedTimeToUtc(date, `${String(hour).padStart(2, '0')}:00`, timeZone);
    if (candidate.valid) return candidate.epochMs;
  }
  throw new Error(`Cannot resolve start of ${date} in ${timeZone}`);
}

export function addMinutesIso(iso: string, minutes: number): string {
  return new Date(new Date(iso).getTime() + minutes * 60_000).toISOString();
}

export function subtractMinutesIso(iso: string, minutes: number): string {
  return addMinutesIso(iso, -minutes);
}
