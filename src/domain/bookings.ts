import { randomBytes, randomUUID } from 'node:crypto';
import { and, asc, eq, gt, gte, lt, ne } from 'drizzle-orm';
import type { Booking } from '@/db/schema';
import { blockedTimes, bookings } from '@/db/schema';
import type { Db, DbExecutor } from '@/lib/db';
import { logger, maskPhone } from '@/lib/log';
import { normalizePhone } from '@/lib/phone';
import {
  addDays,
  addMinutesIso,
  formatDateInZone,
  isValidDate,
  minutesToTime,
  startOfDateUtc,
  subtractMinutesIso,
  timeToMinutes,
  weekdayOfDate,
  zonedTimeToUtc,
} from '@/lib/time';
import { getBlockedOverlap, getHoursForWeekday, getService, getSettings } from './schedule';
import { getShopById, isShopPaid } from './shops';

export type Slot = { startAt: string; endAt: string; label: string };

export type BookingOptions = {
  now?: Date;
  timeZone?: string;
  callingCode?: string;
};

type BookingContext = {
  now: Date;
  timeZone: string;
  callingCode: string;
};

function shopContext(db: DbExecutor, shopId: number, options: BookingOptions): BookingContext {
  const shop = getShopById(db, shopId);
  return {
    now: options.now ?? new Date(),
    timeZone: options.timeZone ?? shop?.timezone ?? 'Africa/Tunis',
    callingCode: options.callingCode ?? shop?.countryCallingCode ?? '+216',
  };
}

function overlaps(
  startMs: number,
  endMs: number,
  bufferMs: number,
  otherStartMs: number,
  otherEndMs: number,
): boolean {
  return otherStartMs < endMs + bufferMs && otherEndMs + bufferMs > startMs;
}

function findOverlap(
  db: DbExecutor,
  shopId: number,
  startIso: string,
  endIso: string,
  bufferMinutes: number,
  excludeId?: string,
): Booking | undefined {
  const conditions = [
    eq(bookings.shopId, shopId),
    eq(bookings.status, 'confirmed'),
    lt(bookings.startAt, addMinutesIso(endIso, bufferMinutes)),
    gt(bookings.endAt, subtractMinutesIso(startIso, bufferMinutes)),
  ];
  if (excludeId) conditions.push(ne(bookings.id, excludeId));
  return db
    .select()
    .from(bookings)
    .where(and(...conditions))
    .orderBy(asc(bookings.startAt))
    .get();
}

export function getAvailableSlots(
  db: DbExecutor,
  input: {
    shopId: number;
    serviceId: number;
    date: string;
    now?: Date;
    timeZone?: string;
    barberOverride?: boolean;
  },
): Slot[] {
  const ctx = shopContext(db, input.shopId, input);
  if (!isValidDate(input.date)) return [];
  const service = getService(db, input.shopId, input.serviceId);
  if (!service?.active) return [];
  const dayHours = getHoursForWeekday(db, input.shopId, weekdayOfDate(input.date));
  if (!dayHours) return [];

  const settings = getSettings(db, input.shopId);
  const open = zonedTimeToUtc(input.date, dayHours.open, ctx.timeZone);
  const close = zonedTimeToUtc(input.date, dayHours.close, ctx.timeZone);
  if (!open.valid || !close.valid) return [];

  const dayStartIso = new Date(open.epochMs).toISOString();
  const dayEndIso = new Date(close.epochMs).toISOString();
  const durationMs = service.minutes * 60_000;
  const bufferMs = settings.bufferMinutes * 60_000;
  const minStart = input.barberOverride
    ? 0
    : ctx.now.getTime() + settings.minNoticeMinutes * 60_000;
  const maxStart = input.barberOverride
    ? Number.POSITIVE_INFINITY
    : ctx.now.getTime() + settings.horizonDays * 86_400_000;

  const sameDayBookings = db
    .select()
    .from(bookings)
    .where(
      and(
        eq(bookings.shopId, input.shopId),
        eq(bookings.status, 'confirmed'),
        lt(bookings.startAt, new Date(close.epochMs + durationMs + bufferMs).toISOString()),
        gt(bookings.endAt, new Date(open.epochMs - bufferMs).toISOString()),
      ),
    )
    .all();

  const dayBlocks = db
    .select()
    .from(blockedTimes)
    .where(
      and(
        eq(blockedTimes.shopId, input.shopId),
        lt(blockedTimes.startAt, dayEndIso),
        gt(blockedTimes.endAt, dayStartIso),
      ),
    )
    .all();

  const slots: Slot[] = [];
  const openMinutes = timeToMinutes(dayHours.open);
  const closeMinutes = timeToMinutes(dayHours.close);
  for (
    let minute = openMinutes;
    minute + service.minutes <= closeMinutes;
    minute += settings.slotGridMinutes
  ) {
    const label = minutesToTime(minute);
    const candidate = zonedTimeToUtc(input.date, label, ctx.timeZone);
    if (!candidate.valid) continue;
    const endMs = candidate.epochMs + durationMs;
    if (candidate.epochMs < minStart || candidate.epochMs > maxStart) continue;
    if (endMs > close.epochMs) continue;
    const blocked = dayBlocks.some(
      (block) =>
        new Date(block.startAt).getTime() < endMs &&
        new Date(block.endAt).getTime() > candidate.epochMs,
    );
    if (blocked && !input.barberOverride) continue;
    const taken = sameDayBookings.some((booking) =>
      overlaps(
        candidate.epochMs,
        endMs,
        bufferMs,
        new Date(booking.startAt).getTime(),
        new Date(booking.endAt).getTime(),
      ),
    );
    if (taken) continue;
    slots.push({ startAt: candidate.iso, endAt: new Date(endMs).toISOString(), label });
  }
  return slots;
}

