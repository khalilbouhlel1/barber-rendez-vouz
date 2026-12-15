import { createVerify, generateKeyPairSync } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bookings } from '@/db/schema';
import {
  cancelBookingByToken,
  createBooking,
  getBookingById,
  moveBooking,
} from '@/domain/bookings';
import {
  createServiceAccountJwt,
  getAccessToken,
  listCalendarIssues,
  processCalendarQueue,
  resetCalendarTokenCache,
  syncBooking,
} from '@/domain/calendar';
import { resetConfigForTests } from '@/lib/config';
import type { FetchLike } from '@/lib/fetch';
import { createTestDb } from '../helpers/db';

const NOW = new Date('2026-06-15T08:00:00.000Z');
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const PRIVATE_PEM = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const PUBLIC_PEM = publicKey.export({ type: 'spki', format: 'pem' }).toString();
const CLIENT_EMAIL = 'svc@test.iam.gserviceaccount.com';

type Call = { url: string; method: string; body?: string };

function calendarFetch(calls: Call[], options: { failToken?: boolean } = {}): FetchLike {
  return async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    calls.push({ url, method, body: typeof init?.body === 'string' ? init.body : undefined });
    if (url === 'https://oauth2.googleapis.com/token') {
      if (options.failToken) throw new Error('network down');
      return Response.json({ access_token: 'token-1', expires_in: 3600 });
    }
    if (url.endsWith('/events') && method === 'POST') {
      return Response.json({ id: 'evt-1' });
    }
    if (url.includes('/events/evt-1') && method === 'PATCH') {
      return Response.json({ id: 'evt-1' });
    }
    if (url.includes('/events/evt-1') && method === 'DELETE') {
      return new Response(null, { status: 204 });
    }
    return new Response('unexpected', { status: 500 });
  };
}

let handle: ReturnType<typeof createTestDb>;

beforeEach(() => {
  handle = createTestDb();
  process.env.GOOGLE_SERVICE_ACCOUNT_JSON = JSON.stringify({
    client_email: CLIENT_EMAIL,
    private_key: PRIVATE_PEM,
  });
  process.env.GOOGLE_CALENDAR_ID = 'calendar@test';
  resetConfigForTests();
  resetCalendarTokenCache();
});

afterEach(() => {
  handle.sqlite.close();
  delete process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  delete process.env.GOOGLE_CALENDAR_ID;
  resetConfigForTests();
});

function createCalendarBooking(startAt = '2026-06-16T10:00:00.000Z') {
  const result = createBooking(
    handle.db,
    {
      serviceId: 1,
      startAt,
      clientName: 'Ali Calendar',
      clientPhone: '+21612345678',
      consent: false,
      via: 'client',
    },
    {
      now: NOW,
      timeZone: 'Africa/Tunis',
      callingCode: '+216',
      reminderEnabled: false,
      calendarEnabled: true,
    },
  );
  if (!result.ok) throw new Error(result.error);
  return result.booking;
}

describe('service-account auth', () => {
  it('signs a verifiable RS256 JWT with the calendar scope', () => {
    const jwt = createServiceAccountJwt(
      { clientEmail: CLIENT_EMAIL, privateKey: PRIVATE_PEM },
      NOW.getTime(),
    );
    const [header, payload, signature] = jwt.split('.');
    expect(header).toBeTruthy();
    expect(payload).toBeTruthy();
    expect(signature).toBeTruthy();
    const verifier = createVerify('RSA-SHA256');
    verifier.update(`${header}.${payload}`);
    expect(verifier.verify(PUBLIC_PEM, Buffer.from(signature ?? '', 'base64url'))).toBe(true);
    const claims = JSON.parse(Buffer.from(payload ?? '', 'base64url').toString()) as {
      iss: string;
      scope: string;
      aud: string;
    };
    expect(claims.iss).toBe(CLIENT_EMAIL);
    expect(claims.scope).toContain('/auth/calendar');
    expect(claims.aud).toBe('https://oauth2.googleapis.com/token');
  });

  it('caches the access token until it is about to expire', async () => {
    const calls: Call[] = [];
    const fetchImpl = calendarFetch(calls);
    expect(await getAccessToken(fetchImpl, NOW.getTime())).toBe('token-1');
    expect(await getAccessToken(fetchImpl, NOW.getTime() + 1000)).toBe('token-1');
    expect(calls.filter((call) => call.url.includes('oauth2'))).toHaveLength(1);
  });
});

