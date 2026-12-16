'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { cancelBookingByToken, createBooking } from '@/domain/bookings';
import {
  addBlockedDay,
  type BusinessSettings,
  createService,
  deleteService,
  removeBlockedTime,
  setHours,
  updateService,
  updateSetting,
} from '@/domain/schedule';
import { logout, requireBarber } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { logger, maskPhone } from '@/lib/log';

export async function logoutAction(locale: string): Promise<void> {
  await logout();
  logger.info({ event: 'logout' }, 'barber logged out');
  redirect(`/${locale}/admin/login`);
}

function adminUrl(
  locale: string,
  page: string,
  params: Record<string, string | undefined>,
): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) query.set(key, value);
  }
  const suffix = query.toString();
  return `/${locale}/admin${page}${suffix ? `?${suffix}` : ''}`;
}

const manualBookingSchema = z.object({
  serviceId: z.coerce.number().int().positive(),
  startAt: z.string().refine((value) => !Number.isNaN(Date.parse(value))),
  date: z.string().min(1),
  clientName: z.string().trim().min(2).max(80),
  clientPhone: z.string().trim().min(4).max(30),
});

export async function createManualBookingAction(locale: string, formData: FormData): Promise<void> {
  const { shop } = await requireBarber();
  const parsed = manualBookingSchema.safeParse({
    serviceId: formData.get('serviceId'),
    startAt: formData.get('startAt'),
    date: formData.get('date'),
    clientName: formData.get('clientName'),
    clientPhone: formData.get('clientPhone'),
  });
  if (!parsed.success) {
    logger.warn(
      { shopId: shop.id, reason: 'invalid_form', action: 'manual_create' },
      'admin action rejected',
    );
    redirect(adminUrl(locale, '/add', { error: 'invalid' }));
  }

  const result = createBooking(getDb(), {
    shopId: shop.id,
    serviceId: parsed.data.serviceId,
    startAt: new Date(parsed.data.startAt).toISOString(),
    clientName: parsed.data.clientName,
    clientPhone: parsed.data.clientPhone,
    via: 'barber',
  });

  if (!result.ok) {
    logger.info(
      { shopId: shop.id, reason: result.error, action: 'manual_create' },
      'admin action rejected',
    );
    redirect(
      adminUrl(locale, '/add', {
        service: String(parsed.data.serviceId),
        date: parsed.data.date,
        error: result.error,
      }),
    );
  }
  logger.info(
    {
      shopId: shop.id,
      bookingId: result.booking.id,
      startAt: result.booking.startAt,
      phone: maskPhone(result.booking.clientPhone),
    },
    'booking created by barber',
  );
  redirect(adminUrl(locale, '', { date: parsed.data.date, message: 'created' }));
}

export async function cancelAdminBookingAction(locale: string, formData: FormData): Promise<void> {
  const { shop } = await requireBarber();
  const token = String(formData.get('cancelToken') ?? formData.get('token') ?? '');
  const date = String(formData.get('date') ?? '');
  if (!token) redirect(adminUrl(locale, '', { date, error: 'invalid' }));

  const result = cancelBookingByToken(getDb(), { shopId: shop.id, token }, { by: 'barber' });
  if (!result.ok) {
    logger.info(
      { shopId: shop.id, reason: result.error, action: 'cancel' },
      'admin action rejected',
    );
    redirect(adminUrl(locale, '', { date, error: result.error }));
  }
  redirect(adminUrl(locale, '', { date, message: 'cancelled' }));
}

const priceField = z
  .string()
  .trim()
  .transform((value) => (value === '' ? null : Number(value)))
  .nullable();

const serviceSchema = z.object({
  id: z.coerce.number().int().positive().optional(),
  nameFr: z.string().min(2).max(60),
  nameAr: z.string().min(2).max(60),
  minutes: z.coerce.number().int(),
  price: priceField,
  active: z.boolean(),
});

export async function saveServiceAction(locale: string, formData: FormData): Promise<void> {
  const { shop } = await requireBarber();
  const rawId = formData.get('id');
  const parsed = serviceSchema.safeParse({
    id: rawId ? Number(rawId) : undefined,
    nameFr: formData.get('nameFr'),
    nameAr: formData.get('nameAr'),
    minutes: formData.get('minutes'),
    price: formData.get('price') ?? '',
    active: formData.get('active') === 'on',
  });
  if (!parsed.success) {
    logger.warn(
      { shopId: shop.id, reason: 'invalid_form', action: 'service_save' },
      'admin action rejected',
    );
    redirect(adminUrl(locale, '/services', { error: 'invalid' }));
  }
  const db = getDb();
  const result = parsed.data.id
    ? updateService(db, shop.id, parsed.data.id, parsed.data)
    : createService(db, shop.id, parsed.data);
  if (!result.ok) {
    logger.warn(
      { shopId: shop.id, reason: 'service_invalid', action: 'service_save' },
      'admin action rejected',
    );
    redirect(adminUrl(locale, '/services', { error: 'invalid' }));
  }
  logger.info(
    { shopId: shop.id, serviceId: result.service.id, action: 'service_save' },
    'service saved',
  );
  redirect(adminUrl(locale, '/services', { message: 'saved' }));
}

