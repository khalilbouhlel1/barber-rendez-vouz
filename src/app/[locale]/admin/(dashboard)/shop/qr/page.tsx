import { getTranslations, setRequestLocale } from 'next-intl/server';
import QRCode from 'qrcode';
import { Ltr } from '@/components/ltr';
import { PrintButton } from '@/components/print-button';
import { requireBarber } from '@/lib/auth';
import { getConfig } from '@/lib/config';

export default async function QrPosterPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { shop } = await requireBarber();
  const t = await getTranslations('admin');
  const publicUrl = `${getConfig().publicBaseUrl}/b/${shop.slug}`;
  const qrDataUrl = await QRCode.toDataURL(publicUrl, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 512,
  });

  return (
    <div className="mx-auto flex w-full max-w-md flex-col items-center gap-6 py-8 text-center">
      <h1 className="text-h1 font-semibold tracking-tight">{shop.name}</h1>
      <p className="text-body text-muted">{t('qrPosterHint')}</p>
      <div className="w-full max-w-sm rounded-card border border-line bg-white p-6">
        {/* biome-ignore lint/performance/noImgElement: generated QR data URL */}
        <img src={qrDataUrl} alt={publicUrl} className="h-auto w-full" />
      </div>
      <p className="break-all text-caption">
        <Ltr>{publicUrl}</Ltr>
      </p>
      <div className="print:hidden">
        <PrintButton />
      </div>
    </div>
  );
}