export function isSlotOffered(
  db: DbExecutor,
  input: { shopId: number; serviceId: number; startAt: string; now?: Date; timeZone?: string },
): boolean {
  const start = new Date(input.startAt);
  if (Number.isNaN(start.getTime())) return false;
  const shop = getShopById(db, input.shopId);
  const timeZone = input.timeZone ?? shop?.timezone ?? 'Africa/Tunis';
  const date = formatDateInZone(start, timeZone);
  const slots = getAvailableSlots(db, {
    shopId: input.shopId,
    serviceId: input.serviceId,
    date,
    now: input.now,
    timeZone,
  });
  return slots.some((slot) => slot.startAt === start.toISOString());
}

export type CreateBookingInput = {
  shopId: number;
  serviceId: number;
  startAt: string;
  clientName: string;
  clientPhone: string;
  via: 'client' | 'barber';
};

export type CreateBookingError =
  | 'invalid_name'
  | 'invalid_phone'
  | 'invalid_start'
  | 'shop_not_found'
  | 'billing_blocked'
  | 'service_not_found'
  | 'invalid_slot'
  | 'slot_taken'
  | 'phone_limit';

export type CreateBookingResult =
  { ok: true; booking: Booking } | { ok: false; error: CreateBookingError };

function cleanName(raw: string): string | null {
  const name = Array.from(raw)
    .filter((character) => {
      const code = character.codePointAt(0) ?? 0;
      return code >= 32 && !(code >= 127 && code <= 159);
    })
    .join('')
    .trim();
  return name.length >= 2 && name.length <= 80 ? name : null;
}

function isStartAtUniqueViolation(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = (error as { code?: unknown }).code;
  return (
    typeof code === 'string' &&
    code.startsWith('SQLITE_CONSTRAINT') &&
    error.message.includes('bookings') &&
    (error.message.includes('start_at') || error.message.includes('bookings_active_start'))
  );
}

