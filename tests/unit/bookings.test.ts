import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bookings, reminders } from '@/db/schema';
import {
  cancelBookingByToken,
  createBooking,
  getAvailableSlots,
  getBookingById,
  getBookingByToken,
  listBookingsForDate,
  listReminderIssues,
  listUpcomingBookings,
  moveBooking,
} from '@/domain/bookings';
import { addClosure, setHours } from '@/domain/schedule';
import { createTestDb } from '../helpers/db';

const NOW = new Date('2026-06-15T08:00:00.000Z');
const TZ = 'Africa/Tunis';
const OPTIONS = {
  now: NOW,
  timeZone: TZ,
  callingCode: '+216',
  reminderEnabled: false,
  calendarEnabled: false,
};

let handle: ReturnType<typeof createTestDb>;

beforeEach(() => {
  handle = createTestDb();
});

afterEach(() => {
  handle.sqlite.close();
});

function create(overrides: Partial<Parameters<typeof createBooking>[1]> = {}, more = {}) {
  return createBooking(
    handle.db,
    {
      serviceId: 1,
      startAt: '2026-06-16T10:00:00.000Z',
      clientName: 'Ali Test',
      clientPhone: '+21612345678',
      consent: false,
      via: 'client',
      ...overrides,
    },
    { ...OPTIONS, ...more },
  );
}

describe('G2: slot engine', () => {
  it('offers only grid slots inside opening hours, honouring minimum notice', () => {
    const slots = getAvailableSlots(handle.db, { serviceId: 1, date: '2026-06-16', now: NOW });
    expect(slots.length).toBeGreaterThan(0);
    expect(slots[0]?.label).toBe('09:00');
    expect(slots.at(-1)?.label).toBe('18:30');
    const todaySlots = getAvailableSlots(handle.db, { serviceId: 1, date: '2026-06-15', now: NOW });
    expect(todaySlots[0]?.label).toBe('11:00');
    for (const slot of slots) {
      expect(new Date(slot.startAt).getTime()).toBeGreaterThanOrEqual(
        NOW.getTime() + 2 * 3_600_000,
      );
      expect(new Date(slot.endAt).getTime() - new Date(slot.startAt).getTime()).toBe(30 * 60_000);
      expect(slot.endAt <= '2026-06-16T18:00:00.000Z').toBe(true);
    }
  });

  it('never offers past days, closed days, closures or inactive services', () => {
    expect(getAvailableSlots(handle.db, { serviceId: 1, date: '2026-06-14', now: NOW })).toEqual(
      [],
    );
    expect(getAvailableSlots(handle.db, { serviceId: 1, date: '2026-06-21', now: NOW })).toEqual(
      [],
    );
    addClosure(handle.db, '2026-06-17', 'Congé');
    expect(getAvailableSlots(handle.db, { serviceId: 1, date: '2026-06-17', now: NOW })).toEqual(
      [],
    );
  });

  it('respects the booking horizon', () => {
    expect(
      getAvailableSlots(handle.db, { serviceId: 1, date: '2026-07-15', now: NOW }).length,
    ).toBeGreaterThan(0);
    expect(getAvailableSlots(handle.db, { serviceId: 1, date: '2026-07-16', now: NOW })).toEqual(
      [],
    );
  });

  it('excludes slots that would overlap a booking, including the buffer', () => {
    const first = create({ startAt: '2026-06-16T10:00:00.000Z' });
    expect(first.ok).toBe(true);
    const slots = getAvailableSlots(handle.db, { serviceId: 1, date: '2026-06-16', now: NOW });
    expect(slots.map((s) => s.label)).not.toContain('11:00');
    expect(slots.map((s) => s.label)).not.toContain('11:30');
    expect(slots.map((s) => s.label)).toContain('11:45');
    for (const slot of slots) {
      const start = new Date(slot.startAt).getTime();
      const end = new Date(slot.endAt).getTime();
      expect(
        start < new Date('2026-06-16T10:35:00.000Z').getTime() &&
          end > new Date('2026-06-16T10:00:00.000Z').getTime(),
      ).toBe(false);
    }
  });

  it('accounts for the service duration at the end of the day', () => {
    const slots = getAvailableSlots(handle.db, { serviceId: 2, date: '2026-06-16', now: NOW });
    expect(slots.at(-1)?.label).toBe('18:15');
  });

  it('skips nonexistent wall times on the spring-forward day', () => {
    setHours(handle.db, 0, '00:00', '06:00');
    const slots = getAvailableSlots(handle.db, {
      serviceId: 1,
      date: '2026-03-29',
      now: new Date('2026-03-01T00:00:00.000Z'),
      timeZone: 'Europe/Paris',
    });
    expect(slots.length).toBeGreaterThan(0);
    expect(slots.some((slot) => slot.label >= '02:00' && slot.label < '03:00')).toBe(false);
    expect(slots.map((slot) => slot.label)).toContain('01:45');
    expect(slots.map((slot) => slot.label)).toContain('03:00');
  });

  it('stays inside opening hours on the fall-back day', () => {
    setHours(handle.db, 0, '00:00', '06:00');
    const slots = getAvailableSlots(handle.db, {
      serviceId: 1,
      date: '2026-10-25',
      now: new Date('2026-10-01T00:00:00.000Z'),
      timeZone: 'Europe/Paris',
    });
    expect(slots.length).toBeGreaterThan(0);
    const open = new Date('2026-10-24T22:00:00.000Z').getTime();
    const close = new Date('2026-10-25T05:00:00.000Z').getTime();
    for (const slot of slots) {
      expect(new Date(slot.startAt).getTime()).toBeGreaterThanOrEqual(open);
      expect(new Date(slot.endAt).getTime()).toBeLessThanOrEqual(close);
    }
  });
});

