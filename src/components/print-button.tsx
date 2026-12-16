'use client';

import { useTranslations } from 'next-intl';
import { buttonStyles } from '@/components/ui/button';

export function PrintButton() {
  const t = useTranslations('admin');
  return (
    <button type="button" className={buttonStyles('primary')} onClick={() => window.print()}>
      {t('printQr')}
    </button>
  );
}
