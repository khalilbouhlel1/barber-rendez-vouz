import { getLocale, getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';

export default async function Unauthorized() {
  const locale = await getLocale();
  const t = await getTranslations({ locale, namespace: 'admin' });

  return (
    <div className="mx-auto max-w-lg py-16 text-center">
      <p className="text-5xl font-semibold text-accent-strong">401</p>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight">{t('unauthorizedTitle')}</h1>
      <p className="mt-2 text-muted">{t('unauthorizedBody')}</p>
      <Link
        href="/admin/login"
        className="mt-8 inline-flex min-h-11 items-center justify-center rounded-full bg-ink px-5 font-semibold text-bg hover:opacity-90"
      >
        {t('login')}
      </Link>
    </div>
  );
}
