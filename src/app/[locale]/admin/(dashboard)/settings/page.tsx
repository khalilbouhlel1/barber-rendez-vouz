import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Ltr } from '@/components/ltr';
import { type BusinessSettings, getSettings, SETTING_RANGES } from '@/domain/schedule';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db';
import { saveSettingsAction } from '../actions';

const FIELDS: Array<{ key: keyof BusinessSettings; label: string }> = [
  { key: 'bufferMinutes', label: 'buffer' },
  { key: 'minNoticeMinutes', label: 'minNotice' },
  { key: 'horizonDays', label: 'horizon' },
  { key: 'cancelCutoffMinutes', label: 'cancelCutoff' },
  { key: 'maxActiveBookingsPerPhone', label: 'maxPerPhone' },
  { key: 'slotGridMinutes', label: 'slotGrid' },
];

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ message?: string; error?: string }>;
};

export default async function AdminSettingsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('admin');
  const config = getConfig();
  const settings = getSettings(getDb());
  const query = await searchParams;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-semibold tracking-tight">{t('settings')}</h1>

      {query.message === 'saved' ? (
        <p className="rounded-lg border border-green-300 bg-green-50 px-4 py-3 text-sm text-green-900">
          {t('settingsSaved')}
        </p>
      ) : null}
      {query.error ? (
        <p
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          {t('invalidRequest')}
        </p>
      ) : null}

      <section aria-labelledby="rules-title">
        <h2 id="rules-title" className="text-lg font-semibold">
          {t('settings')}
        </h2>
        <form
          action={saveSettingsAction.bind(null, locale)}
          className="mt-3 grid gap-4 rounded-card border border-stone-200 bg-white p-4 sm:grid-cols-2"
        >
          {FIELDS.map((field) => (
            <div key={field.key} className="flex flex-col gap-1">
              <label htmlFor={`setting-${field.key}`} className="text-sm font-medium">
                {t(field.label)}
              </label>
              <input
                id={`setting-${field.key}`}
                name={field.key}
                type="number"
                min={SETTING_RANGES[field.key].min}
                max={SETTING_RANGES[field.key].max}
                required
                defaultValue={settings[field.key]}
                className="min-h-11 rounded-lg border border-stone-300 px-3 py-2"
              />
            </div>
          ))}
          <button
            type="submit"
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-brand-700 px-5 font-semibold text-white hover:bg-brand-800 sm:col-span-2"
          >
            {t('save')}
          </button>
        </form>
      </section>

      <section
        aria-labelledby="shop-info-title"
        className="rounded-card border border-stone-200 bg-white p-4"
      >
        <h2 id="shop-info-title" className="text-lg font-semibold">
          {t('shopInfo')}
        </h2>
        <p className="mt-1 text-sm text-stone-600">{t('shopInfoHint')}</p>
        <dl className="mt-4 divide-y divide-stone-100 text-sm">
          <div className="flex items-center justify-between gap-3 py-2">
            <dt className="text-stone-600">{t('shopName')}</dt>
            <dd className="font-medium">{config.shopName}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-2">
            <dt className="text-stone-600">{t('shopPhone')}</dt>
            <dd className="font-medium">
              {config.shopPhone ? <Ltr>{config.shopPhone}</Ltr> : '—'}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-2">
            <dt className="text-stone-600">{t('timezone')}</dt>
            <dd className="font-medium">
              <Ltr>{config.shopTimezone}</Ltr>
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-2">
            <dt className="text-stone-600">{t('whatsappMode')}</dt>
            <dd className="font-medium">
              {config.whatsapp.mode === 'cloud' ? t('whatsappCloud') : t('whatsappManual')}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-2">
            <dt className="text-stone-600">{t('calendarMode')}</dt>
            <dd className="font-medium">{config.google ? t('configured') : t('notConfigured')}</dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
