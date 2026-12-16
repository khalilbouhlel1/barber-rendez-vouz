import path from 'node:path';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { users } from '@/db/schema';
import {
  cancelBookingByToken,
  createBooking,
  getAvailableSlots,
  getBookingByToken,
  listBookingsForDate,
  listUpcomingBookings,
  moveBooking,
} from '@/domain/bookings';
import { addBlockedTime, listServices } from '@/domain/schedule';
import {
  createShopWithOwner,
  deleteShop,
  ensureBootstrap,
  getShopById,
  getShopBySlug,
  isShopPaid,
  listShops,
  updatePaidUntil,
  updateShop,
} from '@/domain/shops';
import { loadConfig } from '@/lib/config';
import { openDb } from '@/lib/db';
import { createTestDb } from '../helpers/db';

const NOW = new Date('2026-06-15T08:00:00.000Z');
const OPTIONS = { now: NOW, timeZone: 'Africa/Tunis', callingCode: '+216' };

let handle: ReturnType<typeof createTestDb>;
let shop2Id: number;

beforeEach(async () => {
  handle = createTestDb();
  const created = await createShopWithOwner(handle.db, {
    slug: 'second-shop',
    name: 'Second Shop',
    timezone: 'Africa/Tunis',
    countryCallingCode: '+216',
    phone: '+21699999999',
    paidUntil: '9999-12-31T00:00:00.000Z',
    ownerEmail: 'owner@second.test',
    ownerPassword: 'second-password-123',
  });
  if (!created.ok) throw new Error(created.error);
  shop2Id = created.shop.id;
});

afterEach(() => {
  handle.sqlite.close();
});

function book(
  shopId: number,
  startAt: string,
  phone = '+21612345678',
  via: 'client' | 'barber' = 'client',
) {
  return createBooking(
    handle.db,
    {
      shopId,
      serviceId: shopId === 1 ? 1 : (listServices(handle.db, shopId)[0]?.id ?? 1),
      startAt,
      clientName: 'Client Test',
      clientPhone: phone,
      via,
    },
    OPTIONS,
  );
}

