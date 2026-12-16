import { getTranslations, setRequestLocale } from 'next-intl/server';
import { getShopBySlug } from '@/domain/shops';
import { Link } from '@/i18n/navigation';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db';

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('home');
  const shop = getShopBySlug(getDb(), getConfig().shopSlug);

  return (
    <section className="mx-auto max-w-[480px] py-10">
      <h1 className="text-h1 font-semibold leading-tight tracking-tight">
        {shop ? shop.name : t('tagline')}
      </h1>
      <p className="mt-4 text-body leading-relaxed text-muted">{t('intro')}</p>
      {shop ? (
        <Link
          href={`/b/${shop.slug}`}
          className="press mt-8 inline-flex min-h-12 w-full items-center justify-center rounded-control bg-ink px-6 text-body font-semibold text-bg hover:opacity-90 sm:w-auto"
        >
          {t('bookCta')}
        </Link>
      ) : null}
    </section>
  );
}
