import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bookings, reminders } from '@/db/schema';
import {
  cancelBookingByToken,
  createBooking,
  getBookingById,
  listReminderIssues,
} from '@/domain/bookings';
import {
  MAX_REMINDER_ATTEMPTS,
  processReminderQueue,
  reminderBackoffMs,
  sendReminder,
} from '@/domain/reminders';
import { resetConfigForTests } from '@/lib/config';
import type { FetchLike } from '@/lib/fetch';
import { createTestDb } from '../helpers/db';

const NOW = new Date('2026-06-15T08:00:00.000Z');

type Call = { url: string; body: string; authorization: string | null };

function whatsappFetch(calls: Call[], fail = false): FetchLike {
  return async (input, init) => {
    calls.push({
      url: String(input),
      body: String(init?.body ?? ''),
      authorization: new Headers(init?.headers).get('authorization'),
    });
    if (fail) return new Response('boom', { status: 500 });
    return Response.json({ messages: [{ id: 'wamid.1' }] });
  };
}

let handle: ReturnType<typeof createTestDb>;

beforeEach(() => {
  handle = createTestDb();
  process.env.WHATSAPP_TOKEN = 'wa-token';
  process.env.WHATSAPP_PHONE_NUMBER_ID = 'phone-id';
  process.env.WHATSAPP_TEMPLATE_NAME = 'appointment_reminder';
  process.env.WHATSAPP_TEMPLATE_LANG = 'fr';
  process.env.WHATSAPP_APP_SECRET = 'app-secret';
  process.env.WHATSAPP_VERIFY_TOKEN = 'verify-token';
  resetConfigForTests();
});

afterEach(() => {
  handle.sqlite.close();
  for (const key of [
    'WHATSAPP_TOKEN',
    'WHATSAPP_PHONE_NUMBER_ID',
    'WHATSAPP_TEMPLATE_NAME',
    'WHATSAPP_TEMPLATE_LANG',
    'WHATSAPP_APP_SECRET',
    'WHATSAPP_VERIFY_TOKEN',
  ]) {
    delete process.env[key];
  }
  resetConfigForTests();
});

function createConsenting(startAt = '2026-06-16T10:00:00.000Z') {
  const result = createBooking(
    handle.db,
    {
      serviceId: 1,
      startAt,
      clientName: 'Client Rappel',
      clientPhone: '+21612345678',
      consent: true,
      via: 'client',
    },
    {
      now: NOW,
      timeZone: 'Africa/Tunis',
      callingCode: '+216',
      reminderEnabled: true,
      calendarEnabled: false,
    },
  );
  if (!result.ok) throw new Error(result.error);
  return result.booking;
}

function onlyReminder() {
  const rows = handle.db.select().from(reminders).all();
  expect(rows).toHaveLength(1);
  const row = rows[0];
  if (!row) throw new Error('missing reminder');
  return row;
}