describe('multi-tenancy', () => {
  it('never returns shop A data for shop B', () => {
    expect(listServices(handle.db, 1).map((s) => s.shopId)).toEqual([1, 1, 1]);
    expect(listServices(handle.db, shop2Id).every((s) => s.shopId === shop2Id)).toBe(true);

    const first = book(1, '2026-06-16T10:00:00.000Z');
    if (!first.ok) throw new Error(first.error);
    expect(getBookingByToken(handle.db, shop2Id, first.booking.cancelToken)).toBeUndefined();
    expect(getBookingByToken(handle.db, 1, first.booking.cancelToken)?.id).toBe(first.booking.id);
    expect(
      cancelBookingByToken(
        handle.db,
        { shopId: shop2Id, token: first.booking.cancelToken },
        { by: 'barber', ...OPTIONS },
      ),
    ).toMatchObject({ ok: false, error: 'not_found' });
    expect(listUpcomingBookings(handle.db, shop2Id, NOW)).toHaveLength(0);
    expect(listUpcomingBookings(handle.db, 1, NOW)).toHaveLength(1);
  });

  it('allows the same slot in two shops but not twice in one shop', () => {
    expect(book(1, '2026-06-16T10:00:00.000Z').ok).toBe(true);
    expect(book(shop2Id, '2026-06-16T10:00:00.000Z').ok).toBe(true);
    expect(book(1, '2026-06-16T10:00:00.000Z')).toMatchObject({ ok: false, error: 'slot_taken' });
  });

  it('cancel requires the token, frees the slot immediately, and is idempotent', () => {
    const created = book(1, '2026-06-16T10:00:00.000Z');
    if (!created.ok) throw new Error(created.error);
    expect(
      cancelBookingByToken(
        handle.db,
        { shopId: 1, token: 'wrong-token-value-1234567890' },
        { by: 'barber', ...OPTIONS },
      ),
    ).toMatchObject({ ok: false, error: 'not_found' });
    expect(
      cancelBookingByToken(
        handle.db,
        { shopId: 1, token: created.booking.cancelToken },
        { by: 'barber', ...OPTIONS },
      ),
    ).toMatchObject({
      ok: true,
      status: 'cancelled',
    });
    expect(
      cancelBookingByToken(
        handle.db,
        { shopId: 1, token: created.booking.cancelToken },
        { by: 'barber', ...OPTIONS },
      ),
    ).toMatchObject({ ok: true, status: 'already_cancelled' });
    expect(book(1, '2026-06-16T10:00:00.000Z').ok).toBe(true);
  });

  it('availability excludes blocked times', () => {
    addBlockedTime(
      handle.db,
      1,
      { startAt: '2026-06-16T10:00:00.000Z', endAt: '2026-06-16T11:00:00.000Z', note: 'Break' },
      { now: NOW },
    );
    const slots = getAvailableSlots(handle.db, {
      shopId: 1,
      serviceId: 1,
      date: '2026-06-16',
      now: NOW,
    });
    expect(slots.map((slot) => slot.label)).not.toContain('11:00');
    expect(book(1, '2026-06-16T10:00:00.000Z')).toMatchObject({ ok: false, error: 'invalid_slot' });

    const otherShopSlots = getAvailableSlots(handle.db, {
      shopId: shop2Id,
      serviceId: listServices(handle.db, shop2Id)[0]?.id ?? 1,
      date: '2026-06-16',
      now: NOW,
    });
    expect(otherShopSlots.map((slot) => slot.label)).toContain('11:00');
  });

  it('an expired paid_until blocks client bookings but not the barber view or walk-ins', () => {
    updatePaidUntil(handle.db, shop2Id, null);
    expect(book(shop2Id, '2026-06-16T10:00:00.000Z')).toMatchObject({
      ok: false,
      error: 'billing_blocked',
    });
    const walkIn = book(shop2Id, '2026-06-16T10:00:00.000Z', '+21612345678', 'barber');
    expect(walkIn.ok).toBe(true);
    expect(listUpcomingBookings(handle.db, shop2Id, NOW)).toHaveLength(1);

    updatePaidUntil(handle.db, shop2Id, '9999-12-31T00:00:00.000Z');
    expect(book(shop2Id, '2026-06-16T12:00:00.000Z').ok).toBe(true);
  });

  it('rejects bookings for an unknown shop and invalid blocked ranges', () => {
    expect(
      createBooking(
        handle.db,
        {
          shopId: 9999,
          serviceId: 1,
          startAt: '2026-06-16T10:00:00.000Z',
          clientName: 'Nobody',
          clientPhone: '+21612345678',
          via: 'client',
        },
        OPTIONS,
      ),
    ).toMatchObject({ ok: false, error: 'shop_not_found' });
    expect(
      addBlockedTime(handle.db, 1, {
        startAt: '2026-06-16T11:00:00.000Z',
        endAt: '2026-06-16T10:00:00.000Z',
        note: '',
      }),
    ).toMatchObject({ ok: false });
    expect(listBookingsForDate(handle.db, 1, 'not-a-date', 'Africa/Tunis')).toEqual([]);
  });

  it('moves a booking with the default duration when its service row is gone', () => {
    const created = book(1, '2026-06-16T10:00:00.000Z');
    if (!created.ok) throw new Error(created.error);
    handle.sqlite.pragma('foreign_keys = OFF');
    handle.sqlite.prepare('delete from services where id = 1').run();
    handle.sqlite.pragma('foreign_keys = ON');
    const moved = moveBooking(
      handle.db,
      { shopId: 1, bookingId: created.booking.id, startAt: '2026-06-16T12:00:00.000Z' },
      OPTIONS,
    );
    expect(moved).toMatchObject({ ok: true });
    if (moved.ok) expect(moved.booking.endAt).toBe('2026-06-16T12:30:00.000Z');
  });

  it('resolves shops by id and slug and reports paid status', () => {
    expect(getShopBySlug(handle.db, 'second-shop')?.id).toBe(shop2Id);
    expect(getShopBySlug(handle.db, 'missing-slug')).toBeUndefined();
    expect(getShopById(handle.db, 9999)).toBeUndefined();
    expect(listShops(handle.db)).toHaveLength(2);
    const shop2 = getShopById(handle.db, shop2Id);
    if (!shop2) throw new Error('missing shop');
    expect(isShopPaid(shop2, NOW)).toBe(true);
    updatePaidUntil(handle.db, shop2Id, '2020-01-01T00:00:00.000Z');
    expect(isShopPaid(getShopById(handle.db, shop2Id) ?? shop2, NOW)).toBe(false);
  });

  it('updates a shop and rejects slug conflicts and bad fields', () => {
    const updated = updateShop(handle.db, shop2Id, {
      slug: 'renamed-shop',
      name: 'Renamed Shop',
      timezone: 'Europe/Paris',
      countryCallingCode: '+33',
      phone: '+33612345678',
      paidUntil: '2027-01-01T00:00:00.000Z',
    });
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      expect(updated.shop.slug).toBe('renamed-shop');
      expect(updated.shop.timezone).toBe('Europe/Paris');
    }
    expect(
      updateShop(handle.db, shop2Id, {
        slug: 'barber',
        name: 'Renamed Shop',
        timezone: 'Europe/Paris',
        countryCallingCode: '+33',
        phone: null,
        paidUntil: null,
      }),
    ).toMatchObject({ ok: false });
    expect(
      updateShop(handle.db, shop2Id, {
        slug: 'renamed-shop',
        name: 'Renamed Shop',
        timezone: 'Mars/Olympus',
        countryCallingCode: '+33',
        phone: null,
        paidUntil: null,
      }),
    ).toMatchObject({ ok: false });
    expect(
      updateShop(handle.db, shop2Id, {
        slug: 'renamed-shop',
        name: 'Renamed Shop',
        timezone: 'Europe/Paris',
        countryCallingCode: '+33',
        phone: 'not-a-phone',
        paidUntil: null,
      }),
    ).toMatchObject({ ok: false });
    expect(
      updateShop(handle.db, 9999, {
        slug: 'ghost',
        name: 'Ghost',
        timezone: 'Europe/Paris',
        countryCallingCode: '+33',
        phone: null,
        paidUntil: null,
      }),
    ).toMatchObject({ ok: false });
  });

  it('deletes a shop with all of its tenant data and leaves others intact', () => {
    const created = book(shop2Id, '2026-06-16T10:00:00.000Z');
    if (!created.ok) throw new Error(created.error);
    expect(deleteShop(handle.db, shop2Id)).toBe(true);
    expect(getShopById(handle.db, shop2Id)).toBeUndefined();
    expect(listServices(handle.db, shop2Id)).toHaveLength(0);
    expect(listUpcomingBookings(handle.db, shop2Id, NOW)).toHaveLength(0);
    expect(getShopById(handle.db, 1)).toBeDefined();
    expect(deleteShop(handle.db, shop2Id)).toBe(false);
  });

  it('rejects invalid or duplicate shop creation', async () => {
    expect(
      await createShopWithOwner(handle.db, {
        slug: 'Bad Slug!',
        name: 'Bad',
        timezone: 'Africa/Tunis',
        paidUntil: null,
        ownerEmail: 'x@test.local',
        ownerPassword: 'password-123',
      }),
    ).toMatchObject({ ok: false });
    expect(
      await createShopWithOwner(handle.db, {
        slug: 'second-shop',
        name: 'Again',
        timezone: 'Africa/Tunis',
        paidUntil: null,
        ownerEmail: 'other@test.local',
        ownerPassword: 'password-123',
      }),
    ).toMatchObject({ ok: false });
    expect(
      await createShopWithOwner(handle.db, {
        slug: 'third-shop',
        name: 'Third',
        timezone: 'Africa/Tunis',
        paidUntil: null,
        ownerEmail: 'owner@second.test',
        ownerPassword: 'password-123',
      }),
    ).toMatchObject({ ok: false });
  });
});

