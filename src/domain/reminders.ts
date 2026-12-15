import { and, asc, eq, lte } from 'drizzle-orm';
import { bookings, reminders } from '@/db/schema';
import { getConfig } from '@/lib/config';
import type { DbExecutor } from '@/lib/db';
import type { FetchLike } from '@/lib/fetch';
import { describeError, logger, maskPhone } from '@/lib/log';
import { formatDateInZone, formatTimeInZone } from '@/lib/time';
import { sendWhatsAppTemplate } from '@/lib/whatsapp';
import { startLoop, type WorkerHandle } from '@/lib/worker';
import { getService } from './schedule';

export const MAX_REMINDER_ATTEMPTS = 5;

/** 2 min, 4 min, 8 min, 16 min, then capped at 6h. */
export function reminderBackoffMs(attempt: number): number {
  return Math.min(2 ** attempt * 60_000, 6 * 3_600_000);
}

export type ReminderOutcome = 'sent' | 'retry' | 'failed' | 'cancelled' | 'skipped';

export async function sendReminder(
  db: DbExecutor,
  reminderId: string,
  options: { now?: Date; fetchImpl?: FetchLike } = {},
): Promise<ReminderOutcome> {
  const now = options.now ?? new Date();
  const fetchImpl = options.fetchImpl ?? fetch;
  const config = getConfig();
  if (config.whatsapp.mode !== 'cloud') return 'skipped';

  const row = db
    .select({ reminder: reminders, booking: bookings })
    .from(reminders)
    .innerJoin(bookings, eq(reminders.bookingId, bookings.id))
    .where(eq(reminders.id, reminderId))
    .get();
  if (row?.reminder.status !== 'pending') return 'skipped';
  const { reminder, booking } = row;

  if (booking.status !== 'confirmed' || new Date(booking.startAt).getTime() <= now.getTime()) {
    db.update(reminders).set({ status: 'cancelled' }).where(eq(reminders.id, reminderId)).run();
    logger.info({ reminderId, bookingId: booking.id, outcome: 'cancelled' }, 'whatsapp reminder');
    return 'cancelled';
  }

  const service = getService(db, booking.serviceId);
  const serviceName = service
    ? config.whatsapp.templateLang.startsWith('ar')
      ? service.nameAr
      : service.nameFr
    : '';
  try {
    await sendWhatsAppTemplate(
      config,
      {
        to: booking.clientPhone,
        templateName: config.whatsapp.templateName,
        language: config.whatsapp.templateLang,
        parameters: [
          booking.clientName,
          serviceName,
          formatDateInZone(booking.startAt, config.shopTimezone),
          formatTimeInZone(booking.startAt, config.shopTimezone),
          config.shopName,
        ],
      },
      fetchImpl,
    );
    db.update(reminders)
      .set({ status: 'sent', sentAt: now.toISOString(), lastError: null })
      .where(eq(reminders.id, reminderId))
      .run();
    logger.info(
      {
        reminderId,
        bookingId: booking.id,
        outcome: 'sent',
        phone: maskPhone(booking.clientPhone),
      },
      'whatsapp reminder',
    );
    return 'sent';
  } catch (error) {
    const attempts = reminder.attempts + 1;
    const terminal = attempts >= MAX_REMINDER_ATTEMPTS;
    const { message } = describeError(error);
    db.update(reminders)
      .set({
        attempts,
        status: terminal ? 'failed' : 'pending',
        nextAttemptAt: new Date(now.getTime() + reminderBackoffMs(attempts)).toISOString(),
        lastError: message.slice(0, 500),
      })
      .where(eq(reminders.id, reminderId))
      .run();
    logger.warn(
      {
        reminderId,
        bookingId: booking.id,
        attempts,
        outcome: terminal ? 'failed' : 'retry',
        ...describeError(error),
      },
      'whatsapp reminder attempt failed',
    );
    return terminal ? 'failed' : 'retry';
  }
}

export async function processReminderQueue(
  db: DbExecutor,
  options: { now?: Date; fetchImpl?: FetchLike; limit?: number } = {},
): Promise<ReminderOutcome[]> {
  const now = options.now ?? new Date();
  const due = db
    .select({ id: reminders.id })
    .from(reminders)
    .where(and(eq(reminders.status, 'pending'), lte(reminders.nextAttemptAt, now.toISOString())))
    .orderBy(asc(reminders.nextAttemptAt))
    .limit(options.limit ?? 10)
    .all();
  const outcomes: ReminderOutcome[] = [];
  for (const reminder of due) {
    outcomes.push(await sendReminder(db, reminder.id, { now, fetchImpl: options.fetchImpl }));
  }
  return outcomes;
}

export function startReminderWorker(intervalMs = 30_000): WorkerHandle {
  return startLoop('reminders', intervalMs, async () => {
    const { getDb } = await import('@/lib/db');
    await processReminderQueue(getDb());
  });
}
