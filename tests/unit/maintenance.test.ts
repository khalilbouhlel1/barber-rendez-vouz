import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bookings, shops } from '@/db/schema';
import { seedShopData } from '@/domain/schedule';
import { openDb } from '@/lib/db';
import {
  BACKUP_RETENTION,
  pruneBackups,
  restoreBackup,
  runNightlyMaintenance,
} from '@/lib/maintenance';

const NOW = new Date('2026-06-15T08:00:00.000Z');
let directory: string;

beforeEach(() => {
  directory = mkdtempSync(path.join(os.tmpdir(), 'barber-backup-'));
});

afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

function fileDb(name = 'app.db') {
  const dbPath = path.join(directory, name);
  const handle = openDb(dbPath);
  migrate(handle.db, { migrationsFolder: path.join(process.cwd(), 'drizzle') });
  handle.db
    .update(shops)
    .set({
      name: 'Salon Test',
      timezone: 'Africa/Tunis',
      countryCallingCode: '+216',
      paidUntil: '9999-12-31T00:00:00.000Z',
    })
    .run();
  seedShopData(handle.db, 1);
  return handle;
}

function insertBooking(
  db: ReturnType<typeof fileDb>['db'],
  id: string,
  startAt: string,
  clientName: string,
) {
  db.insert(bookings)
    .values({
      id,
      shopId: 1,
      serviceId: 1,
      startAt,
      endAt: new Date(new Date(startAt).getTime() + 30 * 60_000).toISOString(),
      clientName,
      clientPhone: '+21612345678',
      cancelToken: `token-${id}`,
      createdVia: 'client',
      createdAt: new Date().toISOString(),
    })
    .run();
}

describe('nightly backup, retention and restore', () => {
  it('backs up online and restores the backed-up data', async () => {
    const handle = fileDb();
    insertBooking(handle.db, 'b1', '2026-06-16T10:00:00.000Z', 'Avant');
    const { backupPath } = await runNightlyMaintenance({
      now: NOW,
      directory: path.join(directory, 'backups'),
      handle,
    });
    expect(existsSync(backupPath)).toBe(true);

    insertBooking(handle.db, 'b2', '2026-06-17T10:00:00.000Z', 'Après');
    handle.sqlite.close();

    const target = path.join(directory, 'restored.db');
    expect(restoreBackup(backupPath, target)).toEqual({ ok: true, target });
    const restored = openDb(target);
    const rows = restored.db.select().from(bookings).all();
    expect(rows.map((row) => row.id)).toEqual(['b1']);
    expect(rows[0]?.clientName).toBe('Avant');
    restored.sqlite.close();
  });

  it('anonymizes old PII before the backup so backups do not keep it', async () => {
    const handle = fileDb();
    insertBooking(handle.db, 'old', '2024-01-10T09:00:00.000Z', 'Vieux');
    insertBooking(handle.db, 'recent', '2026-06-01T09:00:00.000Z', 'Récent');

    const { backupPath, anonymized } = await runNightlyMaintenance({
      now: NOW,
      directory: path.join(directory, 'backups'),
      handle,
    });
    expect(anonymized).toBe(1);
    expect(handle.db.select().from(bookings).where(eq(bookings.id, 'old')).get()?.clientName).toBe(
      '',
    );

    const backup = openDb(backupPath);
    expect(backup.db.select().from(bookings).where(eq(bookings.id, 'old')).get()?.clientName).toBe(
      '',
    );
    expect(
      backup.db.select().from(bookings).where(eq(bookings.id, 'recent')).get()?.clientName,
    ).toBe('Récent');
    backup.sqlite.close();
    handle.sqlite.close();
  });

  it('keeps only the 14 newest backups', () => {
    const backups = path.join(directory, 'backups');
    mkdirSync(backups, { recursive: true });
    for (let day = 1; day <= 16; day += 1) {
      writeFileSync(
        path.join(backups, `barber-2026-01-${String(day).padStart(2, '0')}T00-00-00-000Z.db`),
        'x',
      );
    }
    writeFileSync(path.join(backups, 'other.db'), 'x');

    const removed = pruneBackups(backups);
    expect(removed).toHaveLength(2);
    expect(readdirSync(backups).filter((file) => file.startsWith('barber-'))).toHaveLength(
      BACKUP_RETENTION,
    );
    expect(existsSync(path.join(backups, 'other.db'))).toBe(true);
  });

  it('rejects missing or non-SQLite backups without touching the target', () => {
    const target = path.join(directory, 'target.db');
    expect(restoreBackup(path.join(directory, 'missing.db'), target)).toMatchObject({
      ok: false,
    });
    const bad = path.join(directory, 'bad.db');
    writeFileSync(bad, 'not sqlite');
    expect(restoreBackup(bad, target)).toMatchObject({ ok: false });
    expect(existsSync(target)).toBe(false);
  });
});