describe('ensureBootstrap', () => {
  it('seeds the default shop, its data, the barber and the super-admin once', async () => {
    const handle2 = openDb(':memory:');
    try {
      migrate(handle2.db, { migrationsFolder: path.join(process.cwd(), 'drizzle') });
      const config = loadConfig({
        SHOP_NAME: 'Bootstrap Shop',
        SHOP_TIMEZONE: 'Africa/Tunis',
        INITIAL_ADMIN_EMAIL: 'first@test.local',
        INITIAL_ADMIN_PASSWORD: 'first-password-123',
        SUPER_ADMIN_EMAIL: 'root@test.local',
        SUPER_ADMIN_PASSWORD: 'root-password-123',
        SESSION_SECRET: 'x'.repeat(32),
      });
      const shop = await ensureBootstrap(handle2.db, config);
      expect(shop.slug).toBe('bootstrap-shop');
      expect(listServices(handle2.db, shop.id)).toHaveLength(3);

      const allUsers = handle2.db.select().from(users).all();
      expect(allUsers).toHaveLength(2);
      expect(allUsers.map((user) => user.role).sort()).toEqual(['barber', 'super_admin']);

      const again = await ensureBootstrap(handle2.db, config);
      expect(again.id).toBe(shop.id);
      expect(handle2.db.select().from(users).all()).toHaveLength(2);
    } finally {
      handle2.sqlite.close();
    }
  });

  it('fails fast when no initial admin is configured and no users exist', async () => {
    const handle2 = openDb(':memory:');
    try {
      migrate(handle2.db, { migrationsFolder: path.join(process.cwd(), 'drizzle') });
      const config = loadConfig({ SESSION_SECRET: 'x'.repeat(32) });
      await expect(ensureBootstrap(handle2.db, config)).rejects.toThrow(/INITIAL_ADMIN/);
    } finally {
      handle2.sqlite.close();
    }
  });

  it('keeps a migrated shop name and timezone instead of overwriting them', async () => {
    const handle2 = openDb(':memory:');
    try {
      migrate(handle2.db, { migrationsFolder: path.join(process.cwd(), 'drizzle') });
      handle2.sqlite
        .prepare('update shops set name = ?, timezone = ? where id = 1')
        .run('Custom Salon', 'Europe/Paris');
      const config = loadConfig({
        SHOP_NAME: 'Other Name',
        SHOP_TIMEZONE: 'Africa/Tunis',
        INITIAL_ADMIN_EMAIL: 'keep@test.local',
        INITIAL_ADMIN_PASSWORD: 'keep-password-123',
        SESSION_SECRET: 'x'.repeat(32),
      });
      const shop = await ensureBootstrap(handle2.db, config);
      expect(shop.name).toBe('Custom Salon');
      expect(shop.timezone).toBe('Europe/Paris');
      expect(shop.slug).toBe('other-name');
    } finally {
      handle2.sqlite.close();
    }
  });

  it('creates the default shop from scratch when none exists', async () => {
    const handle2 = openDb(':memory:');
    try {
      migrate(handle2.db, { migrationsFolder: path.join(process.cwd(), 'drizzle') });
      handle2.sqlite.prepare('delete from shops').run();
      const config = loadConfig({
        SHOP_NAME: 'Fresh Shop',
        INITIAL_ADMIN_EMAIL: 'fresh@test.local',
        INITIAL_ADMIN_PASSWORD: 'fresh-password-123',
        SESSION_SECRET: 'x'.repeat(32),
      });
      const shop = await ensureBootstrap(handle2.db, config);
      expect(shop.slug).toBe('fresh-shop');
      expect(shop.name).toBe('Fresh Shop');
      expect(listServices(handle2.db, shop.id)).toHaveLength(3);
    } finally {
      handle2.sqlite.close();
    }
  });
});
