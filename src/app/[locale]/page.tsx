import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('home');

  return (
    <section className="py-8">
      <p className="text-sm font-medium uppercase tracking-widest text-brand-700">Barber</p>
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
  );
}
