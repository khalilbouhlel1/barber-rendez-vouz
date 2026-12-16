'use client';

import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { buttonStyles } from '@/components/ui/button';
import { inputStyles } from '@/components/ui/field';
import { Link } from '@/i18n/navigation';
import { type BookingFormState, createBookingAction } from './actions';

type Props = {
  locale: string;
  slug: string;
  serviceId: number;
  startAt: string;
  serviceName: string;
  dateLabel: string;
  timeLabel: string;
  callingCode: string;
};

const initialState: BookingFormState = {};

export function BookingDetailsForm({
  locale,
  slug,
  serviceId,
  startAt,
  serviceName,
  dateLabel,
  timeLabel,
  callingCode,
}: Props) {
  const t = useTranslations('book');
  const [state, formAction, pending] = useActionState(
    createBookingAction.bind(null, locale, slug),
    initialState,
  );
  const error = state.error ? t(`errors.${state.error}`) : null;

  return (
    <form action={formAction} className="mt-4 flex flex-col gap-5 pb-40">
      <input type="hidden" name="serviceId" value={serviceId} />
      <input type="hidden" name="startAt" value={startAt} />

      {error && !state.field ? (
        <p
          role="alert"
          className="rounded-control border border-danger bg-surface px-4 py-3 text-caption text-danger"
        >
          {error}
        </p>
      ) : null}

      <div className="flex flex-col gap-2">
        <label htmlFor="clientName" className="text-caption font-medium">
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
          className={inputStyles}
        />
        {state.field === 'clientName' && error ? (
          <p id="clientName-error" role="alert" className="text-caption text-danger">
            {error}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="clientPhone" className="text-caption font-medium">
          {t('phone')}
        </label>
        <div className="flex items-stretch overflow-hidden rounded-control border border-line bg-surface focus-within:outline-2 focus-within:outline-focus-ring">
          <span
            aria-hidden="true"
            dir="ltr"
            className="tabular flex items-center border-e border-line bg-surface-2 px-3 text-caption text-muted"
          >
            {callingCode}
          </span>
          <input
            id="clientPhone"
            name="clientPhone"
            type="tel"
            inputMode="tel"
            pattern="\+?[0-9 ]+"
            required
            autoComplete="tel"
            dir="ltr"
            aria-invalid={state.field === 'clientPhone' || undefined}
            aria-describedby={
              state.field === 'clientPhone'
                ? 'clientPhone-hint clientPhone-error'
                : 'clientPhone-hint'
            }
            className="min-h-12 w-full bg-transparent px-3 text-body text-ink placeholder:text-muted focus:outline-none"
          />
        </div>
        <p id="clientPhone-hint" className="text-caption text-muted">
          {t('phoneHint')}
        </p>
        {state.field === 'clientPhone' && error ? (
          <p id="clientPhone-error" role="alert" className="text-caption text-danger">
            {error}
          </p>
        ) : null}
      </div>

      <div className="hidden" aria-hidden="true">
        <label htmlFor="website">Website</label>
        <input id="website" name="website" tabIndex={-1} autoComplete="off" />
      </div>

      <Link
        href="/privacy"
        className="text-caption text-accent-strong underline underline-offset-4"
      >
        {t('privacyLink')}
      </Link>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/95 backdrop-blur">
        <div className="pb-safe mx-auto flex w-full max-w-[480px] flex-col gap-2 px-5 py-3">
          <p className="truncate text-caption text-muted">
            {serviceName} · {dateLabel} · <bdi dir="ltr">{timeLabel}</bdi>
          </p>
          <button type="submit" disabled={pending} className={buttonStyles('primary')}>
            {pending ? t('submitting') : t('submit')}
          </button>
        </div>
      </div>
    </form>
  );
}
