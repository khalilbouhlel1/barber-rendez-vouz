import '@fontsource-variable/inter';
import '@fontsource-variable/noto-sans-arabic';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations, setRequestLocale } from 'next-intl/server';
import { LocaleSwitcher } from '@/components/locale-switcher';
import { Link } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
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
  const t = await getTranslations('common');

  return (
    <html lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <body className="flex min-h-dvh flex-col bg-stone-50 text-stone-900 antialiased">
        <NextIntlClientProvider messages={messages}>
          <header className="border-b border-stone-200 bg-white/80">
            <div className="mx-auto flex min-h-16 w-full max-w-3xl items-center justify-between gap-4 px-4">
              <Link
                href="/"
                className="inline-flex min-h-11 items-center rounded text-lg font-semibold tracking-tight text-stone-900"
              >
                {t('appName')}
              </Link>
              <LocaleSwitcher />
            </div>
          </header>
          <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6">{children}</main>
          <footer className="border-t border-stone-200 bg-white">
            <div className="mx-auto flex min-h-14 w-full max-w-3xl items-center px-4 text-sm text-stone-600">
              <span>© {new Date().getFullYear()} Barber</span>
            </div>
          </footer>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
