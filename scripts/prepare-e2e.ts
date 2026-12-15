import { rmSync } from 'node:fs';
import path from 'node:path';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { bookings } from '@/db/schema';
import { ensureSeedData } from '@/domain/schedule';
import { openDb } from '@/lib/db';
import { addDays, addMinutesIso, todayInZone, zonedTimeToUtc } from '@/lib/time';

const dbPath = process.env.DATABASE_PATH ?? '.data/e2e.db';
for (const suffix of ['', '-shm', '-wal']) {
  rmSync(`${dbPath}${suffix}`, { force: true });
}

const { db, sqlite } = openDb(dbPath);
migrate(db, { migrationsFolder: path.join(process.cwd(), 'drizzle') });
ensureSeedData(db);

// A confirmed booking with a failed calendar sync so the dashboard failure
// display and its accessibility are exercised by the browser tests.
const timeZone = process.env.SHOP_TIMEZONE ?? 'Africa/Tunis';
const today = todayInZone(new Date(), timeZone);
const lateSlot = zonedTimeToUtc(today, '23:45', timeZone);
if (lateSlot.valid) {
  db.insert(bookings)
    .values({
      id: 'e2e-sync-failed',
      serviceId: 1,
      startAt: lateSlot.iso,
      endAt: addMinutesIso(lateSlot.iso, 30),
      clientName: 'Sync Test',
      clientPhone: '+21650000000',
      token: 'e2e-sync-failed-token',
      status: 'confirmed',
      createdVia: 'client',
      syncStatus: 'failed',
      syncAttempts: 5,
      syncError: 'e2e seeded failure',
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
      serviceId: 1,
      startAt: tomorrowSlot.iso,
      endAt: addMinutesIso(tomorrowSlot.iso, 30),
      clientName: 'Call Test',
      clientPhone: '+21650000001',
      token: 'e2e-call-tomorrow-token',
      status: 'confirmed',
      createdVia: 'client',
      syncStatus: 'skipped',
      createdAt: new Date().toISOString(),
    })
    .onConflictDoNothing()
    .run();
}

sqlite.close();
process.stdout.write(`e2e database prepared at ${dbPath}\n`);
