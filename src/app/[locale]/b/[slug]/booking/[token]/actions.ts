'use server';

import { redirect } from 'next/navigation';
import { cancelBookingByToken } from '@/domain/bookings';
import { getShopBySlug } from '@/domain/shops';
import { getDb } from '@/lib/db';
import { logger } from '@/lib/log';

export async function cancelBookingAction(
  locale: string,
  slug: string,
  token: string,
): Promise<void> {
  const shop = getShopBySlug(getDb(), slug);
  if (!shop) redirect(`/${locale}/b/${slug}`);
  const result = cancelBookingByToken(getDb(), { shopId: shop.id, token }, { by: 'client' });

  if (!result.ok) {
    logger.warn({ shopId: shop.id, reason: result.error }, 'client cancel rejected');
    if (result.error === 'too_late') {
      redirect(`/${locale}/b/${slug}/booking/${token}?error=too_late`);
    }
    redirect(`/${locale}/b/${slug}/booking/${token}`);
  }
  redirect(`/${locale}/b/${slug}/booking/${token}`);
}
