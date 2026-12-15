import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Ltr } from '@/components/ltr';
import { getBookingByToken } from '@/domain/bookings';
import { getService, getSettings } from '@/domain/schedule';
import { Link } from '@/i18n/navigation';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db';
import { formatDate, formatTime } from '@/lib/format';
import { cancelBookingAction } from './actions';

type Props = {
  params: Promise<{ locale: string; token: string }>;
  searchParams: Promise<{ error?: string }>;
};

export default async function BookingPage({ params, searchParams }: Props) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  const db = getDb();
  const booking = getBookingByToken(db, token);
  if (!booking) notFound();

  const t = await getTranslations('booking');
  const config = getConfig();
  const service = getService(db, booking.serviceId);
  const settings = getSettings(db);
  const appLocale = locale === 'ar' ? 'ar' : 'fr';
  const now = new Date();
  const tooLate =
    new Date(booking.startAt).getTime() - now.getTime() < settings.cancelCutoffMinutes * 60_000;
  const cancelled = booking.status === 'cancelled';
  const error = (await searchParams).error;

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-6 py-8">
      <div>
        <p className="text-sm font-medium uppercase tracking-widest text-brand-700">
          {config.shopName}
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">
          {cancelled ? t('cancelledTitle') : t('confirmedTitle')}
        </h1>
      </div>

      {error === 'too_late' ? (
        <p
          role="alert"
          className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
        >
          {t('errorTooLate')}
        </p>
      ) : null}

      <dl className="divide-y divide-stone-100 overflow-hidden rounded-card border border-stone-200 bg-white">
        <div className="flex items-start justify-between gap-4 px-4 py-3">
          <dt className="text-stone-600">{t('service')}</dt>
          <dd className="text-end font-medium">
            {service ? (appLocale === 'ar' ? service.nameAr : service.nameFr) : '—'}
          </dd>
        </div>
        <div className="flex items-start justify-between gap-4 px-4 py-3">
          <dt className="text-stone-600">{t('when')}</dt>
          <dd className="text-end font-medium">
            <span className="block">
              {formatDate(booking.startAt, appLocale, config.shopTimezone)}
            </span>
            <Ltr className="block">
              {formatTime(booking.startAt, appLocale, config.shopTimezone)} –{' '}
              {formatTime(booking.endAt, appLocale, config.shopTimezone)}
            </Ltr>
          </dd>
        </div>
        <div className="flex items-start justify-between gap-4 px-4 py-3">
          <dt className="text-stone-600">{t('status')}</dt>
          <dd className="text-end font-medium">
            {cancelled ? `✕ ${t('statusCancelled')}` : `✓ ${t('statusConfirmed')}`}
          </dd>
        </div>
      </dl>

      {cancelled ? (
        <p className="rounded-card border border-stone-200 bg-stone-100 px-4 py-3 text-stone-700">
          {t('cancelledNotice')}
        </p>
      ) : tooLate ? (
        <div className="rounded-card border border-stone-200 bg-white p-4">
          <p>{t('cancelTooLate')}</p>
          {config.shopPhone ? (
            <a
              href={`tel:${config.shopPhone}`}
              className="mt-2 inline-flex min-h-11 items-center font-semibold text-brand-700 underline underline-offset-4"
            >
              <Ltr>{config.shopPhone}</Ltr>
            </a>
          ) : null}
        </div>
      ) : (
        <form action={cancelBookingAction.bind(null, locale, token)}>
          <button
            type="submit"
            className="inline-flex min-h-11 items-center justify-center rounded-full border border-stone-300 bg-white px-5 font-medium text-stone-800 hover:bg-stone-100"
          >
            {t('cancel')}
          </button>
        </form>
      )}

      {!cancelled ? (
        <a
          href={`/${locale}/booking/${token}/calendar`}
          className="inline-flex min-h-11 items-center justify-center rounded-full bg-brand-700 px-5 font-semibold text-white hover:bg-brand-800"
        >
          {t('addToCalendar')}
        </a>
      ) : null}

      <p className="text-sm">
        <Link href="/" className="text-brand-700 underline underline-offset-4">
          {t('backHome')}
        </Link>
      </p>
    </div>
  );
}
