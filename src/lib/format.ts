export type AppLocale = 'fr' | 'ar-TN';

/** Western digits in both languages, as required. */
export function intlLocale(locale: AppLocale): string {
  return locale.startsWith('ar') ? 'ar-TN-u-nu-latn' : 'fr-TN';
}

export function formatDate(iso: string, locale: AppLocale, timeZone: string): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(iso));
}

export function formatTime(iso: string, locale: AppLocale, timeZone: string): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso));
}

export function formatShortDate(date: string, locale: AppLocale): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(new Date(`${date}T12:00:00.000Z`));
}

export function weekdayName(weekday: number, locale: AppLocale): string {
  // 2024-01-07 is a Sunday, so it anchors the 0 = Sunday convention.
  const date = new Date(Date.UTC(2024, 0, 7 + weekday, 12));
  return new Intl.DateTimeFormat(intlLocale(locale), { weekday: 'long', timeZone: 'UTC' }).format(
    date,
  );
}

export function formatHoursRange(open: string, close: string): string {
  return `${open}–${close}`;
}

/** Value for an <input type="datetime-local"> in the shop time zone. */
export function toDateTimeLocal(iso: string, timeZone: string): string {
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso));
  return `${date}T${time}`;
}