export function createBooking(
  db: Db,
  input: CreateBookingInput,
  options: BookingOptions = {},
): CreateBookingResult {
  const ctx = shopContext(db as DbExecutor, input.shopId, options);
  const name = cleanName(input.clientName);
  if (!name) return { ok: false, error: 'invalid_name' };
  const phone = normalizePhone(input.clientPhone, ctx.callingCode);
  if (!phone) return { ok: false, error: 'invalid_phone' };
  const start = new Date(input.startAt);
  if (Number.isNaN(start.getTime())) return { ok: false, error: 'invalid_start' };
  const startIso = start.toISOString();
  const nowIso = ctx.now.toISOString();

  try {
    const result = db.transaction(
      (tx) => {
        const shop = getShopById(tx, input.shopId);
        if (!shop) return { ok: false as const, error: 'shop_not_found' as const };
        if (input.via === 'client' && !isShopPaid(shop, ctx.now)) {
          logger.warn(
            { shopId: input.shopId, reason: 'billing_blocked' },
            'booking blocked by billing gate',
          );
          return { ok: false as const, error: 'billing_blocked' as const };
        }
        const service = getService(tx, input.shopId, input.serviceId);
        if (!service?.active) return { ok: false as const, error: 'service_not_found' as const };
        const endIso = addMinutesIso(startIso, service.minutes);
        const settings = getSettings(tx, input.shopId);

        if (findOverlap(tx, input.shopId, startIso, endIso, settings.bufferMinutes)) {
          logger.info(
            { shopId: input.shopId, startAt: startIso, reason: 'slot_taken' },
            'booking conflict',
          );
          return { ok: false as const, error: 'slot_taken' as const };
        }
        if (getBlockedOverlap(tx, input.shopId, startIso, endIso) && input.via === 'client') {
          return { ok: false as const, error: 'invalid_slot' as const };
        }

        if (
          input.via === 'client' &&
          !isSlotOffered(tx, {
            shopId: input.shopId,
            serviceId: input.serviceId,
            startAt: startIso,
            now: ctx.now,
            timeZone: ctx.timeZone,
          })
        ) {
          return { ok: false as const, error: 'invalid_slot' as const };
        }

        if (input.via === 'client') {
          const activeForPhone = tx
            .select({ id: bookings.id })
            .from(bookings)
            .where(
              and(
                eq(bookings.shopId, input.shopId),
                eq(bookings.clientPhone, phone),
                eq(bookings.status, 'confirmed'),
                gt(bookings.startAt, nowIso),
              ),
            )
            .all();
          if (activeForPhone.length >= settings.maxActiveBookingsPerPhone) {
            return { ok: false as const, error: 'phone_limit' as const };
          }
        }

        const booking = tx
          .insert(bookings)
          .values({
            id: randomUUID(),
            shopId: input.shopId,
            serviceId: input.serviceId,
            startAt: startIso,
            endAt: endIso,
            clientName: name,
            clientPhone: phone,
            cancelToken: randomBytes(32).toString('base64url'),
            status: 'confirmed',
            createdVia: input.via,
            createdAt: nowIso,
          })
          .returning()
          .get();

        return { ok: true as const, booking };
      },
      { behavior: 'immediate' },
    );
    if (result.ok) {
      logger.info(
        {
          shopId: input.shopId,
          bookingId: result.booking.id,
          startAt: result.booking.startAt,
          via: result.booking.createdVia,
          phone: maskPhone(result.booking.clientPhone),
        },
        'booking created',
      );
    }
    return result;
  } catch (error) {
    if (isStartAtUniqueViolation(error)) {
      logger.info(
        { shopId: input.shopId, startAt: startIso, reason: 'slot_taken' },
        'booking conflict',
      );
      return { ok: false, error: 'slot_taken' };
    }
    throw error;
  }
}

export type CancelResult =
  | { ok: true; status: 'cancelled' | 'already_cancelled'; booking: Booking }
  | { ok: false; error: 'not_found' | 'too_late'; booking?: Booking };

export function cancelBookingByToken(
  db: Db,
  input: { shopId: number; token: string },
  options: BookingOptions & { by?: 'client' | 'barber'; cutoffMinutes?: number } = {},
): CancelResult {
  const ctx = shopContext(db as DbExecutor, input.shopId, options);
  const result = db.transaction(
    (tx) => {
      const booking = tx
        .select()
        .from(bookings)
        .where(and(eq(bookings.shopId, input.shopId), eq(bookings.cancelToken, input.token)))
        .get();
      if (!booking) return { ok: false as const, error: 'not_found' as const };
      if (booking.status === 'cancelled') {
        return { ok: true as const, status: 'already_cancelled' as const, booking };
      }
      const cutoff = options.cutoffMinutes ?? getSettings(tx, input.shopId).cancelCutoffMinutes;
      const isTooLate =
        options.by !== 'barber' &&
        new Date(booking.startAt).getTime() - ctx.now.getTime() < cutoff * 60_000;
      if (isTooLate) return { ok: false as const, error: 'too_late' as const, booking };

      const updated = tx
        .update(bookings)
        .set({ status: 'cancelled', cancelledAt: ctx.now.toISOString() })
        .where(and(eq(bookings.shopId, input.shopId), eq(bookings.id, booking.id)))
        .returning()
        .get();
      return { ok: true as const, status: 'cancelled' as const, booking: updated };
    },
    { behavior: 'immediate' },
  );
  if (result.ok && result.status === 'cancelled') {
    logger.info(
      { shopId: input.shopId, bookingId: result.booking.id, by: options.by ?? 'client' },
      'booking cancelled',
    );
  }
  return result;
}