describe('G8/G9: Google Calendar event lifecycle', () => {
  it('G8: a new booking creates exactly one event with service, name and phone', async () => {
    const booking = createCalendarBooking();
    const calls: Call[] = [];
    const outcome = await syncBooking(handle.db, booking.id, {
      now: NOW,
      fetchImpl: calendarFetch(calls),
    });
    expect(outcome).toBe('synced');

    const row = getBookingById(handle.db, booking.id);
    expect(row?.syncStatus).toBe('synced');
    expect(row?.googleEventId).toBe('evt-1');

    const inserts = calls.filter((call) => call.method === 'POST' && call.url.endsWith('/events'));
    expect(inserts).toHaveLength(1);
    const body = JSON.parse(inserts[0]?.body ?? '{}') as {
      summary: string;
      description: string;
      start: { dateTime: string };
    };
    expect(body.summary).toContain('Coupe homme');
    expect(body.summary).toContain('Ali Calendar');
    expect(body.description).toContain('+21612345678');
    expect(body.start.dateTime).toBe(booking.startAt);
  });

  it('G9: move patches and cancel deletes the same event, never duplicating it', async () => {
    const booking = createCalendarBooking();
    const calls: Call[] = [];
    const fetchImpl = calendarFetch(calls);
    await syncBooking(handle.db, booking.id, { now: NOW, fetchImpl });

    moveBooking(
      handle.db,
      { bookingId: booking.id, startAt: '2026-06-16T12:00:00.000Z' },
      { now: NOW, calendarEnabled: true },
    );
    expect(getBookingById(handle.db, booking.id)?.syncStatus).toBe('pending');
    await syncBooking(handle.db, booking.id, { now: NOW, fetchImpl });

    cancelBookingByToken(handle.db, booking.token, {
      by: 'barber',
      now: NOW,
      calendarEnabled: true,
    });
    await syncBooking(handle.db, booking.id, { now: NOW, fetchImpl });

    expect(
      calls.filter((call) => call.method === 'POST' && call.url.endsWith('/events')),
    ).toHaveLength(1);
    expect(calls.filter((call) => call.method === 'PATCH')).toHaveLength(1);
    const deletes = calls.filter((call) => call.method === 'DELETE');
    expect(deletes).toHaveLength(1);
    expect(deletes[0]?.url).toContain('/events/evt-1');
    expect(getBookingById(handle.db, booking.id)?.syncStatus).toBe('deleted');
  });
});

