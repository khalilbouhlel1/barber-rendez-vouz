'use server';

import { redirect } from 'next/navigation';
import { cancelBookingByToken } from '@/domain/bookings';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db';
import { logger } from '@/lib/log';

export async function cancelBookingAction(locale: string, token: string): Promise<void> {
  const config = getConfig();
  const result = cancelBookingByToken(getDb(), token, {
    by: 'client',
    now: new Date(),
    timeZone: config.shopTimezone,
  });

  if (!result.ok) {
    logger.warn({ reason: result.error, action: 'cancel' }, 'booking cancel rejected');
    if (result.error === 'too_late') {
      redirect(`/${locale}/booking/${token}?error=too_late`);
    }
    redirect(`/${locale}/booking/${token}`);
  }

  logger.info(
    { bookingId: result.booking.id, status: result.status, via: 'client' },
    'booking cancelled',
  );
  redirect(`/${locale}/booking/${token}`);
}
