import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/500.css';
import '@fontsource/ibm-plex-sans-arabic/600.css';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations, setRequestLocale } from 'next-intl/server';
import { LocaleSwitcher } from '@/components/locale-switcher';
import { Ltr } from '@/components/ltr';
import { Link } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { getConfig } from '@/lib/config';
import '../globals.css';

export const dynamic = 'force-dynamic';

type LayoutProps = {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'meta' });
  return { title: t('title'), description: t('description') };
}

export default async function LocaleLayout({ children, params }: LayoutProps) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const messages = await getMessages();
  const clientMessages = Object.fromEntries(
    ['common', 'book', 'admin'].flatMap((namespace) =>
      messages[namespace] ? [[namespace, messages[namespace]]] : [],
    ),
  );
  const t = await getTranslations('footer');
  const tc = await getTranslations('common');
  const config = getConfig();

  return (
    <html lang={locale} dir={locale.startsWith('ar') ? 'rtl' : 'ltr'} suppressHydrationWarning>
      <body className="flex min-h-dvh flex-col bg-bg text-ink antialiased">
        <NextIntlClientProvider messages={clientMessages}>
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:z-50 focus:rounded-control focus:border focus:border-line focus:bg-surface focus:px-4 focus:py-2"
          >
            {tc('skipToContent')}
          </a>
          <header className="border-b border-line bg-bg">
            <div className="mx-auto flex min-h-16 w-full max-w-[960px] items-center justify-between gap-4 px-5">
              <Link
                href="/"
                className="inline-flex min-h-11 items-center rounded font-latin text-lg font-semibold tracking-wordmark text-ink"
              >
                {tc('appName')}
              </Link>
              <LocaleSwitcher />
            </div>
          </header>
          <main id="main" className="mx-auto w-full max-w-[960px] flex-1 px-5 py-6">
            {children}
          </main>
          <footer className="border-t border-line bg-bg">
            <div className="mx-auto flex min-h-14 w-full max-w-[960px] flex-wrap items-center justify-between gap-3 px-5 py-3 text-caption text-muted">
              <span>
                © {new Date().getFullYear()} {tc('appName')}
              </span>
              <nav className="flex items-center gap-4" aria-label={t('contact')}>
                <Link
                  href="/privacy"
                  className="inline-flex min-h-11 items-center underline-offset-4 hover:text-ink hover:underline"
                >
                  {t('privacy')}
                </Link>
                {config.shopPhone ? (
                  <a
                    href={`tel:${config.shopPhone}`}
                    className="inline-flex min-h-11 items-center underline-offset-4 hover:text-ink hover:underline"
                  >
                    <Ltr>{config.shopPhone}</Ltr>
                  </a>
                ) : null}
              </nav>
            </div>
          </footer>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