export async function deleteServiceAction(locale: string, formData: FormData): Promise<void> {
  const { shop } = await requireBarber();
  const id = Number(formData.get('id'));
  if (!Number.isInteger(id) || id <= 0) {
    redirect(adminUrl(locale, '/services', { error: 'invalid' }));
  }
  const result = deleteService(getDb(), shop.id, id);
  if (!result.ok) {
    logger.warn(
      { shopId: shop.id, serviceId: id, action: 'service_delete' },
      'admin action rejected',
    );
    redirect(adminUrl(locale, '/services', { error: 'in_use' }));
  }
  logger.info({ shopId: shop.id, serviceId: id, action: 'service_delete' }, 'service deleted');
  redirect(adminUrl(locale, '/services', { message: 'deleted' }));
}

export async function saveHoursAction(locale: string, formData: FormData): Promise<void> {
  const { shop } = await requireBarber();
  const weekday = Number(formData.get('weekday'));
  const closed = formData.get('closed') === 'on';
  const open = String(formData.get('open') ?? '');
  const close = String(formData.get('close') ?? '');
  const options = { timeZone: shop.timezone };

  const result = closed
    ? setHours(getDb(), shop.id, weekday, null, null, options)
    : setHours(getDb(), shop.id, weekday, open, close, options);
  if (!result.ok) {
    logger.warn({ shopId: shop.id, weekday, action: 'hours_save' }, 'admin action rejected');
    redirect(
      adminUrl(locale, '/hours', {
        error: result.conflicts.length > 0 ? 'conflict' : 'invalid',
        weekday: String(weekday),
      }),
    );
  }
  logger.info({ shopId: shop.id, weekday, closed, action: 'hours_save' }, 'opening hours saved');
  redirect(adminUrl(locale, '/hours', { message: 'hours_saved' }));
}

export async function addBlockedDayAction(locale: string, formData: FormData): Promise<void> {
  const { shop } = await requireBarber();
  const date = String(formData.get('date') ?? '');
  const note = String(formData.get('note') ?? '');
  const result = addBlockedDay(getDb(), shop.id, date, note, { timeZone: shop.timezone });
  if (!result.ok) {
    logger.warn({ shopId: shop.id, date, action: 'blocked_add' }, 'admin action rejected');
    redirect(
      adminUrl(locale, '/hours', {
        error: result.conflicts.length > 0 ? 'conflict' : 'invalid',
        date,
      }),
    );
  }
  logger.info(
    { shopId: shop.id, blockedId: result.blockedTime.id, date, action: 'blocked_add' },
    'day blocked',
  );
  redirect(adminUrl(locale, '/hours', { message: 'closure_added' }));
}

export async function removeBlockedTimeAction(locale: string, formData: FormData): Promise<void> {
  const { shop } = await requireBarber();
  const id = Number(formData.get('id'));
  if (Number.isInteger(id) && id > 0) removeBlockedTime(getDb(), shop.id, id);
  logger.info({ shopId: shop.id, blockedId: id, action: 'blocked_remove' }, 'blocked time removed');
  redirect(adminUrl(locale, '/hours', { message: 'closure_removed' }));
}

const SETTING_FIELDS = [
  'bufferMinutes',
  'minNoticeMinutes',
  'horizonDays',
  'cancelCutoffMinutes',
  'maxActiveBookingsPerPhone',
  'slotGridMinutes',
] as const satisfies ReadonlyArray<keyof BusinessSettings>;

export async function saveSettingsAction(locale: string, formData: FormData): Promise<void> {
  const { shop } = await requireBarber();
  const db = getDb();
  for (const field of SETTING_FIELDS) {
    const value = Number(formData.get(field));
    const result = updateSetting(db, shop.id, field, value);
    if (!result.ok) {
      logger.warn({ shopId: shop.id, field, action: 'settings_save' }, 'admin action rejected');
      redirect(adminUrl(locale, '/settings', { error: 'invalid' }));
    }
  }
  logger.info({ shopId: shop.id, action: 'settings_save' }, 'settings saved');
  redirect(adminUrl(locale, '/settings', { message: 'saved' }));
}
