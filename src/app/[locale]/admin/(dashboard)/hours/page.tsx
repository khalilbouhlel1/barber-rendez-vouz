import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Ltr } from '@/components/ltr';
import { listBookingsForDate } from '@/domain/bookings';
import { listBlockedTimes, listBookingsOnWeekday, listHours } from '@/domain/schedule';
import { requireBarber } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { formatDate, formatTime, weekdayName } from '@/lib/format';
import { todayInZone } from '@/lib/time';
import { addBlockedDayAction, removeBlockedTimeAction, saveHoursAction } from '../actions';

const WEEKDAYS_MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0];
const MESSAGES = new Set(['hours_saved', 'closure_added', 'closure_removed']);

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ message?: string; error?: string; weekday?: string; date?: string }>;
};

export default async function AdminHoursPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { shop } = await requireBarber();
  const t = await getTranslations('admin');
  const db = getDb();
  const now = new Date();
  const appLocale = locale.startsWith('ar') ? 'ar-TN' : 'fr';
  const shopHours = listHours(db, shop.id);
  const today = todayInZone(now, shop.timezone);
  const blocked = listBlockedTimes(db, shop.id, { fromIso: now.toISOString() });
  const query = await searchParams;
  const message = query.message && MESSAGES.has(query.message) ? query.message : undefined;

  const weekday = query.weekday !== undefined ? Number(query.weekday) : null;
  const conflicts =
    query.error === 'conflict'
      ? weekday !== null && weekday >= 0 && weekday <= 6
        ? listBookingsOnWeekday(db, shop.id, weekday, shop.timezone, now)
        : query.date
          ? listBookingsForDate(db, shop.id, query.date, shop.timezone)
          : []
      : [];

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-h2 font-semibold tracking-tight">{t('hours')}</h1>

      {message ? (
        <p className="rounded-lg border border-success bg-surface px-4 py-3 text-caption text-success">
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
          className="rounded-lg border border-danger bg-surface px-4 py-3 text-caption text-danger"
        >
          <p>{query.error === 'conflict' ? t('scheduleConflict') : t('invalidRequest')}</p>
          {conflicts.length > 0 ? (
            <>
              <p className="mt-2 font-semibold">{t('conflictingBookings')}</p>
              <ul className="mt-1">
                {conflicts.map((booking) => (
                  <li key={booking.id}>
                    {booking.clientName} ·{' '}
                    <Ltr>{formatTime(booking.startAt, appLocale, shop.timezone)}</Ltr>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      ) : null}

      <section aria-labelledby="opening-hours-title">
        <h2 id="opening-hours-title" className="text-title font-semibold">
          {t('hours')}
        </h2>
        <ul className="mt-3 flex flex-col divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
          {WEEKDAYS_MONDAY_FIRST.map((weekdayValue) => {
            const row = shopHours.find((item) => item.weekday === weekdayValue);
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
                    <label htmlFor={`open-${weekdayValue}`} className="text-caption text-muted">
                      {t('open')}
                    </label>
                    <input
                      id={`open-${weekdayValue}`}
                      name="open"
                      type="time"
                      defaultValue={row?.open ?? '09:00'}
                      className="min-h-11 rounded-lg border border-line px-2 py-1"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor={`close-${weekdayValue}`} className="text-caption text-muted">
                      {t('close')}
                    </label>
                    <input
                      id={`close-${weekdayValue}`}
                      name="close"
                      type="time"
                      defaultValue={row?.close ?? '18:00'}
                      className="min-h-11 rounded-lg border border-line px-2 py-1"
                    />
                  </div>
                  <label
                    htmlFor={`closed-${weekdayValue}`}
                    className="flex min-h-11 items-center gap-2 text-caption"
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
                    className="ms-auto inline-flex min-h-11 items-center justify-center rounded-full bg-ink px-4 text-caption font-semibold text-bg hover:opacity-90"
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
        <h2 id="closures-title" className="text-title font-semibold">
          {t('daysOff')}
        </h2>
        <form
          action={addBlockedDayAction.bind(null, locale)}
          className="mt-3 flex flex-wrap items-end gap-3 rounded-card border border-line bg-surface p-4"
        >
          <div className="flex flex-col gap-1">
            <label htmlFor="closure-date" className="text-caption font-medium">
              {t('date')}
            </label>
            <input
              id="closure-date"
              name="date"
              type="date"
              required
              min={today}
              className="min-h-11 rounded-lg border border-line px-3 py-2"
            />
          </div>
          <div className="flex min-w-48 flex-1 flex-col gap-1">
            <label htmlFor="closure-note" className="text-caption font-medium">
              {t('note')}
            </label>
            <input
              id="closure-note"
              name="note"
              maxLength={200}
              className="min-h-11 rounded-lg border border-line px-3 py-2"
            />
          </div>
          <button
            type="submit"
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-ink px-5 text-caption font-semibold text-bg hover:opacity-90"
          >
            {t('addClosure')}
          </button>
        </form>

        {blocked.length === 0 ? (
          <p className="mt-3 text-muted">—</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2">
            {blocked.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-card border border-line bg-surface px-4 py-3"
              >
                <div>
                  <p className="font-medium">
                    <Ltr>{formatDate(item.startAt, appLocale, shop.timezone)}</Ltr>
                  </p>
                  {item.note ? <p className="text-caption text-muted">{item.note}</p> : null}
                </div>
                <form action={removeBlockedTimeAction.bind(null, locale)}>
                  <input type="hidden" name="id" value={item.id} />
                  <button
                    type="submit"
                    className="inline-flex min-h-11 items-center rounded-full border border-line px-4 text-caption font-medium hover:bg-surface-2"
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
