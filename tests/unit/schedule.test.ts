import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bookings } from '@/db/schema';
import { createBooking } from '@/domain/bookings';
import {
  addBlockedDay,
  anonymizeOldBookings,
  createService,
  deleteService,
  getSettings,
  listBlockedTimes,
  listBookingsOnWeekday,
  listHours,
  listServices,
  removeBlockedTime,
  seedShopData,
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
      shopId: 1,
      serviceId: 1,
      startAt,
      clientName: 'Ali Test',
      clientPhone: phone,
      via: 'barber',
    },
    { now: NOW, timeZone: 'Africa/Tunis', callingCode: '+216' },
  );
  if (!result.ok) throw new Error(`booking failed: ${result.error}`);
  return result.booking;
}

describe('schedule domain', () => {
  it('seeds services, opening hours and settings once', () => {
    expect(listServices(handle.db, 1)).toHaveLength(3);
    expect(listHours(handle.db, 1)).toHaveLength(5);
    expect(getSettings(handle.db, 1).bufferMinutes).toBe(5);
  });

  it('validates service durations and supports CRUD', () => {
    expect(
      createService(handle.db, 1, { nameFr: 'Coupe', nameAr: 'حلاقة', minutes: 20 }),
    ).toMatchObject({ ok: false });
    expect(
      createService(handle.db, 1, { nameFr: 'Coupe', nameAr: 'حلاقة', minutes: 30, price: -5 }),
    ).toMatchObject({ ok: false });
    expect(createService(handle.db, 1, { nameFr: 'A', nameAr: 'ب', minutes: 15 })).toMatchObject({
      ok: false,
    });
    expect(
      createService(handle.db, 1, { nameFr: 'Coupe', nameAr: 'حلاقة', minutes: 5 }),
    ).toMatchObject({
      ok: false,
    });
    expect(
      createService(handle.db, 1, { nameFr: 'Coupe', nameAr: 'حلاقة', minutes: 300 }),
    ).toMatchObject({ ok: false });
    const created = createService(handle.db, 1, {
      nameFr: 'Coupe enfant',
      nameAr: 'حلاقة أطفال',
      minutes: 15,
    });
    if (!created.ok) throw new Error(created.error);
    expect(listServices(handle.db, 1)).toHaveLength(4);

    const updated = updateService(handle.db, 1, created.service.id, {
      nameFr: 'Coupe enfant',
      nameAr: 'حلاقة أطفال',
      minutes: 30,
      active: false,
    });
    expect(updated.ok).toBe(true);
    expect(listServices(handle.db, 1, { activeOnly: true })).toHaveLength(3);

    expect(deleteService(handle.db, 1, created.service.id)).toEqual({ ok: true });
    book();
    expect(deleteService(handle.db, 1, 1)).toMatchObject({ ok: false });
  });

  it('blocks an hours change that would strand existing bookings', () => {
    const booking = book('2026-06-16', '11:00');
    const blocked = setHours(handle.db, 1, 2, '13:00', '19:00', {
      now: NOW,
      timeZone: 'Africa/Tunis',
    });
    expect(blocked).toMatchObject({ ok: false });
    if (!blocked.ok) expect(blocked.conflicts.map((c) => c.id)).toContain(booking.id);

    expect(
      setHours(handle.db, 1, 2, '09:00', '20:00', { now: NOW, timeZone: 'Africa/Tunis' }),
    ).toEqual({ ok: true });
    expect(
      setHours(handle.db, 1, 2, '20:00', '09:00', { now: NOW, timeZone: 'Africa/Tunis' }),
    ).toMatchObject({ ok: false });
    expect(
      setHours(handle.db, 1, 2, '9h', '20:00', { now: NOW, timeZone: 'Africa/Tunis' }),
    ).toMatchObject({ ok: false });
    expect(
      setHours(handle.db, 1, 9, '09:00', '20:00', { now: NOW, timeZone: 'Africa/Tunis' }),
    ).toMatchObject({ ok: false });
    const closed = setHours(handle.db, 1, 2, null, null, { now: NOW, timeZone: 'Africa/Tunis' });
    expect(closed).toMatchObject({ ok: false });
    expect(setHours(handle.db, 1, 3, null, null, { now: NOW, timeZone: 'Africa/Tunis' })).toEqual({
      ok: true,
    });
  });

  it('blocks closures over existing bookings and never auto-cancels', () => {
    const booking = book('2026-06-16', '11:00');
    const blocked = addBlockedDay(handle.db, 1, '2026-06-16', 'Congé', {
      now: NOW,
      timeZone: 'Africa/Tunis',
    });
    expect(blocked).toMatchObject({ ok: false });
    if (!blocked.ok) expect(blocked.conflicts[0]?.id).toBe(booking.id);

    const created = addBlockedDay(handle.db, 1, '2026-06-17', 'Formation', {
      now: NOW,
      timeZone: 'Africa/Tunis',
    });
    expect(created.ok).toBe(true);
    expect(listBlockedTimes(handle.db, 1)).toHaveLength(1);
    expect(
      addBlockedDay(handle.db, 1, '2026-06-17', 'Doublon', { now: NOW, timeZone: 'Africa/Tunis' }),
    ).toMatchObject({
      ok: false,
    });
    expect(
      addBlockedDay(handle.db, 1, 'not-a-date', '', { now: NOW, timeZone: 'Africa/Tunis' }),
    ).toMatchObject({ ok: false });
    expect(listBlockedTimes(handle.db, 1, { fromIso: '2026-06-18T00:00:00.000Z' })).toHaveLength(0);
    if (created.ok) removeBlockedTime(handle.db, 1, created.blockedTime.id);
    expect(listBlockedTimes(handle.db, 1)).toHaveLength(0);
  });

  it('validates settings updates', () => {
    expect(updateSetting(handle.db, 1, 'bufferMinutes', 10)).toMatchObject({ ok: true });
    expect(getSettings(handle.db, 1).bufferMinutes).toBe(10);
    expect(updateSetting(handle.db, 1, 'bufferMinutes', -1)).toMatchObject({ ok: false });
    expect(updateSetting(handle.db, 1, 'slotGridMinutes', 7)).toMatchObject({ ok: false });
    expect(updateSetting(handle.db, 1, 'slotGridMinutes', 10)).toMatchObject({ ok: true });

    handle.sqlite
      .prepare('update settings set value = ? where key = ?')
      .run('not-a-number', 'buffer_minutes');
    expect(getSettings(handle.db, 1).bufferMinutes).toBe(5);

    handle.sqlite.prepare('delete from settings where key = ?').run('buffer_minutes');
    expect(updateSetting(handle.db, 1, 'bufferMinutes', 7)).toMatchObject({ ok: true });
    expect(getSettings(handle.db, 1).bufferMinutes).toBe(7);
  });

  it('does not reseed services after the barber removes them all', () => {
    seedShopData(handle.db, 1);
    handle.sqlite.prepare('delete from services where shop_id = 1').run();
    seedShopData(handle.db, 1);
    expect(listServices(handle.db, 1)).toHaveLength(0);
  });

  it('does not duplicate seed data when run twice', () => {
    seedShopData(handle.db, 1);
    seedShopData(handle.db, 1);
    expect(listServices(handle.db, 1)).toHaveLength(3);
    expect(listHours(handle.db, 1)).toHaveLength(5);
  });

  it('lists future bookings of a weekday for the conflict display', () => {
    const booking = book('2026-06-16', '11:00');
    const tuesday = weekdayOfDate('2026-06-16');
    expect(
      listBookingsOnWeekday(handle.db, 1, tuesday, 'Africa/Tunis', NOW).map((row) => row.id),
    ).toEqual([booking.id]);
    expect(
      listBookingsOnWeekday(handle.db, 1, weekdayOfDate('2026-06-17'), 'Africa/Tunis', NOW),
    ).toHaveLength(0);
  });

  it('anonymizes old bookings once, keeping the rows', () => {
    handle.db
      .insert(bookings)
      .values({
        id: 'old-booking',
        shopId: 1,
        serviceId: 1,
        startAt: '2024-01-10T09:00:00.000Z',
        endAt: '2024-01-10T09:30:00.000Z',
        clientName: 'Vieux Client',
        clientPhone: '+21698765432',
        cancelToken: 'old-token',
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
