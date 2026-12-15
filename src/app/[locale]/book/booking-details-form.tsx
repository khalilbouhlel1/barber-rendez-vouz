'use client';

import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { Link } from '@/i18n/navigation';
import { type BookingFormState, createBookingAction } from './actions';

type Props = {
  locale: string;
  serviceId: number;
  startAt: string;
  serviceName: string;
  dateLabel: string;
  timeLabel: string;
};

const initialState: BookingFormState = {};

export function BookingDetailsForm({
  locale,
  serviceId,
  startAt,
  serviceName,
  dateLabel,
  timeLabel,
}: Props) {
  const t = useTranslations('book');
  const [state, formAction, pending] = useActionState(
    createBookingAction.bind(null, locale),
    initialState,
  );
  const error = state.error ? t(`errors.${state.error}`) : null;

  return (
    <form action={formAction} className="mt-6 flex flex-col gap-5">
      <input type="hidden" name="serviceId" value={serviceId} />
      <input type="hidden" name="startAt" value={startAt} />

      <div className="rounded-card border border-stone-200 bg-white p-4">
        <p className="font-medium">{serviceName}</p>
        <p className="mt-1 text-sm text-stone-600">
          {dateLabel} · <bdi dir="ltr">{timeLabel}</bdi>
        </p>
      </div>

      {error && !state.field ? (
        <p
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          {error}
        </p>
      ) : null}

      <div className="flex flex-col gap-2">
        <label htmlFor="clientName" className="font-medium">
          {t('name')}
        </label>
        <input
          id="clientName"
          name="clientName"
          required
          minLength={2}
          maxLength={80}
          autoComplete="name"
          aria-invalid={state.field === 'clientName' || undefined}
          aria-describedby={state.field === 'clientName' ? 'clientName-error' : undefined}
          className="min-h-11 rounded-lg border border-stone-300 bg-white px-3 py-2"
        />
        {state.field === 'clientName' && error ? (
          <p id="clientName-error" className="text-sm text-red-800">
            {error}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="clientPhone" className="font-medium">
          {t('phone')}
        </label>
        <input
          id="clientPhone"
          name="clientPhone"
          type="tel"
          inputMode="tel"
          required
          autoComplete="tel"
          aria-invalid={state.field === 'clientPhone' || undefined}
          aria-describedby={
            state.field === 'clientPhone'
              ? 'clientPhone-hint clientPhone-error'
              : 'clientPhone-hint'
          }
          className="min-h-11 rounded-lg border border-stone-300 bg-white px-3 py-2"
          dir="ltr"
        />
        <p id="clientPhone-hint" className="text-sm text-stone-600">
          {t('phoneHint')}
        </p>
        {state.field === 'clientPhone' && error ? (
          <p id="clientPhone-error" className="text-sm text-red-800">
            {error}
          </p>
        ) : null}
      </div>

      <div className="hidden" aria-hidden="true">
        <label htmlFor="website">Website</label>
        <input id="website" name="website" tabIndex={-1} autoComplete="off" />
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="consent" className="flex min-h-11 items-start gap-3">
          <input id="consent" name="consent" type="checkbox" className="mt-1 size-5" />
          <span className="text-sm leading-relaxed">{t('consent')}</span>
        </label>
        <Link href="/privacy" className="text-sm text-brand-700 underline underline-offset-4">
          {t('privacyLink')}
        </Link>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="inline-flex min-h-12 items-center justify-center rounded-full bg-brand-700 px-6 font-semibold text-white hover:bg-brand-800 disabled:cursor-wait disabled:opacity-70"
      >
        {pending ? t('submitting') : t('submit')}
      </button>
    </form>
  );
}
