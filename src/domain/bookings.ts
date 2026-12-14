import { randomBytes, randomUUID } from 'node:crypto';
import { and, asc, eq, gt, gte, lt, ne } from 'drizzle-orm';
import type { Booking, Reminder } from '@/db/schema';
import { bookings, reminders } from '@/db/schema';
import type { Config } from '@/lib/config';
import { getConfig } from '@/lib/config';
import type { Db, DbExecutor } from '@/lib/db';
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
import { getClosureForDate, getHoursForWeekday, getService, getSettings } from './schedule';

export type Slot = { startAt: string; endAt: string; label: string };

export type BookingOptions = {
  now?: Date;
  timeZone?: string;
  callingCode?: string;
  reminderEnabled?: boolean;
  calendarEnabled?: boolean;
};

type BookingContext = {
  now: Date;
  timeZone: string;
  callingCode: string;
  reminderEnabled: boolean;
  calendarEnabled: boolean;
};

function context(options: BookingOptions = {}): BookingContext {
  let config: Config | null = null;
  const cfg = (): Config => (config ??= getConfig());
  return {
    now: options.now ?? new Date(),
    timeZone: options.timeZone ?? cfg().shopTimezone,
    callingCode: options.callingCode ?? cfg().shopCountryCallingCode,
    reminderEnabled: options.reminderEnabled ?? cfg().whatsapp.mode === 'cloud',
    calendarEnabled: options.calendarEnabled ?? cfg().google !== null,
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
  startIso: string,
  endIso: string,
  bufferMinutes: number,
  excludeId?: string,
): Booking | undefined {
  const conditions = [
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
  input: { serviceId: number; date: string; now?: Date; timeZone?: string },
): Slot[] {
  const ctx = context({ now: input.now, timeZone: input.timeZone });
  if (!isValidDate(input.date)) return [];
  const service = getService(db, input.serviceId);
  if (!service?.active) return [];
  const dayHours = getHoursForWeekday(db, weekdayOfDate(input.date));
  if (!dayHours) return [];
  if (getClosureForDate(db, input.date)) return [];

  const settings = getSettings(db);
  const open = zonedTimeToUtc(input.date, dayHours.open, ctx.timeZone);
  const close = zonedTimeToUtc(input.date, dayHours.close, ctx.timeZone);
  if (!open.valid || !close.valid) return [];

  const durationMs = service.minutes * 60_000;
  const bufferMs = settings.bufferMinutes * 60_000;
  const minStart = ctx.now.getTime() + settings.minNoticeMinutes * 60_000;
  const maxStart = ctx.now.getTime() + settings.horizonDays * 86_400_000;

  const sameDayBookings = db
    .select()
    .from(bookings)
    .where(
      and(
        eq(bookings.status, 'confirmed'),
        lt(bookings.startAt, new Date(close.epochMs + durationMs + bufferMs).toISOString()),
        gt(bookings.endAt, new Date(open.epochMs - bufferMs).toISOString()),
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
  input: { serviceId: number; startAt: string; now?: Date; timeZone?: string },
): boolean {
  const start = new Date(input.startAt);
  if (Number.isNaN(start.getTime())) return false;
  const timeZone = input.timeZone ?? getConfig().shopTimezone;
  const date = formatDateInZone(start, timeZone);
  const slots = getAvailableSlots(db, {
    serviceId: input.serviceId,
    date,
    now: input.now,
    timeZone,
  });
  return slots.some((slot) => slot.startAt === start.toISOString());
}

export type CreateBookingInput = {
  serviceId: number;
  startAt: string;
  clientName: string;
  clientPhone: string;
  consent: boolean;
  via: 'client' | 'barber';
};

export type CreateBookingError =
  | 'invalid_name'
  | 'invalid_phone'
  | 'invalid_start'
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
    (error.message.includes('bookings.start_at') || error.message.includes('bookings_active_start'))
  );
}

export function createBooking(
  db: Db,
  input: CreateBookingInput,
  options: BookingOptions = {},
): CreateBookingResult {
  const ctx = context(options);
  const name = cleanName(input.clientName);
  if (!name) return { ok: false, error: 'invalid_name' };
  const phone = normalizePhone(input.clientPhone, ctx.callingCode);
  if (!phone) return { ok: false, error: 'invalid_phone' };
  const start = new Date(input.startAt);
  if (Number.isNaN(start.getTime())) return { ok: false, error: 'invalid_start' };
  const startIso = start.toISOString();
  const nowIso = ctx.now.toISOString();

  try {
    return db.transaction(
      (tx) => {
        const service = getService(tx, input.serviceId);
        if (!service?.active) return { ok: false as const, error: 'service_not_found' as const };
        const endIso = addMinutesIso(startIso, service.minutes);
        const settings = getSettings(tx);

        if (findOverlap(tx, startIso, endIso, settings.bufferMinutes)) {
          return { ok: false as const, error: 'slot_taken' as const };
        }

        if (
          input.via === 'client' &&
          !isSlotOffered(tx, {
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
            serviceId: input.serviceId,
            startAt: startIso,
            endAt: endIso,
            clientName: name,
            clientPhone: phone,
            token: randomBytes(32).toString('base64url'),
            status: 'confirmed',
            createdVia: input.via,
            reminderOptIn: input.consent,
            syncStatus: ctx.calendarEnabled ? 'pending' : 'skipped',
            syncNextAt: ctx.calendarEnabled ? nowIso : null,
            createdAt: nowIso,
          })
          .returning()
          .get();

        if (input.consent && ctx.reminderEnabled) {
          const sendAt = new Date(new Date(startIso).getTime() - 24 * 3_600_000).toISOString();
          tx.insert(reminders)
            .values({
              id: randomUUID(),
              bookingId: booking.id,
              sendAt,
              nextAttemptAt: sendAt,
              status: 'pending',
            })
            .run();
        }

        return { ok: true as const, booking };
      },
      { behavior: 'immediate' },
    );
  } catch (error) {
    if (isStartAtUniqueViolation(error)) return { ok: false, error: 'slot_taken' };
    throw error;
  }
}

export type CancelResult =
  | { ok: true; status: 'cancelled' | 'already_cancelled'; booking: Booking }
  | { ok: false; error: 'not_found' | 'too_late'; booking?: Booking };

export function cancelBookingByToken(
  db: Db,
  token: string,
  options: BookingOptions & { by?: 'client' | 'barber'; cutoffMinutes?: number } = {},
): CancelResult {
  const ctx = context(options);
  return db.transaction(
    (tx) => {
      const booking = tx.select().from(bookings).where(eq(bookings.token, token)).get();
      if (!booking) return { ok: false as const, error: 'not_found' as const };
      if (booking.status === 'cancelled') {
        return { ok: true as const, status: 'already_cancelled' as const, booking };
      }
      const cutoff = options.cutoffMinutes ?? getSettings(tx).cancelCutoffMinutes;
      const isTooLate =
        options.by !== 'barber' &&
        new Date(booking.startAt).getTime() - ctx.now.getTime() < cutoff * 60_000;
      if (isTooLate) return { ok: false as const, error: 'too_late' as const, booking };

      const nowIso = ctx.now.toISOString();
      const syncStatus = booking.googleEventId
        ? 'pending'
        : booking.syncStatus === 'pending'
          ? 'skipped'
          : booking.syncStatus;
      const updated = tx
        .update(bookings)
        .set({
          status: 'cancelled',
          cancelledAt: nowIso,
          syncStatus,
          syncNextAt: booking.googleEventId ? nowIso : booking.syncNextAt,
        })
        .where(eq(bookings.id, booking.id))
        .returning()
        .get();
      tx.update(reminders)
        .set({ status: 'cancelled' })
        .where(eq(reminders.bookingId, booking.id))
        .run();
      return { ok: true as const, status: 'cancelled' as const, booking: updated };
    },
    { behavior: 'immediate' },
  );
}

export type MoveResult =
  | { ok: true; booking: Booking }
  | { ok: false; error: 'not_found' | 'invalid_start' | 'slot_taken' | 'cancelled' };

export function moveBooking(
  db: Db,
  input: { bookingId: string; startAt: string },
  options: BookingOptions = {},
): MoveResult {
  const ctx = context(options);
  const start = new Date(input.startAt);
  if (Number.isNaN(start.getTime())) return { ok: false, error: 'invalid_start' };
  const startIso = start.toISOString();

  return db.transaction(
    (tx) => {
      const booking = tx.select().from(bookings).where(eq(bookings.id, input.bookingId)).get();
      if (!booking) return { ok: false as const, error: 'not_found' as const };
      if (booking.status !== 'confirmed')
        return { ok: false as const, error: 'cancelled' as const };
      const service = getService(tx, booking.serviceId);
      const duration = service?.minutes ?? 30;
      const endIso = addMinutesIso(startIso, duration);
      const settings = getSettings(tx);
      if (findOverlap(tx, startIso, endIso, settings.bufferMinutes, booking.id)) {
        return { ok: false as const, error: 'slot_taken' as const };
      }

      const updated = tx
        .update(bookings)
        .set({
          startAt: startIso,
          endAt: endIso,
          syncStatus: ctx.calendarEnabled || booking.googleEventId ? 'pending' : 'skipped',
          syncNextAt: ctx.calendarEnabled || booking.googleEventId ? ctx.now.toISOString() : null,
        })
        .where(eq(bookings.id, booking.id))
        .returning()
        .get();

      const reminder = tx.select().from(reminders).where(eq(reminders.bookingId, booking.id)).get();
      if (reminder && reminder.status === 'pending') {
        const sendAt = new Date(new Date(startIso).getTime() - 24 * 3_600_000).toISOString();
        tx.update(reminders)
          .set({ sendAt, nextAttemptAt: sendAt })
          .where(eq(reminders.id, reminder.id))
          .run();
      }

      return { ok: true as const, booking: updated };
    },
    { behavior: 'immediate' },
  );
}

export function getBookingByToken(db: DbExecutor, token: string): Booking | undefined {
  return db.select().from(bookings).where(eq(bookings.token, token)).get();
}

export function getBookingById(db: DbExecutor, id: string): Booking | undefined {
  return db.select().from(bookings).where(eq(bookings.id, id)).get();
}

export function listBookingsForDate(
  db: DbExecutor,
  date: string,
  timeZone: string,
  options: { includeCancelled?: boolean } = {},
): Booking[] {
  if (!isValidDate(date)) return [];
  const startIso = new Date(startOfDateUtc(date, timeZone)).toISOString();
  const endIso = new Date(startOfDateUtc(addDays(date, 1), timeZone)).toISOString();
  const conditions = [gte(bookings.startAt, startIso), lt(bookings.startAt, endIso)];
  if (!options.includeCancelled) conditions.push(eq(bookings.status, 'confirmed'));
  return db
    .select()
    .from(bookings)
    .where(and(...conditions))
    .orderBy(asc(bookings.startAt))
    .all();
}

export function listUpcomingBookings(db: DbExecutor, now: Date, limit = 50): Booking[] {
  return db
    .select()
    .from(bookings)
    .where(and(eq(bookings.status, 'confirmed'), gte(bookings.startAt, now.toISOString())))
    .orderBy(asc(bookings.startAt))
    .limit(limit)
    .all();
}

export type ReminderIssue = { reminder: Reminder; booking: Booking };

export function listReminderIssues(db: DbExecutor, now: Date): ReminderIssue[] {
  return db
    .select({ reminder: reminders, booking: bookings })
    .from(reminders)
    .innerJoin(bookings, eq(reminders.bookingId, bookings.id))
    .where(and(eq(reminders.status, 'failed'), gte(bookings.startAt, now.toISOString())))
    .orderBy(asc(bookings.startAt))
    .all();
}
