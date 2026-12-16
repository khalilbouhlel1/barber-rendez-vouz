import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { SlotPicker } from '@/components/slot-picker';
import { ChevronLeftIcon } from '@/components/ui/icons';
import { getAvailableSlots } from '@/domain/bookings';
import { getBlockedOverlap, getHoursForWeekday, listServices } from '@/domain/schedule';
import { getShopBySlug, isShopPaid } from '@/domain/shops';
import { Link } from '@/i18n/navigation';
import { getDb } from '@/lib/db';
import { formatShortDate } from '@/lib/format';
import { addDays, isValidDate, startOfDateUtc, todayInZone, weekdayOfDate } from '@/lib/time';
import { BookingDetailsForm } from './booking-details-form';

const ERROR_CODES = new Set([
  'slot_taken',
  'invalid_slot',
  'phone_limit',
  'invalid_phone',
  'invalid_name',
  'billing_blocked',
  'rate_limited',
  'invalid',
]);

type SearchParams = { service?: string; date?: string; slot?: string; error?: string };

type Props = {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<SearchParams>;
};

export default async function ShopBookingPage({ params, searchParams }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const db = getDb();
  const shop = getShopBySlug(db, slug);
  if (!shop) notFound();

  const t = await getTranslations('book');
  const tc = await getTranslations('common');
  const appLocale = locale.startsWith('ar') ? 'ar-TN' : 'fr';
  const now = new Date();
  const today = todayInZone(now, shop.timezone);
  const requested = await searchParams;

  if (!isShopPaid(shop, now)) {
    return (
      <div className="mx-auto w-full max-w-[480px] py-10">
        <h1 className="text-h2 font-semibold tracking-tight">{shop.name}</h1>
        <p role="status" className="mt-4 rounded-card border border-line bg-surface p-5 text-body">
          {t('shopUnavailable')}
        </p>
      </div>
    );
  }

  const services = listServices(db, shop.id, { activeOnly: true });
  const selectedService =
    services.find((service) => service.id === Number(requested.service)) ?? services[0];
  const date =
    requested.date && isValidDate(requested.date) && requested.date >= today
      ? requested.date
      : today;

  const slots = selectedService
    ? getAvailableSlots(db, {
        shopId: shop.id,
        serviceId: selectedService.id,
        date,
        now,
        timeZone: shop.timezone,
      })
    : [];
  const slot = requested.slot
    ? slots.find((candidate) => candidate.startAt === requested.slot)
    : undefined;
  const errorCode =
    requested.error && ERROR_CODES.has(requested.error)
      ? requested.error
      : requested.slot && !slot
        ? 'invalid_slot'
        : undefined;

  const serviceName = selectedService
    ? appLocale.startsWith('ar')
      ? selectedService.nameAr
      : selectedService.nameFr
    : '';

  const baseQuery = (params: Record<string, string | undefined>) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value) query.set(key, value);
    }
    const suffix = query.toString();
    return `/b/${slug}${suffix ? `?${suffix}` : ''}`;
  };

  let nextDayWithSlots: string | undefined;
  if (selectedService && slots.length === 0 && !slot) {
    for (let offset = 1; offset <= 30; offset += 1) {
      const candidate = addDays(date, offset);
      if (
        getAvailableSlots(db, {
          shopId: shop.id,
          serviceId: selectedService.id,
          date: candidate,
          now,
          timeZone: shop.timezone,
        }).length > 0
      ) {
        nextDayWithSlots = candidate;
        break;
      }
    }
  }

  return (
    <div className="mx-auto w-full max-w-[480px] pb-6">
      <header className="pt-2">
        <p className="text-lg font-semibold tracking-wordmark">{shop.name}</p>
        <h1 className="mt-1 text-h2 font-semibold tracking-tight">{t('title')}</h1>
        <ol className="mt-4 flex gap-1.5" aria-label={t('progress')}>
          {[1, 2].map((number) => (
            <li
              key={number}
              className={`h-0.5 flex-1 rounded-chip ${number <= (slot ? 2 : 1) ? 'bg-ink' : 'bg-line'}`}
            >
              <span className="sr-only">{t('stepLabel', { number, total: 2 })}</span>
            </li>
          ))}
        </ol>
      </header>

      {errorCode ? (
        <p
          role="alert"
          className="mt-4 rounded-control border border-accent-strong bg-accent-soft px-4 py-3 text-caption text-ink"
        >
          {t(`errors.${errorCode}`)}
        </p>
      ) : null}

      <div key={slot ? 'details' : 'picker'} className="step-enter mt-6">
        {slot && selectedService ? (
          <section aria-labelledby="step-details">
            <h2 id="step-details" className="text-title font-semibold">
              {t('yourDetails')}
            </h2>
            <BookingDetailsForm
              locale={locale}
              slug={slug}
              serviceId={selectedService.id}
              startAt={slot.startAt}
              serviceName={serviceName}
              dateLabel={formatShortDate(date, appLocale)}
              timeLabel={slot.label}
              callingCode={shop.countryCallingCode}
            />
            <p className="mt-4">
              <Link
                href={baseQuery({ service: String(selectedService.id), date })}
                className="inline-flex min-h-11 items-center gap-1 text-caption font-medium text-muted hover:text-ink"
              >
                <ChevronLeftIcon className="size-4 rtl:rotate-180" />
                {t('back')}
              </Link>
            </p>
          </section>
        ) : selectedService ? (
          <SlotPicker
            labels={{
              service: t('chooseService'),
              day: t('chooseDate'),
              time: t('chooseSlot'),
              closed: t('closedDay'),
              selected: t('selectedDay'),
            }}
            services={services.map((service) => ({
              id: service.id,
              name: appLocale.startsWith('ar') ? service.nameAr : service.nameFr,
              meta: `${tc('minutes', { minutes: service.minutes })}${service.price != null ? ` · ${service.price} ${tc('currency')}` : ''}`,
              selected: service.id === selectedService.id,
            }))}
            days={Array.from({ length: 7 }, (_, index) => {
              const day = addDays(today, index);
              const closedByHours = !getHoursForWeekday(db, shop.id, weekdayOfDate(day));
              const closedByBlock = Boolean(
                getBlockedOverlap(
                  db,
                  shop.id,
                  new Date(startOfDateUtc(day, shop.timezone)).toISOString(),
                  new Date(startOfDateUtc(addDays(day, 1), shop.timezone)).toISOString(),
                ),
              );
              return {
                date: day,
                label: formatShortDate(day, appLocale),
                closed: closedByHours || closedByBlock,
                selected: day === date,
              };
            })}
            slots={slots.map((candidate) => ({
              startAt: candidate.startAt,
              label: candidate.label,
              selected: false,
            }))}
            emptyState={
              <div className="mt-3 rounded-card border border-line bg-surface p-5">
                <p className="text-body">{t('noSlots')}</p>
                {nextDayWithSlots ? (
                  <Link
                    href={baseQuery({
                      service: String(selectedService.id),
                      date: nextDayWithSlots,
                    })}
                    className="mt-3 inline-flex min-h-11 items-center text-caption font-semibold text-accent-strong underline underline-offset-4"
                  >
                    {t('nextAvailableDay', {
                      date: formatShortDate(nextDayWithSlots, appLocale),
                    })}
                  </Link>
                ) : null}
              </div>
            }
            hrefForService={(serviceId) => baseQuery({ service: String(serviceId), date })}
            hrefForDate={(day) => baseQuery({ service: String(selectedService.id), date: day })}
            hrefForSlot={(startAt) =>
              baseQuery({
                service: String(selectedService.id),
                date,
                slot: startAt,
              })
            }
          />
        ) : (
          <p className="rounded-card border border-line bg-surface p-5 text-body">
            {t('noServices')}
          </p>
        )}
      </div>
    </div>
  );
}
