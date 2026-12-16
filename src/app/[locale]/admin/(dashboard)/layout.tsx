import { setRequestLocale } from 'next-intl/server';
import { AdminTabs } from '@/components/admin-tabs';
import { requireAdmin } from '@/lib/auth';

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

  return (
    <div className="mx-auto w-full max-w-[960px] pb-28">
      {children}
      <AdminTabs />
    </div>
  );
}
