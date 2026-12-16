import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Ltr } from '@/components/ltr';
import { getShopBySlug } from '@/domain/shops';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db';

export default async function PrivacyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('privacy');
  const shop = getShopBySlug(getDb(), getConfig().shopSlug);

  return (
    <article className="mx-auto max-w-prose py-8">
      <h1 className="text-h2 font-semibold tracking-tight">{t('title')}</h1>
      <p className="mt-4 text-body leading-relaxed text-ink">{t('body')}</p>
      {shop?.phone ? (
        <p className="mt-6">
          <a
            href={`tel:${shop.phone}`}
            className="inline-flex min-h-11 items-center font-medium text-accent-strong underline underline-offset-4"
          >
            <Ltr>{shop.phone}</Ltr>
          </a>
        </p>
      ) : null}
    </article>
  );
}