describe('booking transactions', () => {
  it('creates a booking with a token, normalized phone and reminder opt-in data', () => {
    const result = create({ clientPhone: '12 345 678' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.booking.clientPhone).toBe('+21612345678');
    expect(result.booking.token.length).toBeGreaterThanOrEqual(43);
    expect(result.booking.endAt).toBe('2026-06-16T10:30:00.000Z');
    expect(result.booking.syncStatus).toBe('skipped');
  });

  it('rejects the same slot and overlapping starts', () => {
    expect(create().ok).toBe(true);
    expect(create()).toMatchObject({ ok: false, error: 'slot_taken' });
    expect(create({ startAt: '2026-06-16T10:15:00.000Z' })).toMatchObject({
      ok: false,
      error: 'slot_taken',
    });
  });

  it('validates input and slot rules', () => {
    expect(create({ clientName: 'A' })).toMatchObject({ ok: false, error: 'invalid_name' });
    expect(create({ clientPhone: '123' })).toMatchObject({ ok: false, error: 'invalid_phone' });
    expect(create({ startAt: 'not-a-date' })).toMatchObject({ ok: false, error: 'invalid_start' });
    expect(create({ serviceId: 999 })).toMatchObject({ ok: false, error: 'service_not_found' });
    expect(create({ startAt: '2026-06-15T08:30:00.000Z' })).toMatchObject({
      ok: false,
      error: 'invalid_slot',
    });
  });

  it('caps a phone at two active future bookings', () => {
    expect(create({ startAt: '2026-06-16T10:00:00.000Z' }).ok).toBe(true);
    expect(create({ startAt: '2026-06-16T11:00:00.000Z' }).ok).toBe(true);
    const third = create({ startAt: '2026-06-16T12:00:00.000Z' });
    expect(third).toMatchObject({ ok: false, error: 'phone_limit' });

    const firstToken = handle.sqlite
      .prepare('select token from bookings order by start_at limit 1')
      .get() as { token: string };
    expect(cancelBookingByToken(handle.db, firstToken.token, { ...OPTIONS, by: 'barber' }).ok).toBe(
      true,
    );
    expect(create({ startAt: '2026-06-16T12:00:00.000Z' }).ok).toBe(true);
  });

  it('creates exactly one reminder at start minus 24h only with consent', () => {
    const consenting = create(
      { consent: true, startAt: '2026-06-16T10:00:00.000Z' },
      { reminderEnabled: true },
    );
    expect(consenting.ok).toBe(true);
    const rows = handle.db.select().from(reminders).all();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.sendAt).toBe('2026-06-15T10:00:00.000Z');
    expect(
      Math.abs(
        new Date(rows[0]?.sendAt ?? 0).getTime() -
          (new Date('2026-06-16T10:00:00.000Z').getTime() - 86_400_000),
      ),
    ).toBeLessThanOrEqual(60_000);

    create({ consent: false, startAt: '2026-06-16T11:00:00.000Z' }, { reminderEnabled: true });
    expect(handle.db.select().from(reminders).all()).toHaveLength(1);
  });

  it('cancels once by token and reports unknown tokens without data', () => {
    const created = create();
    if (!created.ok) throw new Error(created.error);
    const first = cancelBookingByToken(handle.db, created.booking.token, OPTIONS);
    expect(first).toMatchObject({ ok: true, status: 'cancelled' });
    const second = cancelBookingByToken(handle.db, created.booking.token, OPTIONS);
    expect(second).toMatchObject({ ok: true, status: 'already_cancelled' });
    expect(cancelBookingByToken(handle.db, 'unknown-token', OPTIONS)).toEqual({
      ok: false,
      error: 'not_found',
    });
  });

  it('enforces the client cancel cutoff but not for the barber', () => {
    const created = create({ startAt: '2026-06-15T09:00:00.000Z', via: 'barber' }, { now: NOW });
    if (!created.ok) throw new Error(created.error);
    expect(cancelBookingByToken(handle.db, created.booking.token, OPTIONS)).toMatchObject({
      ok: false,
      error: 'too_late',
    });
    expect(
      cancelBookingByToken(handle.db, created.booking.token, { ...OPTIONS, by: 'barber' }).ok,
    ).toBe(true);
  });

  it('moves a booking, keeps the reminder in sync and refuses overlaps', () => {
    const created = create({ consent: true }, { reminderEnabled: true });
    if (!created.ok) throw new Error(created.error);
    const other = create({ startAt: '2026-06-16T12:00:00.000Z' });
    if (!other.ok) throw new Error(other.error);

    const moved = moveBooking(
      handle.db,
      { bookingId: created.booking.id, startAt: '2026-06-16T13:00:00.000Z' },
      OPTIONS,
    );
    expect(moved).toMatchObject({ ok: true });
    if (moved.ok) expect(moved.booking.endAt).toBe('2026-06-16T13:30:00.000Z');
    expect(handle.db.select().from(reminders).get()?.sendAt).toBe('2026-06-15T13:00:00.000Z');

    expect(
      moveBooking(
        handle.db,
        { bookingId: created.booking.id, startAt: other.booking.startAt },
        OPTIONS,
      ),
    ).toMatchObject({ ok: false, error: 'slot_taken' });

    cancelBookingByToken(handle.db, created.booking.token, { ...OPTIONS, by: 'barber' });
    expect(
      moveBooking(
        handle.db,
        { bookingId: created.booking.id, startAt: '2026-06-16T14:00:00.000Z' },
        OPTIONS,
      ),
    ).toMatchObject({ ok: false, error: 'cancelled' });
  });

  it('lets the barber skip notice and horizon while still avoiding overlaps', () => {
    expect(create({ startAt: '2026-06-15T08:30:00.000Z' })).toMatchObject({
      ok: false,
      error: 'invalid_slot',
    });
    const walkIn = create({ startAt: '2026-06-15T08:30:00.000Z', via: 'barber' }, { now: NOW });
    expect(walkIn.ok).toBe(true);
    expect(create({ startAt: '2026-06-15T08:30:00.000Z' })).toMatchObject({
      ok: false,
      error: 'slot_taken',
    });
  });

  it('lists the agenda for a day and upcoming bookings', () => {
    create({ startAt: '2026-06-16T10:00:00.000Z' });
    create({ startAt: '2026-06-17T10:00:00.000Z', clientPhone: '+21611111111' });
    expect(listBookingsForDate(handle.db, '2026-06-16', TZ)).toHaveLength(1);
    expect(listUpcomingBookings(handle.db, NOW)).toHaveLength(2);
  });

  it('reads a booking by token and id and hides cancelled ones from the agenda', () => {
    const created = create();
    if (!created.ok) throw new Error(created.error);
    expect(getBookingByToken(handle.db, created.booking.token)?.id).toBe(created.booking.id);
    expect(getBookingById(handle.db, created.booking.id)?.token).toBe(created.booking.token);
    expect(getBookingByToken(handle.db, 'nope')).toBeUndefined();
    expect(getBookingById(handle.db, 'nope')).toBeUndefined();

    cancelBookingByToken(handle.db, created.booking.token, { ...OPTIONS, by: 'barber' });
    expect(listBookingsForDate(handle.db, '2026-06-16', TZ)).toHaveLength(0);
    expect(
      listBookingsForDate(handle.db, '2026-06-16', TZ, { includeCancelled: true }),
    ).toHaveLength(1);
    expect(listUpcomingBookings(handle.db, NOW)).toHaveLength(0);
  });

  it('surfaces failed reminders for upcoming bookings', () => {
    const created = create({ consent: true }, { reminderEnabled: true });
    if (!created.ok) throw new Error(created.error);
    handle.db.update(reminders).set({ status: 'failed', lastError: 'Graph error' }).run();
    const issues = listReminderIssues(handle.db, NOW);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.booking.id).toBe(created.booking.id);
    expect(listReminderIssues(handle.db, new Date('2026-06-17T00:00:00.000Z'))).toHaveLength(0);
  });

  it('rejects invalid moves and reports unknown bookings', () => {
    const created = create();
    if (!created.ok) throw new Error(created.error);
    expect(
      moveBooking(handle.db, { bookingId: 'missing', startAt: NOW.toISOString() }, OPTIONS),
    ).toMatchObject({ ok: false, error: 'not_found' });
    expect(
      moveBooking(handle.db, { bookingId: created.booking.id, startAt: 'bad' }, OPTIONS),
    ).toMatchObject({ ok: false, error: 'invalid_start' });
  });

  it('keeps calendar sync state coherent on create, cancel and move', () => {
    const pending = create({}, { calendarEnabled: true });
    if (!pending.ok) throw new Error(pending.error);
    expect(pending.booking.syncStatus).toBe('pending');
    const cancelled = cancelBookingByToken(handle.db, pending.booking.token, {
      ...OPTIONS,
      by: 'barber',
      calendarEnabled: true,
    });
    expect(cancelled).toMatchObject({ ok: true });
    if (cancelled.ok) expect(cancelled.booking.syncStatus).toBe('skipped');

    const synced = create({ startAt: '2026-06-16T12:00:00.000Z' }, { calendarEnabled: true });
    if (!synced.ok) throw new Error(synced.error);
    handle.db.update(bookings).set({ googleEventId: 'evt-1', syncStatus: 'synced' }).run();
    const moved = moveBooking(
      handle.db,
      { bookingId: synced.booking.id, startAt: '2026-06-16T13:00:00.000Z' },
      { ...OPTIONS, calendarEnabled: true },
    );
    expect(moved).toMatchObject({ ok: true, booking: { syncStatus: 'pending' } });
    const lateCancel = cancelBookingByToken(handle.db, synced.booking.token, {
      ...OPTIONS,
      by: 'barber',
      calendarEnabled: true,
    });
    if (!lateCancel.ok) throw new Error(lateCancel.error);
    expect(lateCancel.booking.syncStatus).toBe('pending');
    expect(lateCancel.booking.googleEventId).toBe('evt-1');
  });

  it('turns a unique-constraint race into a clean slot-taken error', () => {
    handle.sqlite.exec(`
      CREATE TRIGGER plant_conflict BEFORE INSERT ON bookings
      WHEN NEW.client_name = 'Race Trigger'
      BEGIN
        INSERT INTO bookings (id, service_id, start_at, end_at, client_name, client_phone, token, status, created_via, sync_status, created_at)
        VALUES ('planted', NEW.service_id, NEW.start_at, NEW.end_at, 'Planted', '+21699999999', 'planted-token', 'confirmed', 'barber', 'skipped', NEW.created_at);
      END;
    `);
    expect(create({ clientName: 'Race Trigger' })).toMatchObject({
      ok: false,
      error: 'slot_taken',
    });
    expect(handle.db.select().from(bookings).all()).toHaveLength(0);
  });

  it('rethrows unrelated database errors', () => {
    handle.sqlite.exec(`
      CREATE TRIGGER explode BEFORE INSERT ON bookings
      WHEN NEW.client_name = 'Explode'
      BEGIN
        SELECT RAISE(ABORT, 'boom');
      END;
    `);
    expect(() => create({ clientName: 'Explode' })).toThrow(/boom/);
  });

  it('returns no slots for an invalid date or a DST gap at opening time', () => {
    expect(getAvailableSlots(handle.db, { serviceId: 1, date: 'invalid', now: NOW })).toEqual([]);
    setHours(handle.db, 0, '02:30', '06:00');
    expect(
      getAvailableSlots(handle.db, {
        serviceId: 1,
        date: '2026-03-29',
        now: new Date('2026-03-01T00:00:00.000Z'),
        timeZone: 'Europe/Paris',
      }),
    ).toEqual([]);
  });
});
