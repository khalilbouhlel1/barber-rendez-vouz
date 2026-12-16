import { CheckIcon, ChevronRightIcon } from '@/components/ui/icons';
import { Link } from '@/i18n/navigation';
import { Ltr } from './ltr';

export type PickerService = {
  id: number;
  name: string;
  meta: string;
  selected: boolean;
};

export type PickerDay = {
  date: string;
  label: string;
  closed: boolean;
  selected: boolean;
};

export type PickerSlot = {
  startAt: string;
  label: string;
  selected: boolean;
};

type Props = {
  labels: {
    service: string;
    day: string;
    time: string;
    closed: string;
    selected: string;
  };
  services: PickerService[];
  days: PickerDay[];
  slots: PickerSlot[];
  emptyState?: React.ReactNode;
  hrefForService: (serviceId: number) => string;
  hrefForDate: (date: string) => string;
  hrefForSlot: (startAt: string) => string;
};

/**
 * Shared service + day + time picker used by the client booking flow and the
 * barber's Add-appointment tab. Taken slots are absent from `slots`.
 */
export function SlotPicker({
  labels,
  services,
  days,
  slots,
  emptyState,
  hrefForService,
  hrefForDate,
  hrefForSlot,
}: Props) {
  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="picker-service">
        <h2 id="picker-service" className="text-title font-semibold">
          {labels.service}
        </h2>
        <ul className="mt-3 flex flex-col gap-2">
          {services.map((service) => (
            <li key={service.id}>
              <Link
                href={hrefForService(service.id)}
                data-testid="service-card"
                aria-current={service.selected ? 'true' : undefined}
                className={`press flex min-h-14 items-center justify-between gap-3 rounded-card border px-4 py-3 ${
                  service.selected
                    ? 'border-2 border-accent-strong bg-accent-soft'
                    : 'border-line bg-surface hover:border-accent-strong'
                }`}
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-semibold">{service.name}</span>
                  <span className={`text-caption ${service.selected ? 'text-ink' : 'text-muted'}`}>
                    <Ltr>{service.meta}</Ltr>
                  </span>
                </span>
                {service.selected ? (
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent">
                    <CheckIcon className="size-4" />
                  </span>
                ) : (
                  <ChevronRightIcon className="size-5 shrink-0 text-muted rtl:rotate-180" />
                )}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="picker-day">
        <h2 id="picker-day" className="text-title font-semibold">
          {labels.day}
        </h2>
        <ul className="no-scrollbar -mx-5 mt-3 flex gap-2 overflow-x-auto px-5 pb-1">
          {days.map((day) => (
            <li key={day.date} className="shrink-0">
              {day.closed ? (
                <span
                  aria-disabled="true"
                  title={labels.closed}
                  className="flex min-h-11 min-w-20 flex-col items-center justify-center rounded-chip border border-line bg-surface-2 px-3 text-caption text-muted"
                >
                  {day.label}
                  <span className="text-[11px]">{labels.closed}</span>
                </span>
              ) : (
                <Link
                  href={hrefForDate(day.date)}
                  data-testid="day-chip"
                  aria-current={day.selected ? 'date' : undefined}
                  className={`press flex min-h-11 min-w-20 flex-col items-center justify-center rounded-chip border px-3 text-caption font-medium ${
                    day.selected
                      ? 'border-2 border-accent-strong bg-accent-soft text-ink'
                      : 'border-line bg-surface text-muted hover:text-ink'
                  }`}
                >
                  {day.label}
                  {day.selected ? (
                    <span className="text-[11px] font-semibold">{labels.selected}</span>
                  ) : null}
                </Link>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="picker-time">
        <h2 id="picker-time" className="text-title font-semibold">
          {labels.time}
        </h2>
        {slots.length === 0 ? (
          (emptyState ?? null)
        ) : (
          <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
            {slots.map((slot) => (
              <li key={slot.startAt}>
                <Link
                  href={hrefForSlot(slot.startAt)}
                  data-testid="slot-chip"
                  aria-current={slot.selected ? 'true' : undefined}
                  className={`press tabular flex min-h-12 items-center justify-center rounded-control border text-body font-medium ${
                    slot.selected
                      ? 'border-accent bg-accent text-on-accent'
                      : 'border-line bg-surface hover:border-accent-strong'
                  }`}
                >
                  <Ltr>{slot.label}</Ltr>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
