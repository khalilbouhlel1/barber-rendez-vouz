'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { createBooking } from '@/domain/bookings';
import { getConfig } from '@/lib/config';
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
  consent: z.boolean(),
  website: z.string().optional(),
});

export async function createBookingAction(
  locale: string,
  _previous: BookingFormState,
  formData: FormData,
): Promise<BookingFormState> {
  const config = getConfig();
  const parsed = bookingSchema.safeParse({
    serviceId: formData.get('serviceId'),
    startAt: formData.get('startAt'),
    clientName: formData.get('clientName'),
    clientPhone: formData.get('clientPhone'),
    consent: formData.get('consent') === 'on',
    website: String(formData.get('website') ?? ''),
  });

  if (!parsed.success) {
    logger.warn({ reason: 'invalid_form' }, 'booking form rejected');
    return { error: 'invalid' };
  }
  if (parsed.data.website) {
    logger.warn({ reason: 'honeypot' }, 'booking form rejected');
    return { error: 'invalid' };
  }

  const ip = clientIp(await headers());
  const limit = rateLimit(`booking:${ip}`, 5, 3_600_000);
  if (!limit.ok) {
    logger.warn({ reason: 'rate_limited' }, 'booking form rate limited');
    return { error: 'rate_limited' };
  }

  const result = createBooking(
    getDb(),
    {
      serviceId: parsed.data.serviceId,
      startAt: parsed.data.startAt,
      clientName: parsed.data.clientName,
      clientPhone: parsed.data.clientPhone,
      consent: parsed.data.consent,
      via: 'client',
    },
    {
      now: new Date(),
      timeZone: config.shopTimezone,
      callingCode: config.shopCountryCallingCode,
    },
  );

  if (!result.ok) {
    logger.info(
      {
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

  logger.info(
    {
      bookingId: result.booking.id,
      serviceId: result.booking.serviceId,
      startAt: result.booking.startAt,
      via: result.booking.createdVia,
      phone: maskPhone(result.booking.clientPhone),
    },
    'booking created',
  );
  redirect(`/${locale}/booking/${result.booking.token}`);
}
