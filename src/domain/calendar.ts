import { createSign } from 'node:crypto';
import { and, asc, eq, gte, lte } from 'drizzle-orm';
import type { Booking } from '@/db/schema';
import { bookings } from '@/db/schema';
import { getConfig } from '@/lib/config';
import type { DbExecutor } from '@/lib/db';
import { describeError, logger } from '@/lib/log';
import { startLoop, type WorkerHandle } from '@/lib/worker';
import { getService } from './schedule';

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const CALENDAR_BASE = 'https://www.googleapis.com/calendar/v3';
const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar';
export const MAX_SYNC_ATTEMPTS = 5;

type ServiceAccount = { clientEmail: string; privateKey: string };

function base64url(value: string | Buffer): string {
  return Buffer.from(value).toString('base64url');
}

export function createServiceAccountJwt(
  credentials: ServiceAccount,
  nowMs: number = Date.now(),
): string {
  const issuedAt = Math.floor(nowMs / 1000) - 30;
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64url(
    JSON.stringify({
      iss: credentials.clientEmail,
      scope: CALENDAR_SCOPE,
      aud: TOKEN_URL,
      iat: issuedAt,
      exp: issuedAt + 3600,
    }),
  );
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${payload}`);
  const signature = signer.sign(credentials.privateKey, 'base64url');
  return `${header}.${payload}.${signature}`;
}

function serviceAccount(): ServiceAccount {
  const google = getConfig().google;
  if (!google) throw new Error('Google Calendar is not configured');
  const parsed = JSON.parse(google.serviceAccountJson) as {
    client_email?: string;
    private_key?: string;
  };
  if (!parsed.client_email || !parsed.private_key) {
    throw new Error('Google service account JSON is missing client_email or private_key');
  }
  return { clientEmail: parsed.client_email, privateKey: parsed.private_key };
}

let tokenCache: { token: string; expiresAt: number } | null = null;

export function resetCalendarTokenCache(): void {
  tokenCache = null;
}

export async function getAccessToken(
  fetchImpl: FetchLike = fetch,
  nowMs: number = Date.now(),
): Promise<string> {
  if (tokenCache && tokenCache.expiresAt > nowMs + 60_000) return tokenCache.token;
  const assertion = createServiceAccountJwt(serviceAccount(), nowMs);
  const response = await fetchImpl(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
  });
  if (!response.ok) throw new Error(`Google token request failed with ${response.status}`);
  const data = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) throw new Error('Google token response is missing access_token');
  tokenCache = {
    token: data.access_token,
    expiresAt: nowMs + (data.expires_in ?? 3600) * 1000,
  };
  return data.access_token;
}

export function calendarEventBody(booking: Booking, serviceName: string, timeZone: string) {
  return {
    summary: `${serviceName} - ${booking.clientName}`,
    description: `Service : ${serviceName}\nClient : ${booking.clientName}\nTéléphone : ${booking.clientPhone}`,
    start: { dateTime: booking.startAt, timeZone },
    end: { dateTime: booking.endAt, timeZone },
  };
}

async function calendarRequest(
  fetchImpl: FetchLike,
  token: string,
  path: string,
  init: RequestInit,
): Promise<Response> {
  const response = await fetchImpl(`${CALENDAR_BASE}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
  });
  if (!response.ok) {
    throw new Error(`Google Calendar ${init.method ?? 'GET'} failed with ${response.status}`);
  }
  return response;
}

export type CalendarSyncOutcome = 'synced' | 'deleted' | 'skipped' | 'retry' | 'failed';

export function backoffMs(attempt: number): number {
  return Math.min(2 ** attempt * 15_000, 3_600_000);
}

