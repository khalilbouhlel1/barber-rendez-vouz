import { describe, expect, it } from 'vitest';
import { getAccessToken, resetCalendarTokenCache } from '@/domain/calendar';
import { getConfig, resetConfigForTests } from '@/lib/config';

const hasCredentials = Boolean(
  process.env.GOOGLE_SERVICE_ACCOUNT_JSON && process.env.GOOGLE_CALENDAR_ID,
);

describe.skipIf(!hasCredentials)('Google Calendar live smoke test', () => {
  it('creates, patches and deletes a real event', async () => {
    resetConfigForTests();
    resetCalendarTokenCache();
    const config = getConfig();
    if (!config.google) throw new Error('Google is not configured');
    const token = await getAccessToken();
    const base = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(config.google.calendarId)}/events`;
    const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
    const start = new Date(Date.now() + 86_400_000);
    const end = new Date(start.getTime() + 30 * 60_000);

    const created = await fetch(base, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        summary: 'Smoke test',
        start: { dateTime: start.toISOString() },
        end: { dateTime: end.toISOString() },
      }),
    });
    if (!created.ok) {
      const body = await created.text();
      throw new Error(`Calendar insert failed: HTTP ${created.status} ${body.slice(0, 600)}`);
    }
    const event = (await created.json()) as { id: string };
    expect(event.id).toBeTruthy();

    const patched = await fetch(`${base}/${event.id}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ summary: 'Smoke test updated' }),
    });
    expect(patched.ok).toBe(true);

    const deleted = await fetch(`${base}/${event.id}`, { method: 'DELETE', headers });
    expect([200, 204]).toContain(deleted.status);
  });
});
