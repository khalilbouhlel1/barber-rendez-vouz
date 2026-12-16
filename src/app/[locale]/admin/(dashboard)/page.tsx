import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Ltr } from '@/components/ltr';
import { ChevronLeftIcon, ChevronRightIcon, PhoneIcon } from '@/components/ui/icons';
import { listBookingsForDate } from '@/domain/bookings';
import { listServices } from '@/domain/schedule';
import { Link } from '@/i18n/navigation';
import { requireBarber } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { formatTime } from '@/lib/format';
import { addDays, formatDateInZone, isValidDate, todayInZone } from '@/lib/time';
import { cancelAdminBookingAction } from './actions';

const MESSAGES = new Set(['created', 'moved', 'cancelled']);

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ date?: string; message?: string; error?: string }>;
};

export default async function AdminTodayPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { shop } = await requireBarber();
  const t = await getTranslations('admin');
  const db = getDb();
  const now = new Date();
  const today = todayInZone(now, shop.timezone);
  const query = await searchParams;
  const date = query.date && isValidDate(query.date) ? query.date : today;
  const appLocale = locale.startsWith('ar') ? 'ar-TN' : 'fr';

  const agenda = listBookingsForDate(db, shop.id, date, shop.timezone, {
    includeCancelled: true,
  });
  const serviceNames = new Map(
    listServices(db, shop.id).map((service) => [
      service.id,
      appLocale.startsWith('ar') ? service.nameAr : service.nameFr,
    ]),
  );
  const nextUp = agenda.find(
    (booking) =>
      booking.status === 'confirmed' && new Date(booking.startAt).getTime() >= now.getTime(),
  );
  const message = query.message && MESSAGES.has(query.message) ? query.message : undefined;

  const errorText = (code: string): string => {
    if (code === 'slot_taken') return t('slotTaken');
    if (code === 'phone_limit') return t('phoneLimit');
    if (code === 'too_late') return t('tooLate');
    return t('invalidRequest');
  };

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-h2 font-semibold tracking-tight">{t('dashboard')}</h1>
          <p className="mt-1 text-caption text-muted">
            {date === today ? `${t('today')} · ` : ''}
            {formatDateInZone(`${date}T12:00:00.000Z`, shop.timezone)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={`/admin?date=${addDays(date, -1)}`}
            aria-label={t('previousDay')}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-control border border-line bg-surface hover:bg-surface-2"
          >
            <ChevronLeftIcon className="rtl:rotate-180" />
          </Link>
          <Link
            href={`/admin?date=${addDays(date, 1)}`}
            aria-label={t('nextDay')}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-control border border-line bg-surface hover:bg-surface-2"
          >
            <ChevronRightIcon className="rtl:rotate-180" />
          </Link>
        </div>
      </header>

      {message ? (
        <p className="rounded-control border border-success bg-surface px-4 py-3 text-caption text-success">
          {message === 'created' ? t('created') : message === 'moved' ? t('moved') : t('cancelled')}
        </p>
      ) : null}
      {query.error ? (
        <p
          role="alert"
          className="rounded-control border border-danger bg-surface px-4 py-3 text-caption text-danger"
        >
          {errorText(query.error)}
        </p>
      ) : null}

      {agenda.length === 0 ? (
        <p className="rounded-card border border-line bg-surface p-6 text-muted">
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
                  cancelled
                    ? 'border-line bg-surface-2'
                    : booking.id === nextUp?.id
                      ? 'border-accent-strong bg-accent-soft'
                      : 'border-line bg-surface'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="tabular text-lead font-semibold">
                      <Ltr>
                        {formatTime(booking.startAt, appLocale, shop.timezone)} –{' '}
                        {formatTime(booking.endAt, appLocale, shop.timezone)}
                      </Ltr>
                    </p>
                    <p className={cancelled ? 'line-through' : ''}>{booking.clientName}</p>
                    <a
                      href={`tel:${booking.clientPhone}`}
                      className="inline-flex min-h-9 items-center gap-1 text-caption text-muted underline-offset-4 hover:text-ink hover:underline"
                    >
                      <PhoneIcon className="size-4" />
                      <Ltr>{booking.clientPhone}</Ltr>
                    </a>
                    <p className="text-caption text-muted">{serviceNames.get(booking.serviceId)}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1 text-[11px]">
                    {booking.id === nextUp?.id ? (
                      <span className="rounded-chip border border-accent-strong bg-surface px-2 py-1 font-semibold">
                        {t('nextUp')}
                      </span>
                    ) : null}
                    <span className="rounded-chip border border-line bg-bg px-2 py-1">
                      {booking.createdVia === 'client' ? t('viaClient') : t('viaBarber')}
                    </span>
                    <span className="rounded-chip border border-line bg-bg px-2 py-1">
                      {cancelled ? t('statusCancelled') : t('statusConfirmed')}
                    </span>
                  </div>
                </div>
                {!cancelled ? (
                  <details className="mt-3 rounded-control border border-line">
                    <summary className="flex min-h-11 cursor-pointer items-center px-3 text-caption font-medium text-danger">
                      {t('cancelBooking')}
                    </summary>
                    <form
                      action={cancelAdminBookingAction.bind(null, locale)}
                      className="flex flex-col gap-2 border-t border-line p-3"
                    >
                      <input type="hidden" name="cancelToken" value={booking.cancelToken} />
                      <input type="hidden" name="date" value={date} />
                      <p className="text-caption">{t('confirmCancel')}</p>
                      <button
                        type="submit"
                        className="inline-flex min-h-11 items-center justify-center rounded-control bg-danger px-4 text-caption font-semibold text-on-danger hover:opacity-90"
                      >
                        {t('confirmCancel')}
                      </button>
                    </form>
                  </details>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