describe('G5: one reminder at start minus 24h, restart-safe', () => {
  it('creates exactly one reminder at start-24h and sends it once', async () => {
    const booking = createConsenting();
    const reminder = onlyReminder();
    const expected = new Date(new Date(booking.startAt).getTime() - 86_400_000);
    expect(reminder.sendAt).toBe(expected.toISOString());
    expect(Math.abs(new Date(reminder.sendAt).getTime() - expected.getTime())).toBeLessThanOrEqual(
      60_000,
    );

    const calls: Call[] = [];
    const outcomes = await processReminderQueue(handle.db, {
      now: new Date(reminder.sendAt),
      fetchImpl: whatsappFetch(calls),
    });
    expect(outcomes).toEqual(['sent']);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toContain('graph.facebook.com/v25.0/phone-id/messages');
    expect(calls[0]?.authorization).toBe('Bearer wa-token');
    const body = JSON.parse(calls[0]?.body ?? '{}') as {
      template: { name: string; components: Array<{ parameters: Array<{ text: string }> }> };
    };
    expect(body.template.name).toBe('appointment_reminder');
    expect(body.template.components[0]?.parameters[0]?.text).toBe('Client Rappel');

    const afterRestart = await processReminderQueue(handle.db, {
      now: new Date(reminder.sendAt),
      fetchImpl: whatsappFetch(calls),
    });
    expect(afterRestart).toEqual([]);
    expect(calls).toHaveLength(1);
    expect(onlyReminder().status).toBe('sent');
  });

  it('does not drop or duplicate a reminder when the process restarts mid-retry', async () => {
    createConsenting('2026-06-16T11:00:00.000Z');
    const reminder = onlyReminder();
    const calls: Call[] = [];

    await processReminderQueue(handle.db, {
      now: new Date(reminder.nextAttemptAt),
      fetchImpl: whatsappFetch(calls, true),
    });
    const retried = onlyReminder();
    expect(retried.status).toBe('pending');
    expect(retried.attempts).toBe(1);

    const outcomes = await processReminderQueue(handle.db, {
      now: new Date(retried.nextAttemptAt),
      fetchImpl: whatsappFetch(calls),
    });
    expect(outcomes).toEqual(['sent']);
    expect(onlyReminder().status).toBe('sent');
    expect(handle.db.select().from(reminders).all()).toHaveLength(1);
  });

  it('creates no reminder without consent or in manual mode', () => {
    const noConsent = createBooking(
      handle.db,
      {
        serviceId: 1,
        startAt: '2026-06-16T10:00:00.000Z',
        clientName: 'Sans Consentement',
        clientPhone: '+21612345678',
        consent: false,
        via: 'client',
      },
      { now: NOW, reminderEnabled: true },
    );
    expect(noConsent.ok).toBe(true);
    expect(handle.db.select().from(reminders).all()).toHaveLength(0);

    delete process.env.WHATSAPP_TOKEN;
    delete process.env.WHATSAPP_PHONE_NUMBER_ID;
    resetConfigForTests();
    const manual = createBooking(
      handle.db,
      {
        serviceId: 1,
        startAt: '2026-06-16T11:00:00.000Z',
        clientName: 'Mode Manuel',
        clientPhone: '+21612345678',
        consent: true,
        via: 'client',
      },
      { now: NOW },
    );
    expect(manual.ok).toBe(true);
    expect(handle.db.select().from(reminders).all()).toHaveLength(0);
  });

  it('never sends a reminder after the booking was cancelled or started', async () => {
    const booking = createConsenting();
    cancelBookingByToken(handle.db, booking.token, { by: 'barber', now: NOW });
    const calls: Call[] = [];
    expect(
      await processReminderQueue(handle.db, {
        now: new Date(booking.startAt),
        fetchImpl: whatsappFetch(calls),
      }),
    ).toEqual([]);
    expect(calls).toHaveLength(0);

    const past = createBooking(
      handle.db,
      {
        serviceId: 1,
        startAt: '2026-06-14T10:00:00.000Z',
        clientName: 'Passé',
        clientPhone: '+21699999999',
        consent: true,
        via: 'barber',
      },
      { now: NOW, reminderEnabled: true },
    );
    expect(past.ok).toBe(true);
    const outcomes = await processReminderQueue(handle.db, {
      now: NOW,
      fetchImpl: whatsappFetch(calls),
    });
    expect(outcomes).toEqual(['cancelled']);
    expect(calls).toHaveLength(0);
  });
});

