'use client';

import { useTranslations } from 'next-intl';
import { DateIcon, HomeIcon, PlusIcon } from '@/components/ui/icons';
import { Link, usePathname } from '@/i18n/navigation';

export function AdminTabs() {
  const t = useTranslations('admin');
  const pathname = usePathname();
  const tabs = [
    { href: '/admin', label: t('tabToday'), Icon: HomeIcon, active: pathname === '/admin' },
    {
      href: '/admin/add',
      label: t('tabAdd'),
      Icon: PlusIcon,
      active: pathname.startsWith('/admin/add'),
    },
    {
      href: '/admin/shop',
      label: t('tabShop'),
      Icon: DateIcon,
      active:
        pathname.startsWith('/admin/shop') ||
        pathname.startsWith('/admin/settings') ||
        pathname.startsWith('/admin/services') ||
        pathname.startsWith('/admin/hours'),
    },
  ];

  return (
    <nav
      aria-label={t('adminNav')}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface"
    >
      <ul className="pb-safe mx-auto flex max-w-3xl">
        {tabs.map(({ href, label, Icon, active }) => (
          <li key={href} className="flex-1">
            <Link
              href={href}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-16 flex-col items-center justify-center gap-1 text-caption font-medium ${
                active ? 'text-ink' : 'text-muted hover:text-ink'
              }`}
            >
              <Icon className={active ? 'size-5 stroke-2' : 'size-5'} />
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
