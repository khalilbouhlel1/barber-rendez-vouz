import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Ltr } from '@/components/ltr';
import { buttonStyles } from '@/components/ui/button';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { type BusinessSettings, getSettings, SETTING_RANGES } from '@/domain/schedule';
import { Link } from '@/i18n/navigation';
import { requireBarber } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { logoutAction, saveSettingsAction } from '../actions';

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
  const { shop } = await requireBarber();
  const settings = getSettings(getDb(), shop.id);
  const query = await searchParams;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-semibold tracking-tight">{t('settings')}</h1>

      {query.message === 'saved' ? (
        <p className="rounded-lg border border-success bg-surface px-4 py-3 text-sm text-success">
          {t('settingsSaved')}
        </p>
      ) : null}
      {query.error ? (
        <p
          role="alert"
          className="rounded-lg border border-danger bg-surface px-4 py-3 text-sm text-danger"
        >
          {t('invalidRequest')}
        </p>
      ) : null}

      <section
        aria-labelledby="appearance-title"
        className="rounded-card border border-line bg-surface p-4"
      >
        <h2 id="appearance-title" className="text-lg font-semibold">
          {t('theme')}
        </h2>
        <div className="mt-3">
          <ThemeToggle
            groupLabel={t('themeGroup')}
            labels={{ system: t('themeSystem'), light: t('themeLight'), dark: t('themeDark') }}
          />
        </div>
      </section>

      <section
        aria-labelledby="manage-title"
        className="rounded-card border border-line bg-surface p-4"
      >
        <h2 id="manage-title" className="text-lg font-semibold">
          {t('manageSettings')}
        </h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <Link href="/admin/hours" className={buttonStyles('secondary')}>
            {t('manageHours')}
          </Link>
          <Link href="/admin/services" className={buttonStyles('secondary')}>
            {t('manageServices')}
          </Link>
        </div>
      </section>

      <section aria-labelledby="rules-title">
        <h2 id="rules-title" className="text-lg font-semibold">
          {t('settings')}
        </h2>
        <form
          action={saveSettingsAction.bind(null, locale)}
          className="mt-3 grid gap-4 rounded-card border border-line bg-surface p-4 sm:grid-cols-2"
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
                className="min-h-11 rounded-lg border border-line px-3 py-2"
              />
            </div>
          ))}
          <button
            type="submit"
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-ink px-5 font-semibold text-bg hover:opacity-90 sm:col-span-2"
          >
            {t('save')}
          </button>
        </form>
      </section>

      <section
        aria-labelledby="shop-info-title"
        className="rounded-card border border-line bg-surface p-4"
      >
        <h2 id="shop-info-title" className="text-lg font-semibold">
          {t('shopInfo')}
        </h2>
        <p className="mt-1 text-sm text-muted">{t('shopInfoHint')}</p>
        <dl className="mt-4 divide-y divide-line text-sm">
          <div className="flex items-center justify-between gap-3 py-2">
            <dt className="text-muted">{t('shopName')}</dt>
            <dd className="font-medium">{shop.name}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-2">
            <dt className="text-muted">{t('shopPhone')}</dt>
            <dd className="font-medium">{shop.phone ? <Ltr>{shop.phone}</Ltr> : '—'}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-2">
            <dt className="text-muted">{t('timezone')}</dt>
            <dd className="font-medium">
              <Ltr>{shop.timezone}</Ltr>
            </dd>
          </div>
        </dl>
      </section>

      <form action={logoutAction.bind(null, locale)}>
        <button type="submit" className={buttonStyles('ghost')}>
          {t('signOut')}
        </button>
      </form>
    </div>
  );
}
