import { rmSync } from 'node:fs';
import path from 'node:path';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { bookings, shops, users } from '@/db/schema';
import { seedShopData } from '@/domain/schedule';
import { openDb } from '@/lib/db';
import { hashPassword } from '@/lib/password';
import { addDays, addMinutesIso, todayInZone, zonedTimeToUtc } from '@/lib/time';

const dbPath = process.env.DATABASE_PATH ?? '.data/e2e.db';
for (const suffix of ['', '-shm', '-wal']) {
  rmSync(`${dbPath}${suffix}`, { force: true });
}

const { db, sqlite } = openDb(dbPath);
migrate(db, { migrationsFolder: path.join(process.cwd(), 'drizzle') });

const timeZone = process.env.SHOP_TIMEZONE ?? 'Africa/Tunis';
const slug = process.env.SHOP_SLUG ?? 'barber';
// Migration 0002 seeds shop 1; adopt it and apply the e2e config.
db.update(shops)
  .set({
    slug,
    name: process.env.SHOP_NAME ?? 'Salon E2E',
    timezone: timeZone,
    countryCallingCode: process.env.SHOP_COUNTRY_CALLING_CODE ?? '+216',
    phone: process.env.SHOP_PHONE ?? '+21612345678',
    paidUntil: '9999-12-31T00:00:00.000Z',
  })
  .run();
const shop = db.select().from(shops).get();
if (!shop) throw new Error('seed shop missing');
seedShopData(db, shop.id);

const adminEmail = process.env.INITIAL_ADMIN_EMAIL ?? 'barber@e2e.test';
const adminPassword = process.env.INITIAL_ADMIN_PASSWORD ?? 'e2e-pass';
db.insert(users)
  .values({
    shopId: shop.id,
    email: adminEmail.toLowerCase(),
    passwordHash: await hashPassword(adminPassword),
    role: 'barber',
    createdAt: new Date().toISOString(),
  })
  .run();

const today = todayInZone(new Date(), timeZone);
const lateSlot = zonedTimeToUtc(today, '23:45', timeZone);
if (lateSlot.valid) {
  db.insert(bookings)
    .values({
      id: 'e2e-today-booking',
      shopId: shop.id,
      serviceId: 1,
      startAt: lateSlot.iso,
      endAt: addMinutesIso(lateSlot.iso, 30),
      clientName: 'Sync Test',
      clientPhone: '+21650000000',
      cancelToken: 'e2e-today-booking-token',
      status: 'confirmed',
      createdVia: 'client',
      createdAt: new Date().toISOString(),
    })
    .onConflictDoNothing()
    .run();
}

const tomorrowSlot = zonedTimeToUtc(addDays(today, 1), '23:45', timeZone);
if (tomorrowSlot.valid) {
  db.insert(bookings)
    .values({
      id: 'e2e-call-tomorrow',
      shopId: shop.id,
      serviceId: 1,
      startAt: tomorrowSlot.iso,
      endAt: addMinutesIso(tomorrowSlot.iso, 30),
      clientName: 'Call Test',
      clientPhone: '+21650000001',
      cancelToken: 'e2e-call-tomorrow-token',
      status: 'confirmed',
      createdVia: 'client',
      createdAt: new Date().toISOString(),
    })
    .onConflictDoNothing()
    .run();
}

sqlite.close();
process.stdout.write(`e2e database prepared at ${dbPath}\n`);