describe('G10: Google Calendar failures never block bookings', () => {
  it('retries with exponential backoff, then marks failed and lists it', async () => {
    const booking = createCalendarBooking();
    const failing: FetchLike = async () => {
      throw new Error('network down');
    };

    const first = await syncBooking(handle.db, booking.id, { now: NOW, fetchImpl: failing });
    expect(first).toBe('retry');
    let row = getBookingById(handle.db, booking.id);
    expect(row).toBeDefined();
    expect(row?.status).toBe('confirmed');
    expect(row?.syncStatus).toBe('pending');
    expect(row?.syncAttempts).toBe(1);
    expect(row?.syncNextAt).toBe(new Date(NOW.getTime() + 30_000).toISOString());
    expect(row?.syncError).toContain('network down');

    let now = NOW.getTime();
    for (let attempt = 2; attempt <= 5; attempt += 1) {
      now += 15_000 * 2 ** attempt;
      const outcome = await syncBooking(handle.db, booking.id, {
        now: new Date(now),
        fetchImpl: failing,
      });
      expect(outcome).toBe(attempt === 5 ? 'failed' : 'retry');
    }
    row = getBookingById(handle.db, booking.id);
    expect(row?.syncStatus).toBe('failed');
    expect(row?.syncAttempts).toBe(5);
    expect(listCalendarIssues(handle.db, NOW).map((item) => item.id)).toContain(booking.id);

    const calls: Call[] = [];
    const sync = await syncBooking(handle.db, booking.id, {
      now: new Date(now),
      fetchImpl: calendarFetch(calls),
    });
    expect(sync).toBe('synced');
  });

  it('processes only due queue entries', async () => {
    const due = createCalendarBooking();
    const later = createCalendarBooking('2026-06-16T11:00:00.000Z');
    handle.db
      .update(bookings)
      .set({ syncNextAt: new Date(NOW.getTime() + 3_600_000).toISOString() })
      .where(eq(bookings.id, later.id))
      .run();

    const calls: Call[] = [];
    await processCalendarQueue(handle.db, { now: NOW, fetchImpl: calendarFetch(calls) });
    expect(
      calls.filter((call) => call.method === 'POST' && call.url.endsWith('/events')),
    ).toHaveLength(1);
    expect(getBookingById(handle.db, due.id)?.syncStatus).toBe('synced');
    expect(getBookingById(handle.db, later.id)?.syncStatus).toBe('pending');
  });

  it('returns skipped for an unknown booking or an unconfigured calendar', async () => {
    expect(
      await syncBooking(handle.db, 'missing-booking', { now: NOW, fetchImpl: calendarFetch([]) }),
    ).toBe('skipped');

    delete process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
    delete process.env.GOOGLE_CALENDAR_ID;
    resetConfigForTests();
    const booking = createCalendarBooking();
    expect(await syncBooking(handle.db, booking.id, { now: NOW })).toBe('skipped');
    expect(getBookingById(handle.db, booking.id)?.syncStatus).toBe('skipped');
  });

  it('deletes a cancelled booking without an event and tolerates a missing remote event', async () => {
    const noEvent = createCalendarBooking();
    cancelBookingByToken(handle.db, noEvent.token, { by: 'barber', now: NOW });
    expect(
      await syncBooking(handle.db, noEvent.id, { now: NOW, fetchImpl: calendarFetch([]) }),
    ).toBe('deleted');

    const booking = createCalendarBooking('2026-06-16T12:00:00.000Z');
    await syncBooking(handle.db, booking.id, { now: NOW, fetchImpl: calendarFetch([]) });
    cancelBookingByToken(handle.db, booking.token, { by: 'barber', now: NOW });
    const fetch404: FetchLike = async (input, init) => {
      if (String(input).includes('oauth2')) {
        return Response.json({ access_token: 'token-1', expires_in: 3600 });
      }
      if (init?.method === 'DELETE') return new Response(null, { status: 404 });
      return new Response('unexpected', { status: 500 });
    };
    expect(await syncBooking(handle.db, booking.id, { now: NOW, fetchImpl: fetch404 })).toBe(
      'deleted',
    );
  });

  it('retries when deletion, token or event creation fails', async () => {
    const booking = createCalendarBooking();
    await syncBooking(handle.db, booking.id, { now: NOW, fetchImpl: calendarFetch([]) });
    cancelBookingByToken(handle.db, booking.token, { by: 'barber', now: NOW });
    const fetchDelete500: FetchLike = async (input, init) => {
      if (String(input).includes('oauth2')) {
        return Response.json({ access_token: 'token-1', expires_in: 3600 });
      }
      if (init?.method === 'DELETE') return new Response('boom', { status: 500 });
      return new Response('unexpected', { status: 500 });
    };
    expect(await syncBooking(handle.db, booking.id, { now: NOW, fetchImpl: fetchDelete500 })).toBe(
      'retry',
    );

    resetCalendarTokenCache();
    const tokenFailure: FetchLike = async () => new Response('nope', { status: 500 });
    const second = createCalendarBooking('2026-06-16T13:00:00.000Z');
    expect(await syncBooking(handle.db, second.id, { now: NOW, fetchImpl: tokenFailure })).toBe(
      'retry',
    );

    resetCalendarTokenCache();
    const noEventId: FetchLike = async (input) => {
      if (String(input).includes('oauth2')) {
        return Response.json({ access_token: 'token-1', expires_in: 3600 });
      }
      return Response.json({});
    };
    const third = createCalendarBooking('2026-06-16T14:00:00.000Z');
    expect(await syncBooking(handle.db, third.id, { now: NOW, fetchImpl: noEventId })).toBe(
      'retry',
    );
  });

  it('defaults the clock when no time is injected', async () => {
    const booking = createCalendarBooking();
    resetCalendarTokenCache();
    expect(await syncBooking(handle.db, booking.id, { fetchImpl: calendarFetch([]) })).toBe(
      'synced',
    );
  });
});
