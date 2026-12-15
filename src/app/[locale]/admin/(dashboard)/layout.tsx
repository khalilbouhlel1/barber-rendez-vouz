import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { requireAdmin } from '@/lib/auth';
import { logoutAction } from './actions';

export default async function AdminLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireAdmin();
  const t = await getTranslations('admin');

  const nav = [
    { href: '/admin', label: t('dashboard') },
    { href: '/admin/services', label: t('services') },
    { href: '/admin/hours', label: t('hours') },
    { href: '/admin/settings', label: t('settings') },
  ];

  return (
    <div className="py-4">
      <nav
        aria-label={t('adminNav')}
        className="mb-6 flex flex-wrap items-center gap-1 rounded-card border border-stone-200 bg-white p-1"
      >
        {nav.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium text-stone-700 hover:bg-stone-100"
          >
            {item.label}
          </Link>
        ))}
        <form action={logoutAction.bind(null, locale)} className="ms-auto">
          <button
            type="submit"
            className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium text-stone-600 hover:bg-stone-100"
          >
            {t('signOut')}
          </button>
        </form>
      </nav>
      {children}
    </div>
  );
}
