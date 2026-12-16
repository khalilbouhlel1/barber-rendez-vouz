import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Ltr } from '@/components/ltr';
import { PrintButton } from '@/components/print-button';
import { buttonStyles } from '@/components/ui/button';
import { isShopPaid } from '@/domain/shops';
import { Link } from '@/i18n/navigation';
import { requireBarber } from '@/lib/auth';
import { getConfig } from '@/lib/config';

export default async function AdminShopPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { shop } = await requireBarber();
  const t = await getTranslations('admin');
  const config = getConfig();
  const publicUrl = `${config.publicBaseUrl}/b/${shop.slug}`;
  const paid = isShopPaid(shop);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-h2 font-semibold tracking-tight">{t('tabShop')}</h1>
        <p className="mt-1 text-caption text-muted">{shop.name}</p>
      </div>

      <section
        aria-labelledby="shop-links"
        className="rounded-card border border-line bg-surface p-4"
      >
        <h2 id="shop-links" className="text-lead font-semibold">
          {t('myShop')}
        </h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <Link href="/admin/hours" className={buttonStyles('secondary')}>
            {t('manageHours')}
          </Link>
          <Link href="/admin/services" className={buttonStyles('secondary')}>
            {t('manageServices')}
          </Link>
          <Link href="/admin/settings" className={buttonStyles('secondary')}>
            {t('manageSettings')}
          </Link>
          <Link href="/admin/shop/qr" className={buttonStyles('secondary')}>
            {t('printQr')}
          </Link>
        </div>
        <div className="mt-4 flex flex-col gap-2">
          <span className="text-caption font-medium">{t('shareLink')}</span>
          <a
            href={publicUrl}
            target="_blank"
            rel="noreferrer"
            className="break-all text-caption text-accent-strong underline underline-offset-4"
          >
            <Ltr>{publicUrl}</Ltr>
          </a>
        </div>
      </section>

      <section
        aria-labelledby="billing-title"
        className="rounded-card border border-line bg-surface p-4"
      >
        <h2 id="billing-title" className="text-lead font-semibold">
          {t('billing')}
        </h2>
        <p className="mt-2 text-caption">
          {paid ? (
            <span className="text-success">{t('paidUntil', { date: shop.paidUntil ?? '' })}</span>
          ) : (
            <span className="text-danger">{t('unpaid')}</span>
          )}
        </p>
      </section>

      <section
        aria-labelledby="poster-title"
        className="rounded-card border border-line bg-surface p-4 print:hidden"
      >
        <h2 id="poster-title" className="text-lead font-semibold">
          {t('printQr')}
        </h2>
        <div className="mt-4">
          <PrintButton />
        </div>
      </section>
    </div>
  );
}