describe('G6: WhatsApp failures retry with backoff, then surface', () => {
  it('retries with exponential backoff, marks failed and lists it for the barber', async () => {
    const booking = createConsenting();
    const calls: Call[] = [];
    let reminder = onlyReminder();
    let now = new Date(reminder.nextAttemptAt);

    for (let attempt = 1; attempt <= MAX_REMINDER_ATTEMPTS; attempt += 1) {
      const outcomes = await processReminderQueue(handle.db, {
        now,
        fetchImpl: whatsappFetch(calls, true),
      });
      expect(outcomes).toEqual([attempt === MAX_REMINDER_ATTEMPTS ? 'failed' : 'retry']);
      reminder = onlyReminder();
      expect(reminder.attempts).toBe(attempt);
      if (attempt < MAX_REMINDER_ATTEMPTS) {
        expect(reminder.status).toBe('pending');
        expect(reminder.nextAttemptAt).toBe(
          new Date(now.getTime() + reminderBackoffMs(attempt)).toISOString(),
        );
      }
      now = new Date(reminder.nextAttemptAt);
    }

    expect(reminder.status).toBe('failed');
    expect(reminder.lastError).toContain('500');
    expect(listReminderIssues(handle.db, NOW).map((issue) => issue.booking.id)).toContain(
      booking.id,
    );
    expect(getBookingById(handle.db, booking.id)?.status).toBe('confirmed');
    expect(reminderBackoffMs(5)).toBe(32 * 60_000);
  });

  it('keeps the booking intact when the send throws', async () => {
    const booking = createConsenting();
    const throwing: FetchLike = async () => {
      throw new Error('network down');
    };
    const outcomes = await processReminderQueue(handle.db, {
      now: new Date(onlyReminder().nextAttemptAt),
      fetchImpl: throwing,
    });
    expect(outcomes).toEqual(['retry']);
    expect(getBookingById(handle.db, booking.id)?.status).toBe('confirmed');
    expect(handle.db.select().from(bookings).all()).toHaveLength(1);
  });

  it('skips unknown, already-sent and unconfigured reminders', async () => {
    const calls: Call[] = [];
    expect(
      await sendReminder(handle.db, 'missing', { now: NOW, fetchImpl: whatsappFetch(calls) }),
    ).toBe('skipped');

    createConsenting();
    const reminder = onlyReminder();
    await processReminderQueue(handle.db, {
      now: new Date(reminder.nextAttemptAt),
      fetchImpl: whatsappFetch(calls),
    });
    expect(
      await sendReminder(handle.db, reminder.id, { now: NOW, fetchImpl: whatsappFetch(calls) }),
    ).toBe('skipped');

    delete process.env.WHATSAPP_TOKEN;
    delete process.env.WHATSAPP_PHONE_NUMBER_ID;
    resetConfigForTests();
    expect(
      await sendReminder(handle.db, reminder.id, { now: NOW, fetchImpl: whatsappFetch(calls) }),
    ).toBe('skipped');
  });

  it('cancels a due reminder whose booking is no longer confirmed', async () => {
    const booking = createConsenting();
    cancelBookingByToken(handle.db, booking.token, { by: 'barber', now: NOW });
    handle.db.update(reminders).set({ status: 'pending' }).run();
    const calls: Call[] = [];
    const outcomes = await processReminderQueue(handle.db, {
      now: new Date(booking.startAt),
      fetchImpl: whatsappFetch(calls),
    });
    expect(outcomes).toEqual(['cancelled']);
    expect(calls).toHaveLength(0);
  });

  it('uses the Arabic service name for an Arabic template', async () => {
    process.env.WHATSAPP_TEMPLATE_LANG = 'ar';
    resetConfigForTests();
    createConsenting();
    const reminder = onlyReminder();
    const calls: Call[] = [];
    await processReminderQueue(handle.db, {
      now: new Date(reminder.nextAttemptAt),
      fetchImpl: whatsappFetch(calls),
    });
    const body = JSON.parse(calls[0]?.body ?? '{}') as {
      template: {
        language: { code: string };
        components: Array<{ parameters: Array<{ text: string }> }>;
      };
    };
    expect(body.template.language.code).toBe('ar');
    expect(body.template.components[0]?.parameters[1]?.text).toBe('حلاقة رجالية');
  });
});
