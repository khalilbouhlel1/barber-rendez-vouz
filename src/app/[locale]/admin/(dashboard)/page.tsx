import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Ltr } from '@/components/ltr';
import { listBookingsForDate, listReminderIssues, listUpcomingBookings } from '@/domain/bookings';
import { listServices } from '@/domain/schedule';
import { Link } from '@/i18n/navigation';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db';
import { formatTime, toDateTimeLocal } from '@/lib/format';
import { addDays, formatDateInZone, isValidDate, todayInZone } from '@/lib/time';
import { cancelAdminBookingAction, createManualBookingAction, moveBookingAction } from './actions';

const MESSAGES = new Set(['created', 'moved', 'cancelled']);

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ date?: string; message?: string; error?: string }>;
};

export default async function AdminAgendaPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('admin');
  const config = getConfig();
  const db = getDb();
  const now = new Date();
  const today = todayInZone(now, config.shopTimezone);
  const query = await searchParams;
  const date = query.date && isValidDate(query.date) ? query.date : today;
  const appLocale = locale === 'ar' ? 'ar' : 'fr';

  const agenda = listBookingsForDate(db, date, config.shopTimezone, { includeCancelled: true });
  const services = listServices(db);
  const activeServices = services.filter((service) => service.active);
  const serviceNames = new Map(
    services.map((service) => [service.id, appLocale === 'ar' ? service.nameAr : service.nameFr]),
  );
  const reminderIssues = listReminderIssues(db, now);
  const reminderIssueIds = new Set(reminderIssues.map((issue) => issue.booking.id));
  const calendarFailures = listUpcomingBookings(db, now, 200).filter(
    (booking) => booking.syncStatus === 'failed',
  );
  const message = query.message && MESSAGES.has(query.message) ? query.message : undefined;
  const tomorrow = addDays(today, 1);
  const tomorrowBookings =
    config.whatsapp.mode === 'manual' ? listBookingsForDate(db, tomorrow, config.shopTimezone) : [];

  const defaultStart = toDateTimeLocal(
    new Date(now.getTime() + 15 * 60_000).toISOString(),
    config.shopTimezone,
  );

  const errorText = (code: string): string => {
    if (code === 'slot_taken') return t('slotTaken');
    if (code === 'phone_limit') return t('phoneLimit');
    if (code === 'too_late') return t('tooLate');
    return t('invalidRequest');
  };

  const syncLabel = (status: string): string => {
    if (status === 'pending') return `⟳ ${t('syncPending')}`;
    if (status === 'synced') return `✓ ${t('syncSynced')}`;
    if (status === 'failed') return `! ${t('syncFailed')}`;
    if (status === 'deleted') return `– ${t('syncDeleted')}`;
    return `– ${t('syncSkipped')}`;
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">{t('dashboard')}</h1>
          <p className="mt-1 text-stone-600">
            {date === today ? `${t('today')} · ` : ''}
            {formatDateInZone(`${date}T12:00:00.000Z`, config.shopTimezone)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={`/admin?date=${addDays(date, -1)}`}
            aria-label={t('previousDay')}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-stone-300 bg-white text-lg hover:bg-stone-100"
          >
            <span aria-hidden="true">{appLocale === 'ar' ? '→' : '←'}</span>
          </Link>
          <Link
            href={`/admin?date=${addDays(date, 1)}`}
            aria-label={t('nextDay')}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-stone-300 bg-white text-lg hover:bg-stone-100"
          >
            <span aria-hidden="true">{appLocale === 'ar' ? '←' : '→'}</span>
          </Link>
        </div>
      </header>

      {message ? (
        <p className="rounded-lg border border-green-300 bg-green-50 px-4 py-3 text-sm text-green-900">
          {message === 'created' ? t('created') : message === 'moved' ? t('moved') : t('cancelled')}
        </p>
      ) : null}
      {query.error ? (
        <p
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          {errorText(query.error)}
        </p>
      ) : null}

      {reminderIssues.length > 0 || calendarFailures.length > 0 ? (
        <section
          aria-labelledby="issues-title"
          className="rounded-card border border-amber-300 bg-amber-50 p-4"
        >
          <h2 id="issues-title" className="font-semibold text-amber-950">
            {t('calendarIssues')}
          </h2>
          <ul className="mt-2 flex flex-col gap-1 text-sm text-amber-950">
            {calendarFailures.map((booking) => (
              <li key={`cal-${booking.id}`}>
                <Ltr>{formatTime(booking.startAt, appLocale, config.shopTimezone)}</Ltr>{' '}
                {booking.clientName} · {t('syncFailed')}
              </li>
            ))}
            {reminderIssues.map((issue) => (
              <li key={`rem-${issue.reminder.id}`}>
                <Ltr>{formatTime(issue.booking.startAt, appLocale, config.shopTimezone)}</Ltr>{' '}
                {issue.booking.clientName} · {t('reminderFailed')}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <details className="rounded-card border border-stone-200 bg-white p-2">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-center rounded-full bg-brand-700 px-6 font-semibold text-white hover:bg-brand-800">
          + {t('addWalkIn')}
        </summary>
        <form
          action={createManualBookingAction.bind(null, locale)}
          className="mt-4 flex flex-col gap-4 p-2"
        >
          <div className="flex flex-col gap-2">
            <label htmlFor="walkin-service" className="font-medium">
              {t('service')}
            </label>
            <select
              id="walkin-service"
              name="serviceId"
              required
              className="min-h-11 rounded-lg border border-stone-300 bg-white px-3 py-2"
            >
              {activeServices.map((service) => (
                <option key={service.id} value={service.id}>
                  {appLocale === 'ar' ? service.nameAr : service.nameFr} ({service.minutes} min)
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="walkin-datetime" className="font-medium">
              {t('dateTime')}
            </label>
            <input
              id="walkin-datetime"
              name="startLocal"
              type="datetime-local"
              required
              defaultValue={defaultStart}
              className="min-h-11 rounded-lg border border-stone-300 bg-white px-3 py-2"
            />
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="walkin-name" className="font-medium">
              {t('clientName')}
            </label>
            <input
              id="walkin-name"
              name="clientName"
              required
              minLength={2}
              maxLength={80}
              className="min-h-11 rounded-lg border border-stone-300 bg-white px-3 py-2"
            />
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="walkin-phone" className="font-medium">
              {t('clientPhone')}
            </label>
            <input
              id="walkin-phone"
              name="clientPhone"
              type="tel"
              inputMode="tel"
              required
              dir="ltr"
              className="min-h-11 rounded-lg border border-stone-300 bg-white px-3 py-2"
            />
          </div>
          <label htmlFor="walkin-consent" className="flex min-h-11 items-start gap-3">
            <input id="walkin-consent" name="consent" type="checkbox" className="mt-1 size-5" />
            <span className="text-sm">{t('consent')}</span>
          </label>
          <button
            type="submit"
            className="inline-flex min-h-12 items-center justify-center rounded-full bg-brand-700 px-6 font-semibold text-white hover:bg-brand-800"
          >
            {t('create')}
          </button>
        </form>
      </details>

      <section aria-labelledby="agenda-title">
        <h2 id="agenda-title" className="sr-only">
          {t('dashboard')}
        </h2>
        {agenda.length === 0 ? (
          <p className="rounded-card border border-stone-200 bg-white p-6 text-stone-600">
            {t('agendaEmpty')}
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {agenda.map((booking) => {
              const cancelled = booking.status === 'cancelled';
              return (
                <li
                  key={booking.id}
                  data-testid="agenda-item"
                  className={`rounded-card border p-4 ${
                    cancelled ? 'border-stone-200 bg-stone-100' : 'border-stone-200 bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-lg font-semibold">
                        <Ltr>
                          {formatTime(booking.startAt, appLocale, config.shopTimezone)} –{' '}
                          {formatTime(booking.endAt, appLocale, config.shopTimezone)}
                        </Ltr>
                      </p>
                      <p className={cancelled ? 'line-through' : ''}>{booking.clientName}</p>
                      <a
                        href={`tel:${booking.clientPhone}`}
                        className="inline-flex min-h-9 items-center text-sm text-stone-600 underline-offset-4 hover:underline"
                      >
                        <Ltr>{booking.clientPhone}</Ltr>
                      </a>
                      <p className="text-sm text-stone-600">
                        {serviceNames.get(booking.serviceId)}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1 text-xs">
                      <span className="rounded-full border border-stone-300 bg-stone-50 px-2 py-1">
                        {booking.createdVia === 'client' ? t('viaClient') : t('viaBarber')}
                      </span>
                      <span className="rounded-full border border-stone-300 bg-stone-50 px-2 py-1">
                        {cancelled ? `✕ ${t('statusCancelled')}` : `✓ ${t('statusConfirmed')}`}
                      </span>
                      <span className="rounded-full border border-stone-300 bg-stone-50 px-2 py-1">
                        {syncLabel(booking.syncStatus)}
                      </span>
                      {reminderIssueIds.has(booking.id) ? (
                        <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-1 text-amber-950">
                          ! {t('reminderFailed')}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  {!cancelled ? (
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                      <details className="flex-1 rounded-lg border border-stone-200">
                        <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium">
                          {t('move')}
                        </summary>
                        <form
                          action={moveBookingAction.bind(null, locale)}
                          className="flex flex-col gap-2 border-t border-stone-200 p-3"
                        >
                          <input type="hidden" name="bookingId" value={booking.id} />
                          <label htmlFor={`move-${booking.id}`} className="text-sm font-medium">
                            {t('newDateTime')}
                          </label>
                          <input
                            id={`move-${booking.id}`}
                            name="startLocal"
                            type="datetime-local"
                            required
                            defaultValue={toDateTimeLocal(booking.startAt, config.shopTimezone)}
                            className="min-h-11 rounded-lg border border-stone-300 bg-white px-3 py-2"
                          />
                          <button
                            type="submit"
                            className="inline-flex min-h-11 items-center justify-center rounded-full bg-stone-900 px-4 text-sm font-semibold text-white hover:bg-stone-800"
                          >
                            {t('moveSubmit')}
                          </button>
                        </form>
                      </details>
                      <details className="flex-1 rounded-lg border border-stone-200">
                        <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium text-red-800">
                          {t('cancelBooking')}
                        </summary>
                        <form
                          action={cancelAdminBookingAction.bind(null, locale)}
                          className="flex flex-col gap-2 border-t border-stone-200 p-3"
                        >
                          <input type="hidden" name="token" value={booking.token} />
                          <input type="hidden" name="date" value={date} />
                          <p className="text-sm">{t('confirmCancel')}</p>
                          <button
                            type="submit"
                            className="inline-flex min-h-11 items-center justify-center rounded-full bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-800"
                          >
                            {t('confirmCancel')}
                          </button>
                        </form>
                      </details>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {config.whatsapp.mode === 'manual' && tomorrowBookings.length > 0 ? (
        <section
          aria-labelledby="tomorrow-title"
          className="rounded-card border border-stone-200 bg-white p-4"
        >
          <h2 id="tomorrow-title" className="font-semibold">
            {t('tomorrow')} · {t('whatsappManual')}
          </h2>
          <ul className="mt-3 flex flex-col gap-2">
            {tomorrowBookings.map((booking) => {
              const message = t('reminderMessage', {
                name: booking.clientName,
                time: formatTime(booking.startAt, appLocale, config.shopTimezone),
                shop: config.shopName,
              });
              const link = `https://wa.me/${booking.clientPhone.replace(/\D/g, '')}?text=${encodeURIComponent(message)}`;
              return (
                <li key={booking.id} className="flex items-center justify-between gap-3 text-sm">
                  <span>
                    <Ltr>{formatTime(booking.startAt, appLocale, config.shopTimezone)}</Ltr>{' '}
                    {booking.clientName}
                  </span>
                  <a
                    href={link}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-11 items-center rounded-full border border-stone-300 px-4 font-medium hover:bg-stone-100"
                  >
                    {t('sendReminder')}
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
