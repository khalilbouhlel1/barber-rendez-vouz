import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Ltr } from '@/components/ltr';
import { getConfig } from '@/lib/config';

export default async function PrivacyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('privacy');
  const config = getConfig();

  return (
    <article className="mx-auto max-w-prose py-8">
      <h1 className="text-3xl font-semibold tracking-tight">{t('title')}</h1>
      <p className="mt-4 text-lg leading-relaxed text-stone-700">{t('body')}</p>
      {config.shopPhone ? (
        <p className="mt-6">
          <a
            href={`tel:${config.shopPhone}`}
            className="inline-flex min-h-11 items-center font-medium text-brand-700 underline underline-offset-4"
          >
            <Ltr>{config.shopPhone}</Ltr>
          </a>
        </p>
      ) : null}
    </article>
  );
}
