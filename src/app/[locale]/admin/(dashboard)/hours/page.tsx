import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Ltr } from '@/components/ltr';
import { listBookingsForDate } from '@/domain/bookings';
import { listBookingsOnWeekday, listClosures, listHours } from '@/domain/schedule';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db';
import { formatTime, weekdayName } from '@/lib/format';
import { todayInZone } from '@/lib/time';
import { addClosureAction, removeClosureAction, saveHoursAction } from '../actions';

const WEEKDAYS_MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0];
const MESSAGES = new Set(['hours_saved', 'closure_added', 'closure_removed']);

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    message?: string;
    error?: string;
    weekday?: string;
    date?: string;
  }>;
};

export default async function AdminHoursPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('admin');
  const config = getConfig();
  const db = getDb();
  const now = new Date();
  const appLocale = locale === 'ar' ? 'ar' : 'fr';
  const hours = listHours(db);
  const today = todayInZone(now, config.shopTimezone);
  const closures = listClosures(db, { fromDate: today });
  const query = await searchParams;
  const message = query.message && MESSAGES.has(query.message) ? query.message : undefined;

  const weekday = query.weekday !== undefined ? Number(query.weekday) : null;
  const conflicts =
    query.error === 'conflict'
      ? weekday !== null && weekday >= 0 && weekday <= 6
        ? listBookingsOnWeekday(db, weekday, now)
        : query.date
          ? listBookingsForDate(db, query.date, config.shopTimezone)
          : []
      : [];

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-semibold tracking-tight">{t('hours')}</h1>

      {message ? (
        <p className="rounded-lg border border-green-300 bg-green-50 px-4 py-3 text-sm text-green-900">
          {message === 'hours_saved'
            ? t('hoursSaved')
            : message === 'closure_added'
              ? t('closureAdded')
              : t('closureRemoved')}
        </p>
      ) : null}
      {query.error ? (
        <div
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          <p>{query.error === 'conflict' ? t('scheduleConflict') : t('invalidRequest')}</p>
          {conflicts.length > 0 ? (
            <>
              <p className="mt-2 font-semibold">{t('conflictingBookings')}</p>
              <ul className="mt-1">
                {conflicts.map((booking) => (
                  <li key={booking.id}>
                    {booking.clientName} ·{' '}
                    <Ltr>{formatTime(booking.startAt, appLocale, config.shopTimezone)}</Ltr>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      ) : null}

      <section aria-labelledby="opening-hours-title">
        <h2 id="opening-hours-title" className="text-lg font-semibold">
          {t('hours')}
        </h2>
        <ul className="mt-3 flex flex-col divide-y divide-stone-100 overflow-hidden rounded-card border border-stone-200 bg-white">
          {WEEKDAYS_MONDAY_FIRST.map((weekdayValue) => {
            const row = hours.find((item) => item.weekday === weekdayValue);
            return (
              <li key={weekdayValue} className="p-3">
                <form
                  action={saveHoursAction.bind(null, locale)}
                  className="flex flex-wrap items-end gap-3"
                >
                  <input type="hidden" name="weekday" value={weekdayValue} />
                  <p className="min-w-28 font-medium capitalize">
                    {weekdayName(weekdayValue, appLocale)}
                  </p>
                  <div className="flex flex-col gap-1">
                    <label htmlFor={`open-${weekdayValue}`} className="text-xs text-stone-600">
                      {t('open')}
                    </label>
                    <input
                      id={`open-${weekdayValue}`}
                      name="open"
                      type="time"
                      defaultValue={row?.open ?? '09:00'}
                      className="min-h-11 rounded-lg border border-stone-300 px-2 py-1"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor={`close-${weekdayValue}`} className="text-xs text-stone-600">
                      {t('close')}
                    </label>
                    <input
                      id={`close-${weekdayValue}`}
                      name="close"
                      type="time"
                      defaultValue={row?.close ?? '19:00'}
                      className="min-h-11 rounded-lg border border-stone-300 px-2 py-1"
                    />
                  </div>
                  <label
                    htmlFor={`closed-${weekdayValue}`}
                    className="flex min-h-11 items-center gap-2 text-sm"
                  >
                    <input
                      id={`closed-${weekdayValue}`}
                      name="closed"
                      type="checkbox"
                      defaultChecked={!row}
                      className="size-5"
                    />
                    {t('closedDay')}
                  </label>
                  <button
                    type="submit"
                    className="ms-auto inline-flex min-h-11 items-center justify-center rounded-full bg-stone-900 px-4 text-sm font-semibold text-white hover:bg-stone-800"
                  >
                    {t('saveHours')}
                  </button>
                </form>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="closures-title">
        <h2 id="closures-title" className="text-lg font-semibold">
          {t('closures')}
        </h2>
        <form
          action={addClosureAction.bind(null, locale)}
          className="mt-3 flex flex-wrap items-end gap-3 rounded-card border border-stone-200 bg-white p-4"
        >
          <div className="flex flex-col gap-1">
            <label htmlFor="closure-date" className="text-sm font-medium">
              {t('date')}
            </label>
            <input
              id="closure-date"
              name="date"
              type="date"
              required
              min={today}
              className="min-h-11 rounded-lg border border-stone-300 px-3 py-2"
            />
          </div>
          <div className="flex min-w-48 flex-1 flex-col gap-1">
            <label htmlFor="closure-note" className="text-sm font-medium">
              {t('note')}
            </label>
            <input
              id="closure-note"
              name="note"
              maxLength={200}
              className="min-h-11 rounded-lg border border-stone-300 px-3 py-2"
            />
          </div>
          <button
            type="submit"
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-brand-700 px-5 text-sm font-semibold text-white hover:bg-brand-800"
          >
            {t('addClosure')}
          </button>
        </form>

        {closures.length === 0 ? (
          <p className="mt-3 text-stone-600">—</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2">
            {closures.map((closure) => (
              <li
                key={closure.id}
                className="flex items-center justify-between gap-3 rounded-card border border-stone-200 bg-white px-4 py-3"
              >
                <div>
                  <p className="font-medium">
                    <Ltr>{closure.date}</Ltr>
                  </p>
                  {closure.note ? <p className="text-sm text-stone-600">{closure.note}</p> : null}
                </div>
                <form action={removeClosureAction.bind(null, locale)}>
                  <input type="hidden" name="id" value={closure.id} />
                  <button
                    type="submit"
                    className="inline-flex min-h-11 items-center rounded-full border border-stone-300 px-4 text-sm font-medium hover:bg-stone-100"
                  >
                    {t('remove')}
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
