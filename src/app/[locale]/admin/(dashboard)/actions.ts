'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { cancelBookingByToken, createBooking, moveBooking } from '@/domain/bookings';
import {
  addClosure,
  createService,
  deleteService,
  removeClosure,
  setHours,
  updateService,
  updateSetting,
  type BusinessSettings,
} from '@/domain/schedule';
import { requireAdmin } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db';
import { logger, maskPhone } from '@/lib/log';
import { zonedTimeToUtc } from '@/lib/time';

export async function logoutAction(locale: string): Promise<void> {
  const { logoutAdmin } = await import('@/lib/auth');
  await logoutAdmin();
  logger.info({ event: 'admin_logout' }, 'admin logged out');
  redirect(`/${locale}/admin/login`);
}

function parseLocalDateTime(value: string): string | null {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(value);
  if (!match?.[1] || !match[2]) return null;
  const converted = zonedTimeToUtc(match[1], match[2], getConfig().shopTimezone);
  return converted.valid ? converted.iso : null;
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
  startLocal: z.string().min(1),
  clientName: z.string().trim().min(2).max(80),
  clientPhone: z.string().trim().min(4).max(30),
  consent: z.boolean(),
});

export async function createManualBookingAction(
  locale: string,
  formData: FormData,
): Promise<void> {
  await requireAdmin();
  const parsed = manualBookingSchema.safeParse({
    serviceId: formData.get('serviceId'),
    startLocal: formData.get('startLocal'),
    clientName: formData.get('clientName'),
    clientPhone: formData.get('clientPhone'),
    consent: formData.get('consent') === 'on',
  });
  if (!parsed.success) {
    logger.warn({ reason: 'invalid_form', action: 'manual_create' }, 'admin action rejected');
    redirect(adminUrl(locale, '', { error: 'invalid' }));
  }
  const startAt = parseLocalDateTime(parsed.data.startLocal);
  if (!startAt) {
    logger.warn({ reason: 'invalid_datetime', action: 'manual_create' }, 'admin action rejected');
    redirect(adminUrl(locale, '', { error: 'invalid' }));
  }
  const date = parsed.data.startLocal.slice(0, 10);

  const result = createBooking(getDb(), {
    serviceId: parsed.data.serviceId,
    startAt,
    clientName: parsed.data.clientName,
    clientPhone: parsed.data.clientPhone,
    consent: parsed.data.consent,
    via: 'barber',
  });

  if (!result.ok) {
    logger.info({ reason: result.error, action: 'manual_create' }, 'admin action rejected');
    redirect(adminUrl(locale, '', { date, error: result.error }));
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
  redirect(adminUrl(locale, '', { date, message: 'created' }));
}

const moveSchema = z.object({
  bookingId: z.string().min(1),
  startLocal: z.string().min(1),
});

export async function moveBookingAction(locale: string, formData: FormData): Promise<void> {
  await requireAdmin();
  const parsed = moveSchema.safeParse({
    bookingId: formData.get('bookingId'),
    startLocal: formData.get('startLocal'),
  });
  const startAt = parsed.success ? parseLocalDateTime(parsed.data.startLocal) : null;
  if (!parsed.success || !startAt) {
    logger.warn({ reason: 'invalid_form', action: 'move' }, 'admin action rejected');
    redirect(adminUrl(locale, '', { error: 'invalid' }));
  }
  const date = parsed.data.startLocal.slice(0, 10);
  const result = moveBooking(getDb(), { bookingId: parsed.data.bookingId, startAt });
  if (!result.ok) {
    logger.info({ reason: result.error, action: 'move' }, 'admin action rejected');
    redirect(adminUrl(locale, '', { date, error: result.error }));
  }
  logger.info(
    { bookingId: result.booking.id, startAt: result.booking.startAt, action: 'move' },
    'booking moved',
  );
  redirect(adminUrl(locale, '', { date, message: 'moved' }));
}

export async function cancelAdminBookingAction(
  locale: string,
  formData: FormData,
): Promise<void> {
  await requireAdmin();
  const token = String(formData.get('token') ?? '');
  const date = String(formData.get('date') ?? '');
  if (!token) redirect(adminUrl(locale, '', { date, error: 'invalid' }));

  const result = cancelBookingByToken(getDb(), token, { by: 'barber' });
  if (!result.ok) {
    logger.info({ reason: result.error, action: 'cancel' }, 'admin action rejected');
    redirect(adminUrl(locale, '', { date, error: result.error }));
  }
  logger.info(
    { bookingId: result.booking.id, status: result.status, action: 'cancel' },
    'booking cancelled',
  );
  redirect(adminUrl(locale, '', { date, message: 'cancelled' }));
}

const serviceSchema = z.object({
  id: z.coerce.number().int().positive().optional(),
  nameFr: z.string().min(2).max(60),
  nameAr: z.string().min(2).max(60),
  minutes: z.coerce.number().int(),
  active: z.boolean(),
});

export async function saveServiceAction(locale: string, formData: FormData): Promise<void> {
  await requireAdmin();
  const rawId = formData.get('id');
  const parsed = serviceSchema.safeParse({
    id: rawId ? Number(rawId) : undefined,
    nameFr: formData.get('nameFr'),
    nameAr: formData.get('nameAr'),
    minutes: formData.get('minutes'),
    active: formData.get('active') === 'on',
  });
  if (!parsed.success) {
    logger.warn({ reason: 'invalid_form', action: 'service_save' }, 'admin action rejected');
    redirect(adminUrl(locale, '/services', { error: 'invalid' }));
  }
  const db = getDb();
  const result = parsed.data.id
    ? updateService(db, parsed.data.id, parsed.data)
    : createService(db, parsed.data);
  if (!result.ok) {
    logger.warn({ reason: 'service_invalid', action: 'service_save' }, 'admin action rejected');
    redirect(adminUrl(locale, '/services', { error: 'invalid' }));
  }
  logger.info({ serviceId: result.service.id, action: 'service_save' }, 'service saved');
  redirect(adminUrl(locale, '/services', { message: 'saved' }));
}

export async function deleteServiceAction(locale: string, formData: FormData): Promise<void> {
  await requireAdmin();
  const id = Number(formData.get('id'));
  if (!Number.isInteger(id) || id <= 0) {
    redirect(adminUrl(locale, '/services', { error: 'invalid' }));
  }
  const result = deleteService(getDb(), id);
  if (!result.ok) {
    logger.warn({ serviceId: id, action: 'service_delete' }, 'admin action rejected');
    redirect(adminUrl(locale, '/services', { error: 'in_use' }));
  }
  logger.info({ serviceId: id, action: 'service_delete' }, 'service deleted');
  redirect(adminUrl(locale, '/services', { message: 'deleted' }));
}

export async function saveHoursAction(locale: string, formData: FormData): Promise<void> {
  await requireAdmin();
  const weekday = Number(formData.get('weekday'));
  const closed = formData.get('closed') === 'on';
  const open = String(formData.get('open') ?? '');
  const close = String(formData.get('close') ?? '');

  const result = closed
    ? setHours(getDb(), weekday, null, null)
    : setHours(getDb(), weekday, open, close);
  if (!result.ok) {
    logger.warn({ weekday, action: 'hours_save' }, 'admin action rejected');
    redirect(
      adminUrl(locale, '/hours', {
        error: result.conflicts.length > 0 ? 'conflict' : 'invalid',
        weekday: String(weekday),
      }),
    );
  }
  logger.info({ weekday, closed, action: 'hours_save' }, 'opening hours saved');
  redirect(adminUrl(locale, '/hours', { message: 'hours_saved' }));
}

export async function addClosureAction(locale: string, formData: FormData): Promise<void> {
  await requireAdmin();
  const date = String(formData.get('date') ?? '');
  const note = String(formData.get('note') ?? '');
  const result = addClosure(getDb(), date, note);
  if (!result.ok) {
    logger.warn({ date, action: 'closure_add' }, 'admin action rejected');
    redirect(
      adminUrl(locale, '/hours', {
        error: result.conflicts.length > 0 ? 'conflict' : 'invalid',
        date,
      }),
    );
  }
  logger.info({ closureId: result.closure.id, date, action: 'closure_add' }, 'closure added');
  redirect(adminUrl(locale, '/hours', { message: 'closure_added' }));
}

export async function removeClosureAction(locale: string, formData: FormData): Promise<void> {
  await requireAdmin();
  const id = Number(formData.get('id'));
  if (Number.isInteger(id) && id > 0) removeClosure(getDb(), id);
  logger.info({ closureId: id, action: 'closure_remove' }, 'closure removed');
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
  await requireAdmin();
  const db = getDb();
  for (const field of SETTING_FIELDS) {
    const value = Number(formData.get(field));
    const result = updateSetting(db, field, value);
    if (!result.ok) {
      logger.warn({ field, action: 'settings_save' }, 'admin action rejected');
      redirect(adminUrl(locale, '/settings', { error: 'invalid' }));
    }
  }
  logger.info({ action: 'settings_save' }, 'settings saved');
  redirect(adminUrl(locale, '/settings', { message: 'saved' }));
}