export async function syncBooking(
  db: DbExecutor,
  bookingId: string,
  options: { now?: Date; fetchImpl?: FetchLike } = {},
): Promise<CalendarSyncOutcome> {
  const now = options.now ?? new Date();
  const fetchImpl = options.fetchImpl ?? fetch;
  const config = getConfig();
  const booking = db.select().from(bookings).where(eq(bookings.id, bookingId)).get();
  if (!booking) return 'skipped';

  if (!config.google) {
    db.update(bookings)
      .set({ syncStatus: 'skipped', syncNextAt: null })
      .where(eq(bookings.id, bookingId))
      .run();
    return 'skipped';
  }

  try {
    const token = await getAccessToken(fetchImpl, now.getTime());
    const calendarId = encodeURIComponent(config.google.calendarId);

    if (booking.status === 'cancelled') {
      if (booking.googleEventId) {
        const response = await fetchImpl(
          `${CALENDAR_BASE}/calendars/${calendarId}/events/${encodeURIComponent(booking.googleEventId)}`,
          { method: 'DELETE', headers: { authorization: `Bearer ${token}` } },
        );
        if (!response.ok && response.status !== 404 && response.status !== 410) {
          throw new Error(`Google Calendar DELETE failed with ${response.status}`);
        }
      }
      db.update(bookings)
        .set({ syncStatus: 'deleted', syncAttempts: 0, syncNextAt: null, syncError: null })
        .where(eq(bookings.id, bookingId))
        .run();
      logger.info({ bookingId, outcome: 'deleted' }, 'calendar sync');
      return 'deleted';
    }

    const service = getService(db, booking.serviceId);
    const body = calendarEventBody(booking, service?.nameFr ?? '', config.shopTimezone);

    if (booking.googleEventId) {
      await calendarRequest(
        fetchImpl,
        token,
        `/calendars/${calendarId}/events/${encodeURIComponent(booking.googleEventId)}`,
        { method: 'PATCH', body: JSON.stringify(body) },
      );
      db.update(bookings)
        .set({ syncStatus: 'synced', syncAttempts: 0, syncNextAt: null, syncError: null })
        .where(eq(bookings.id, bookingId))
        .run();
      logger.info(
        { bookingId, eventId: booking.googleEventId, outcome: 'patched' },
        'calendar sync',
      );
      return 'synced';
    }

    const response = await calendarRequest(fetchImpl, token, `/calendars/${calendarId}/events`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    const event = (await response.json()) as { id?: string };
    if (!event.id) throw new Error('Google Calendar insert response is missing id');
    db.update(bookings)
      .set({
        googleEventId: event.id,
        syncStatus: 'synced',
        syncAttempts: 0,
        syncNextAt: null,
        syncError: null,
      })
      .where(eq(bookings.id, bookingId))
      .run();
    logger.info({ bookingId, eventId: event.id, outcome: 'inserted' }, 'calendar sync');
    return 'synced';
  } catch (error) {
    const attempts = booking.syncAttempts + 1;
    const terminal = attempts >= MAX_SYNC_ATTEMPTS;
    const { message } = describeError(error);
    db.update(bookings)
      .set({
        syncAttempts: attempts,
        syncStatus: terminal ? 'failed' : 'pending',
        syncNextAt: new Date(now.getTime() + backoffMs(attempts)).toISOString(),
        syncError: message.slice(0, 500),
      })
      .where(eq(bookings.id, bookingId))
      .run();
    logger.warn(
      { bookingId, attempts, outcome: terminal ? 'failed' : 'retry', ...describeError(error) },
      'calendar sync attempt failed',
    );
    return terminal ? 'failed' : 'retry';
  }
}

export async function processCalendarQueue(
  db: DbExecutor,
  options: { now?: Date; fetchImpl?: FetchLike; limit?: number } = {},
): Promise<CalendarSyncOutcome[]> {
  const now = options.now ?? new Date();
  const due = db
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(eq(bookings.syncStatus, 'pending'), lte(bookings.syncNextAt, now.toISOString())))
    .limit(options.limit ?? 10)
    .all();
  const outcomes: CalendarSyncOutcome[] = [];
  for (const row of due) {
    outcomes.push(await syncBooking(db, row.id, { now, fetchImpl: options.fetchImpl }));
  }
  return outcomes;
}

export function listCalendarIssues(db: DbExecutor, now: Date): Booking[] {
  return db
    .select()
    .from(bookings)
    .where(and(eq(bookings.syncStatus, 'failed'), gte(bookings.startAt, now.toISOString())))
    .orderBy(asc(bookings.startAt))
    .all();
}

export function startCalendarWorker(intervalMs = 20_000): WorkerHandle {
  return startLoop('calendar', intervalMs, async () => {
    const { getDb } = await import('@/lib/db');
    await processCalendarQueue(getDb());
  });
}
