import { getLocale, getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';

export default async function NotFound() {
  const locale = await getLocale();
  const t = await getTranslations({ locale, namespace: 'notFound' });

  return (
    <div className="mx-auto max-w-lg py-16 text-center">
      <p className="text-5xl font-semibold text-brand-700">404</p>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight">{t('title')}</h1>
      <p className="mt-2 text-stone-600">{t('body')}</p>
      <Link
        href="/"
        className="mt-8 inline-flex min-h-11 items-center justify-center rounded-full bg-brand-700 px-5 font-semibold text-white hover:bg-brand-800"
      >
        {t('home')}
      </Link>
    </div>
  );
}
