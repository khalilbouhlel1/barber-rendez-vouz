import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Ltr } from '@/components/ltr';
import { listHours, listServices } from '@/domain/schedule';
import { Link } from '@/i18n/navigation';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db';
import { formatHoursRange, weekdayName } from '@/lib/format';

const WEEKDAYS_MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0];

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('home');
  const config = getConfig();
  const db = getDb();
  const services = listServices(db, { activeOnly: true });
  const hours = listHours(db);
  const localeValue = locale === 'ar' ? 'ar' : 'fr';

  return (
    <div className="flex flex-col gap-10 py-8">
      <section>
        <p className="text-sm font-medium uppercase tracking-widest text-brand-700">
          {config.shopName}
        </p>
        <h1 className="mt-3 text-4xl font-semibold leading-tight tracking-tight text-stone-900">
          {t('tagline')}
        </h1>
        <p className="mt-4 max-w-prose text-lg leading-relaxed text-stone-600">{t('intro')}</p>
        <Link
          href="/book"
          className="mt-8 inline-flex min-h-12 items-center justify-center rounded-full bg-brand-700 px-6 text-base font-semibold text-white hover:bg-brand-800"
        >
          {t('bookCta')}
        </Link>
      </section>

      <section aria-labelledby="services-title">
        <h2 id="services-title" className="text-2xl font-semibold tracking-tight">
          {t('servicesTitle')}
        </h2>
        {services.length === 0 ? (
          <p className="mt-3 text-stone-600">{t('noServices')}</p>
        ) : (
          <ul className="mt-4 flex flex-col gap-3">
            {services.map((service) => (
              <li
                key={service.id}
                className="flex items-center justify-between gap-4 rounded-card border border-stone-200 bg-white px-4 py-3"
              >
                <span className="font-medium">
                  {localeValue === 'ar' ? service.nameAr : service.nameFr}
                </span>
                <Ltr className="text-sm text-stone-600">{service.minutes} min</Ltr>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="hours-title">
        <h2 id="hours-title" className="text-2xl font-semibold tracking-tight">
          {t('hoursTitle')}
        </h2>
        <dl className="mt-4 overflow-hidden rounded-card border border-stone-200 bg-white">
          {WEEKDAYS_MONDAY_FIRST.map((weekday) => {
            const day = hours.find((row) => row.weekday === weekday);
            return (
              <div
                key={weekday}
                className="flex items-center justify-between gap-4 border-b border-stone-100 px-4 py-3 last:border-b-0"
              >
                <dt className="capitalize">{weekdayName(weekday, localeValue)}</dt>
                <dd className="text-sm text-stone-600">
                  {day ? (
                    <Ltr>{formatHoursRange(day.open, day.close)}</Ltr>
                  ) : (
                    <span className="text-stone-500">{t('closed')}</span>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      </section>
    </div>
  );
}
