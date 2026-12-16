import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Ltr } from '@/components/ltr';
import { buttonStyles } from '@/components/ui/button';
import { CheckIcon, PhoneIcon, XIcon } from '@/components/ui/icons';
import { getBookingByToken } from '@/domain/bookings';
import { getService, getSettings } from '@/domain/schedule';
import { getShopBySlug } from '@/domain/shops';
import { Link } from '@/i18n/navigation';
import { getDb } from '@/lib/db';
import { formatDate, formatTime } from '@/lib/format';
import { cancelBookingAction } from './actions';

type Props = {
  params: Promise<{ locale: string; slug: string; token: string }>;
  searchParams: Promise<{ error?: string; cancel?: string }>;
};

export default async function ShopBookingPage({ params, searchParams }: Props) {
  const { locale, slug, token } = await params;
  setRequestLocale(locale);
  const db = getDb();
  const shop = getShopBySlug(db, slug);
  if (!shop) notFound();
  const booking = getBookingByToken(db, shop.id, token);
  if (!booking) notFound();

  const t = await getTranslations('booking');
  const service = getService(db, shop.id, booking.serviceId);
  const settings = getSettings(db, shop.id);
  const appLocale = locale.startsWith('ar') ? 'ar-TN' : 'fr';
  const now = new Date();
  const tooLate =
    new Date(booking.startAt).getTime() - now.getTime() < settings.cancelCutoffMinutes * 60_000;
  const cancelled = booking.status === 'cancelled';
  const query = await searchParams;
  const confirmingCancel = query.cancel === '1' && !cancelled && !tooLate;

  return (
    <div className="mx-auto flex w-full max-w-[480px] flex-col gap-6 py-8">
      <div className="flex flex-col items-start gap-3">
        <span
          className={`flex size-14 items-center justify-center rounded-full ${
            cancelled ? 'bg-surface-2 text-muted' : 'bg-accent text-on-accent'
          }`}
        >
          {cancelled ? <XIcon className="size-7" /> : <CheckIcon className="size-7" />}
        </span>
        <p className="text-caption font-medium uppercase tracking-widest text-accent-strong">
          {shop.name}
        </p>
        <h1 className="text-h2 font-semibold tracking-tight">
          {cancelled ? t('cancelledTitle') : t('confirmedTitle')}
        </h1>
      </div>

      {query.error === 'too_late' ? (
        <p
          role="alert"
          className="rounded-control border border-accent-strong bg-accent-soft px-4 py-3 text-caption text-ink"
        >
          {t('errorTooLate')}
        </p>
      ) : null}

      <dl className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
        <div className="flex items-start justify-between gap-4 px-4 py-3">
          <dt className="text-muted">{t('service')}</dt>
          <dd className="text-end font-medium">
            {service ? (appLocale.startsWith('ar') ? service.nameAr : service.nameFr) : '—'}
          </dd>
        </div>
        <div className="flex items-start justify-between gap-4 px-4 py-3">
          <dt className="text-muted">{t('when')}</dt>
          <dd className="text-end font-medium">
            <span className="block">{formatDate(booking.startAt, appLocale, shop.timezone)}</span>
            <Ltr className="tabular block">
              {formatTime(booking.startAt, appLocale, shop.timezone)} –{' '}
              {formatTime(booking.endAt, appLocale, shop.timezone)}
            </Ltr>
          </dd>
        </div>
        <div className="flex items-start justify-between gap-4 px-4 py-3">
          <dt className="text-muted">{t('status')}</dt>
          <dd className="flex items-center gap-1.5 text-end font-medium">
            {cancelled ? (
              <>
                <XIcon className="size-4 text-danger" /> {t('statusCancelled')}
              </>
            ) : (
              <>
                <CheckIcon className="size-4 text-success" /> {t('statusConfirmed')}
              </>
            )}
          </dd>
        </div>
      </dl>

      {cancelled ? (
        <p className="rounded-card border border-line bg-surface-2 px-4 py-3 text-ink">
          {t('cancelledNotice')}
        </p>
      ) : tooLate ? (
        <div className="rounded-card border border-line bg-surface p-4">
          <p>{t('cancelTooLate')}</p>
          {shop.phone ? (
            <a
              href={`tel:${shop.phone}`}
              className="mt-2 inline-flex min-h-11 items-center gap-2 font-semibold text-accent-strong underline underline-offset-4"
            >
              <PhoneIcon className="size-4" />
              <Ltr>{shop.phone}</Ltr>
            </a>
          ) : null}
        </div>
      ) : confirmingCancel ? (
        <form
          action={cancelBookingAction.bind(null, locale, slug, token)}
          className="flex flex-col gap-2"
        >
          <p className="text-body">{t('cancelConfirm')}</p>
          <button type="submit" className={buttonStyles('danger')}>
            {t('cancel')}
          </button>
          <Link
            href={`/b/${slug}/booking/${token}`}
            className="inline-flex min-h-11 items-center justify-center text-caption font-medium text-muted hover:text-ink"
          >
            {t('keepBooking')}
          </Link>
        </form>
      ) : (
        <p>
          <Link
            href={`/b/${slug}/booking/${token}?cancel=1`}
            className="inline-flex min-h-11 items-center text-accent-strong underline underline-offset-4"
          >
            {t('cancel')}
          </Link>
        </p>
      )}

      <p className="text-caption text-muted">
        <Link href={`/b/${slug}`} className="underline underline-offset-4 hover:text-ink">
          {t('backHome')}
        </Link>
      </p>
    </div>
  );
}
