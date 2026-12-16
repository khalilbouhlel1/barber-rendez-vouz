'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { createBooking } from '@/domain/bookings';
import { getShopBySlug } from '@/domain/shops';
import { getDb } from '@/lib/db';
import { logger, maskPhone } from '@/lib/log';
import { rateLimit } from '@/lib/rate-limit';
import { clientIp } from '@/lib/request';

export type BookingFormState = { error?: string; field?: 'clientName' | 'clientPhone' };

const bookingSchema = z.object({
  serviceId: z.coerce.number().int().positive(),
  startAt: z.string().refine((value) => !Number.isNaN(Date.parse(value))),
  clientName: z.string().trim().min(2).max(80),
  clientPhone: z.string().trim().min(4).max(30),
  website: z.string().optional(),
});

export async function createBookingAction(
  locale: string,
  slug: string,
  _previous: BookingFormState,
  formData: FormData,
): Promise<BookingFormState> {
  const shop = getShopBySlug(getDb(), slug);
  if (!shop) return { error: 'invalid' };

  const parsed = bookingSchema.safeParse({
    serviceId: formData.get('serviceId'),
    startAt: formData.get('startAt'),
    clientName: formData.get('clientName'),
    clientPhone: formData.get('clientPhone'),
    website: String(formData.get('website') ?? ''),
  });

  if (!parsed.success) {
    logger.warn({ shopId: shop.id, reason: 'invalid_form' }, 'booking form rejected');
    return { error: 'invalid' };
  }
  if (parsed.data.website) {
    logger.warn({ shopId: shop.id, reason: 'honeypot' }, 'booking form rejected');
    return { error: 'invalid' };
  }

  const ip = clientIp(await headers());
  const limit = rateLimit(`booking:${ip}`, 5, 3_600_000);
  if (!limit.ok) {
    logger.warn({ shopId: shop.id, reason: 'rate_limited' }, 'booking form rate limited');
    return { error: 'rate_limited' };
  }

  const result = createBooking(getDb(), {
    shopId: shop.id,
    serviceId: parsed.data.serviceId,
    startAt: parsed.data.startAt,
    clientName: parsed.data.clientName,
    clientPhone: parsed.data.clientPhone,
    via: 'client',
  });

  if (!result.ok) {
    logger.info(
      {
        shopId: shop.id,
        reason: result.error,
        serviceId: parsed.data.serviceId,
        startAt: parsed.data.startAt,
        phone: maskPhone(parsed.data.clientPhone),
      },
      'booking rejected',
    );
    const field =
      result.error === 'invalid_phone'
        ? 'clientPhone'
        : result.error === 'invalid_name'
          ? 'clientName'
          : undefined;
    return { error: result.error, field };
  }

  redirect(`/${locale}/b/${slug}/booking/${result.booking.cancelToken}`);
}
