import { getTranslations, setRequestLocale } from 'next-intl/server';
import { SlotPicker } from '@/components/slot-picker';
import { buttonStyles } from '@/components/ui/button';
import { inputStyles } from '@/components/ui/field';
import { getAvailableSlots } from '@/domain/bookings';
import { getBlockedOverlap, getHoursForWeekday, listServices } from '@/domain/schedule';
import { requireBarber } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { formatShortDate } from '@/lib/format';
import { addDays, isValidDate, startOfDateUtc, todayInZone, weekdayOfDate } from '@/lib/time';
import { createManualBookingAction } from '../actions';

type SearchParams = { service?: string; date?: string; slot?: string; error?: string };

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
};

export default async function AdminAddPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { shop } = await requireBarber();
  const t = await getTranslations('admin');
  const tb = await getTranslations('book');
  const tc = await getTranslations('common');
  const db = getDb();
  const now = new Date();
  const today = todayInZone(now, shop.timezone);
  const requested = await searchParams;
  const appLocale = locale.startsWith('ar') ? 'ar-TN' : 'fr';

  const services = listServices(db, shop.id, { activeOnly: true });
  const selectedService =
    services.find((service) => service.id === Number(requested.service)) ?? services[0];
  const date = requested.date && isValidDate(requested.date) ? requested.date : today;

  const slots = selectedService
    ? getAvailableSlots(db, {
        shopId: shop.id,
        serviceId: selectedService.id,
        date,
        now,
        timeZone: shop.timezone,
        barberOverride: true,
      })
    : [];
  const slot = requested.slot
    ? slots.find((candidate) => candidate.startAt === requested.slot)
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
    return `/admin/add${suffix ? `?${suffix}` : ''}`;
  };

  const errorText = (code?: string): string => {
    if (code === 'slot_taken') return t('slotTaken');
    if (code === 'phone_limit') return t('phoneLimit');
    return t('invalidRequest');
  };

  return (
    <div className="mx-auto flex w-full max-w-[480px] flex-col gap-6">
      <div>
        <h1 className="text-h2 font-semibold tracking-tight">{t('tabAdd')}</h1>
        <p className="mt-1 text-caption text-muted">{t('addHint')}</p>
      </div>

      {requested.error ? (
        <p
          role="alert"
          className="rounded-control border border-danger bg-surface px-4 py-3 text-caption text-danger"
        >
          {errorText(requested.error)}
        </p>
      ) : null}

      {selectedService ? (
        <SlotPicker
          labels={{
            service: tb('chooseService'),
            day: tb('chooseDate'),
            time: tb('chooseSlot'),
            closed: tb('closedDay'),
            selected: tb('selectedDay'),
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
            selected: candidate.startAt === slot?.startAt,
          }))}
          emptyState={
            <p className="mt-3 rounded-card border border-line bg-surface p-5 text-body">
              {tb('noSlots')}
            </p>
          }
          hrefForService={(serviceId) => baseQuery({ service: String(serviceId), date })}
          hrefForDate={(day) => baseQuery({ service: String(selectedService.id), date: day })}
          hrefForSlot={(startAt) =>
            baseQuery({ service: String(selectedService.id), date, slot: startAt })
          }
        />
      ) : (
        <p className="rounded-card border border-line bg-surface p-5">{tb('noServices')}</p>
      )}

      {slot && selectedService ? (
        <section
          aria-labelledby="walkin-title"
          className="rounded-card border border-line bg-surface p-4"
        >
          <h2 id="walkin-title" className="text-title font-semibold">
            {serviceName} · {formatShortDate(date, appLocale)} · <bdi dir="ltr">{slot.label}</bdi>
          </h2>
          <form
            action={createManualBookingAction.bind(null, locale)}
            className="mt-4 flex flex-col gap-4"
          >
            <input type="hidden" name="serviceId" value={selectedService.id} />
            <input type="hidden" name="startAt" value={slot.startAt} />
            <input type="hidden" name="date" value={date} />
            <div className="flex flex-col gap-2">
              <label htmlFor="walkin-name" className="text-caption font-medium">
                {t('clientName')}
              </label>
              <input
                id="walkin-name"
                name="clientName"
                required
                minLength={2}
                maxLength={80}
                className={inputStyles}
              />
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor="walkin-phone" className="text-caption font-medium">
                {t('clientPhone')}
              </label>
              <input
                id="walkin-phone"
                name="clientPhone"
                type="tel"
                inputMode="tel"
                pattern="[0-9+ ]+"
                required
                dir="ltr"
                className={inputStyles}
              />
            </div>
            <button type="submit" className={buttonStyles('primary')}>
              {t('create')}
            </button>
          </form>
        </section>
      ) : null}
    </div>
  );
}
