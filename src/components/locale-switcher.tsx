'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';

export function LocaleSwitcher() {
  const locale = useLocale();
  const pathname = usePathname();
  const t = useTranslations('common');

  return (
    <fieldset className="m-0 flex min-w-0 items-center rounded-chip border border-line bg-surface p-0.5">
      <legend className="sr-only">{t('language')}</legend>
      {routing.locales.map((candidate) => (
        <Link
          key={candidate}
          href={pathname}
          locale={candidate}
          hrefLang={candidate}
          lang={candidate}
          aria-current={candidate === locale ? 'true' : undefined}
          className={`inline-flex min-h-11 min-w-12 items-center justify-center rounded-chip px-2 text-caption font-semibold ${
            candidate === locale ? 'bg-ink text-bg' : 'text-muted hover:text-ink'
          }`}
        >
          {candidate === 'fr' ? 'FR' : 'AR'}
        </Link>
      ))}
    </fieldset>
  );
}
