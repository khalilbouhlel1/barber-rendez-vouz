import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bookings } from '@/db/schema';
import { createBooking } from '@/domain/bookings';
import {
  addClosure,
  anonymizeOldBookings,
  createService,
  deleteService,
  ensureSeedData,
  getSettings,
  listBookingsOnWeekday,
  listClosures,
  listHours,
  listServices,
  removeClosure,
  setHours,
  updateService,
  updateSetting,
} from '@/domain/schedule';
import { weekdayOfDate } from '@/lib/time';
import { createTestDb } from '../helpers/db';

const NOW = new Date('2026-06-15T08:00:00.000Z');

let handle: ReturnType<typeof createTestDb>;

beforeEach(() => {
  handle = createTestDb();
});

afterEach(() => {
  handle.sqlite.close();
});

function book(date = '2026-06-16', time = '11:00', phone = '+21612345678') {
  const startAt =
    time === '11:00' ? `${date}T10:00:00.000Z` : new Date(`${date}T${time}:00Z`).toISOString();
  const result = createBooking(
    handle.db,
    {
      serviceId: 1,
      startAt,
      clientName: 'Ali Test',
      clientPhone: phone,
      consent: false,
      via: 'barber',
    },
    { now: NOW, timeZone: 'Africa/Tunis', callingCode: '+216' },
  );
  if (!result.ok) throw new Error(`booking failed: ${result.error}`);
  return result.booking;
}

describe('schedule domain', () => {
  it('seeds services, opening hours and settings once', () => {
    expect(listServices(handle.db)).toHaveLength(3);
    expect(listHours(handle.db)).toHaveLength(6);
    expect(getSettings(handle.db).bufferMinutes).toBe(5);
  });

  it('validates service durations and supports CRUD', () => {
    expect(
      createService(handle.db, { nameFr: 'Coupe', nameAr: 'حلاقة', minutes: 20 }),
    ).toMatchObject({ ok: false });
    expect(createService(handle.db, { nameFr: 'A', nameAr: 'ب', minutes: 15 })).toMatchObject({
      ok: false,
    });
    expect(
      createService(handle.db, { nameFr: 'Coupe', nameAr: 'حلاقة', minutes: 5 }),
    ).toMatchObject({
      ok: false,
    });
    expect(
      createService(handle.db, { nameFr: 'Coupe', nameAr: 'حلاقة', minutes: 300 }),
    ).toMatchObject({ ok: false });
    const created = createService(handle.db, {
      nameFr: 'Coupe enfant',
      nameAr: 'حلاقة أطفال',
      minutes: 15,
    });
    if (!created.ok) throw new Error(created.error);
    expect(listServices(handle.db)).toHaveLength(4);

    const updated = updateService(handle.db, created.service.id, {
      nameFr: 'Coupe enfant',
      nameAr: 'حلاقة أطفال',
      minutes: 30,
      active: false,
    });
    expect(updated.ok).toBe(true);
    expect(listServices(handle.db, { activeOnly: true })).toHaveLength(3);

    expect(deleteService(handle.db, created.service.id)).toEqual({ ok: true });
    book();
    expect(deleteService(handle.db, 1)).toMatchObject({ ok: false });
  });

  it('blocks an hours change that would strand existing bookings', () => {
    const booking = book('2026-06-16', '11:00');
    const blocked = setHours(handle.db, 2, '13:00', '19:00', { now: NOW });
    expect(blocked).toMatchObject({ ok: false });
    if (!blocked.ok) expect(blocked.conflicts.map((c) => c.id)).toContain(booking.id);

    expect(setHours(handle.db, 2, '09:00', '20:00', { now: NOW })).toEqual({ ok: true });
    expect(setHours(handle.db, 2, '20:00', '09:00', { now: NOW })).toMatchObject({ ok: false });
    expect(setHours(handle.db, 2, '9h', '20:00', { now: NOW })).toMatchObject({ ok: false });
    expect(setHours(handle.db, 9, '09:00', '20:00', { now: NOW })).toMatchObject({ ok: false });
    const closed = setHours(handle.db, 2, null, null, { now: NOW });
    expect(closed).toMatchObject({ ok: false });
    expect(setHours(handle.db, 3, null, null, { now: NOW })).toEqual({ ok: true });
  });

  it('blocks closures over existing bookings and never auto-cancels', () => {
    const booking = book('2026-06-16', '11:00');
    const blocked = addClosure(handle.db, '2026-06-16', 'Congé', { now: NOW });
    expect(blocked).toMatchObject({ ok: false });
    if (!blocked.ok) expect(blocked.conflicts[0]?.id).toBe(booking.id);

    const created = addClosure(handle.db, '2026-06-17', 'Formation', { now: NOW });
    expect(created.ok).toBe(true);
    expect(listClosures(handle.db)).toHaveLength(1);
    expect(addClosure(handle.db, '2026-06-17', 'Doublon', { now: NOW })).toMatchObject({
      ok: false,
    });
    expect(addClosure(handle.db, 'not-a-date', '', { now: NOW })).toMatchObject({ ok: false });
    expect(listClosures(handle.db, { fromDate: '2026-06-18' })).toHaveLength(0);
    if (created.ok) removeClosure(handle.db, created.closure.id);
    expect(listClosures(handle.db)).toHaveLength(0);
  });

  it('validates settings updates', () => {
    expect(updateSetting(handle.db, 'bufferMinutes', 10)).toMatchObject({ ok: true });
    expect(getSettings(handle.db).bufferMinutes).toBe(10);
    expect(updateSetting(handle.db, 'bufferMinutes', -1)).toMatchObject({ ok: false });
    expect(updateSetting(handle.db, 'slotGridMinutes', 7)).toMatchObject({ ok: false });
    expect(updateSetting(handle.db, 'slotGridMinutes', 10)).toMatchObject({ ok: true });

    handle.sqlite
      .prepare('update settings set value = ? where key = ?')
      .run('not-a-number', 'buffer_minutes');
    expect(getSettings(handle.db).bufferMinutes).toBe(5);
  });

  it('does not duplicate seed data when run twice', () => {
    ensureSeedData(handle.db);
    ensureSeedData(handle.db);
    expect(listServices(handle.db)).toHaveLength(3);
    expect(listHours(handle.db)).toHaveLength(6);
  });

  it('lists future bookings of a weekday for the conflict display', () => {
    const booking = book('2026-06-16', '11:00');
    const tuesday = weekdayOfDate('2026-06-16');
    expect(listBookingsOnWeekday(handle.db, tuesday, NOW).map((row) => row.id)).toEqual([
      booking.id,
    ]);
    expect(listBookingsOnWeekday(handle.db, weekdayOfDate('2026-06-17'), NOW)).toHaveLength(0);
  });

  it('anonymizes old bookings once, keeping the rows', () => {
    handle.db
      .insert(bookings)
      .values({
        id: 'old-booking',
        serviceId: 1,
        startAt: '2024-01-10T09:00:00.000Z',
        endAt: '2024-01-10T09:30:00.000Z',
        clientName: 'Vieux Client',
        clientPhone: '+21698765432',
        token: 'old-token',
        createdVia: 'client',
        createdAt: '2024-01-01T00:00:00.000Z',
      })
      .run();
    expect(anonymizeOldBookings(handle.db, NOW.toISOString())).toBe(1);
    const row = handle.sqlite.prepare('select * from bookings where id = ?').get('old-booking') as {
      client_name: string;
      client_phone: string;
    };
    expect(row.client_name).toBe('');
    expect(row.client_phone).toBe('');
    expect(anonymizeOldBookings(handle.db, NOW.toISOString())).toBe(0);
  });
});