export type MoveResult =
  | { ok: true; booking: Booking }
  | { ok: false; error: 'not_found' | 'invalid_start' | 'slot_taken' | 'cancelled' };

export function moveBooking(
  db: Db,
  input: { shopId: number; bookingId: string; startAt: string },
  options: BookingOptions = {},
): MoveResult {
  const ctx = shopContext(db as DbExecutor, input.shopId, options);
  void ctx;
  const start = new Date(input.startAt);
  if (Number.isNaN(start.getTime())) return { ok: false, error: 'invalid_start' };
  const startIso = start.toISOString();

  return db.transaction(
    (tx) => {
      const booking = tx
        .select()
        .from(bookings)
        .where(and(eq(bookings.shopId, input.shopId), eq(bookings.id, input.bookingId)))
        .get();
      if (!booking) return { ok: false as const, error: 'not_found' as const };
      if (booking.status !== 'confirmed')
        return { ok: false as const, error: 'cancelled' as const };
      const service = getService(tx, input.shopId, booking.serviceId);
      const duration = service?.minutes ?? 30;
      const endIso = addMinutesIso(startIso, duration);
      const settings = getSettings(tx, input.shopId);
      if (findOverlap(tx, input.shopId, startIso, endIso, settings.bufferMinutes, booking.id)) {
        logger.info(
          { shopId: input.shopId, bookingId: booking.id, reason: 'slot_taken' },
          'booking conflict',
        );
        return { ok: false as const, error: 'slot_taken' as const };
      }

      const updated = tx
        .update(bookings)
        .set({ startAt: startIso, endAt: endIso })
        .where(and(eq(bookings.shopId, input.shopId), eq(bookings.id, booking.id)))
        .returning()
        .get();

      return { ok: true as const, booking: updated };
    },
    { behavior: 'immediate' },
  );
}

export function getBookingByToken(
  db: DbExecutor,
  shopId: number,
  token: string,
): Booking | undefined {
  return db
    .select()
    .from(bookings)
    .where(and(eq(bookings.shopId, shopId), eq(bookings.cancelToken, token)))
    .get();
}

export function getBookingById(db: DbExecutor, shopId: number, id: string): Booking | undefined {
  return db
    .select()
    .from(bookings)
    .where(and(eq(bookings.shopId, shopId), eq(bookings.id, id)))
    .get();
}

export function listBookingsForDate(
  db: DbExecutor,
  shopId: number,
  date: string,
  timeZone: string,
  options: { includeCancelled?: boolean } = {},
): Booking[] {
  if (!isValidDate(date)) return [];
  const startIso = new Date(startOfDateUtc(date, timeZone)).toISOString();
  const endIso = new Date(startOfDateUtc(addDays(date, 1), timeZone)).toISOString();
  const conditions = [
    eq(bookings.shopId, shopId),
    gte(bookings.startAt, startIso),
    lt(bookings.startAt, endIso),
  ];
  if (!options.includeCancelled) conditions.push(eq(bookings.status, 'confirmed'));
  return db
    .select()
    .from(bookings)
    .where(and(...conditions))
    .orderBy(asc(bookings.startAt))
    .all();
}

export function listUpcomingBookings(
  db: DbExecutor,
  shopId: number,
  now: Date,
  limit = 50,
): Booking[] {
  return db
    .select()
    .from(bookings)
    .where(
      and(
        eq(bookings.shopId, shopId),
        eq(bookings.status, 'confirmed'),
        gte(bookings.startAt, now.toISOString()),
      ),
    )
    .orderBy(asc(bookings.startAt))
    .limit(limit)
    .all();
}
