import { rmSync } from 'node:fs';
import path from 'node:path';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { bookings, reminders } from '@/db/schema';
import { ensureSeedData } from '@/domain/schedule';
import { openDb } from '@/lib/db';
import { addMinutesIso, todayInZone, zonedTimeToUtc } from '@/lib/time';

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

  db.insert(reminders)
    .values({
      id: 'e2e-reminder-failed',
      bookingId: 'e2e-sync-failed',
      sendAt: lateSlot.iso,
      status: 'failed',
      attempts: 5,
      lastError: 'e2e seeded failure',
      nextAttemptAt: lateSlot.iso,
    })
    .onConflictDoNothing()
    .run();
}

sqlite.close();
process.stdout.write(`e2e database prepared at ${dbPath}\n`);
