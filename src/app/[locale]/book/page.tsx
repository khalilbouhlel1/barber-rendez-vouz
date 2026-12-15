import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Ltr } from '@/components/ltr';
import { getAvailableSlots } from '@/domain/bookings';
import { getHoursForWeekday, getService, listServices } from '@/domain/schedule';
import { Link } from '@/i18n/navigation';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db';
import { formatShortDate } from '@/lib/format';
import { addDays, isValidDate, todayInZone, weekdayOfDate } from '@/lib/time';
import { BookingDetailsForm } from './booking-details-form';

const ERROR_CODES = new Set([
  'slot_taken',
  'invalid_slot',
  'phone_limit',
  'invalid_phone',
  'invalid_name',
  'rate_limited',
  'invalid',
]);

type SearchParams = { service?: string; date?: string; slot?: string; error?: string };

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
};

export default async function BookPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('book');
  const tc = await getTranslations('common');
  const appLocale = locale === 'ar' ? 'ar' : 'fr';
  const config = getConfig();
  const db = getDb();
  const now = new Date();
  const today = todayInZone(now, config.shopTimezone);

  const requested = await searchParams;
  const service = requested.service ? getService(db, Number(requested.service)) : undefined;
  const activeService = service?.active ? service : undefined;
  const date = requested.date && isValidDate(requested.date) ? requested.date : undefined;
  const errorCode =
    requested.error && ERROR_CODES.has(requested.error) ? requested.error : undefined;

  const slots =
    activeService && date
      ? getAvailableSlots(db, {
          serviceId: activeService.id,
          date,
          now,
          timeZone: config.shopTimezone,
        })
      : [];
  const slot = requested.slot
    ? slots.find((candidate) => candidate.startAt === requested.slot)
    : undefined;
  const visibleError = errorCode ?? (requested.slot && !slot ? 'invalid_slot' : undefined);

  const serviceName = activeService
    ? appLocale === 'ar'
      ? activeService.nameAr
      : activeService.nameFr
    : '';

  return (
    <div className="py-6">
      <h1 className="text-3xl font-semibold tracking-tight">{t('title')}</h1>

      {visibleError ? (
        <p
          role="alert"
          className="mt-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
        >
          {t(`errors.${visibleError}`)}
        </p>
      ) : null}

      {!activeService ? (
        <section className="mt-6" aria-labelledby="step-service">
          <h2 id="step-service" className="text-xl font-semibold">
            {t('chooseService')}
          </h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {listServices(db, { activeOnly: true }).map((item) => (
              <li key={item.id}>
                <Link
                  href={`/book?service=${item.id}`}
                  className="flex min-h-14 items-center justify-between gap-4 rounded-card border border-stone-200 bg-white px-4 py-3 hover:border-brand-300 hover:bg-brand-50"
                >
                  <span className="font-medium">
                    {appLocale === 'ar' ? item.nameAr : item.nameFr}
                  </span>
                  <Ltr className="text-sm text-stone-600">
                    {tc('minutes', { minutes: item.minutes })}
                  </Ltr>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : !date ? (
        <section className="mt-6" aria-labelledby="step-date">
          <h2 id="step-date" className="text-xl font-semibold">
            {t('chooseDate')}
          </h2>
          <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {Array.from({ length: 7 }, (_, index) => addDays(today, index)).map((day) => {
              const closed = !getHoursForWeekday(db, weekdayOfDate(day));
              return (
                <li key={day}>
                  {closed ? (
                    <span className="flex min-h-14 items-center justify-center rounded-lg border border-stone-200 bg-stone-100 px-2 text-center text-sm font-medium text-stone-500">
                      {formatShortDate(day, appLocale)}
                    </span>
                  ) : (
                    <Link
                      href={`/book?service=${activeService.id}&date=${day}`}
                      className="flex min-h-14 items-center justify-center rounded-lg border border-stone-300 bg-white px-2 text-center text-sm font-medium hover:border-brand-300 hover:bg-brand-50"
                    >
                      {formatShortDate(day, appLocale)}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
          <form
            method="get"
            action={`/${locale}/book`}
            className="mt-6 flex flex-wrap items-end gap-3"
          >
            <input type="hidden" name="service" value={activeService.id} />
            <div className="flex flex-col gap-2">
              <label htmlFor="date" className="font-medium">
                {t('pickDate')}
              </label>
              <input
                id="date"
                name="date"
                type="date"
                min={today}
                max={addDays(today, 29)}
                defaultValue={today}
                className="min-h-11 rounded-lg border border-stone-300 bg-white px-3 py-2"
              />
            </div>
            <button
              type="submit"
              className="inline-flex min-h-11 items-center justify-center rounded-full border border-stone-300 bg-white px-5 font-medium hover:bg-stone-100"
            >
              {t('viewDay')}
            </button>
          </form>
          <p className="mt-6 text-sm">
            <Link href="/book" className="text-brand-700 underline underline-offset-4">
              {t('back')}
            </Link>
          </p>
        </section>
      ) : !slot ? (
        <section className="mt-6" aria-labelledby="step-slot">
          <h2 id="step-slot" className="text-xl font-semibold">
            {t('chooseSlot')}
          </h2>
          <p className="mt-1 text-stone-600">
            {serviceName} · {formatShortDate(date, appLocale)}
          </p>
          {slots.length === 0 ? (
            <div className="mt-4 rounded-card border border-stone-200 bg-white p-4">
              <p>{t('noSlots')}</p>
              <Link
                href={`/book?service=${activeService.id}`}
                className="mt-3 inline-flex min-h-11 items-center text-brand-700 underline underline-offset-4"
              >
                {t('otherDay')}
              </Link>
            </div>
          ) : (
            <ul className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5">
              {slots.map((candidate) => (
                <li key={candidate.startAt}>
                  <Link
                    href={`/book?service=${activeService.id}&date=${date}&slot=${encodeURIComponent(candidate.startAt)}`}
                    className="flex min-h-11 items-center justify-center rounded-lg border border-stone-300 bg-white text-sm font-medium hover:border-brand-300 hover:bg-brand-50"
                  >
                    <Ltr>{candidate.label}</Ltr>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-6 text-sm">
            <Link
              href={`/book?service=${activeService.id}`}
              className="text-brand-700 underline underline-offset-4"
            >
              {t('back')}
            </Link>
          </p>
        </section>
      ) : (
        <section className="mt-6" aria-labelledby="step-details">
          <h2 id="step-details" className="text-xl font-semibold">
            {t('yourDetails')}
          </h2>
          <BookingDetailsForm
            locale={locale}
            serviceId={activeService.id}
            startAt={slot.startAt}
            serviceName={serviceName}
            dateLabel={formatShortDate(date, appLocale)}
            timeLabel={slot.label}
          />
          <p className="mt-6 text-sm">
            <Link
              href={`/book?service=${activeService.id}&date=${date}`}
              className="text-brand-700 underline underline-offset-4"
            >
              {t('back')}
            </Link>
          </p>
        </section>
      )}
    </div>
  );
}
