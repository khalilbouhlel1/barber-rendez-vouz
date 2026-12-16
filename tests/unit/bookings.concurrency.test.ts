import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { shops } from '@/db/schema';
import { seedShopData } from '@/domain/schedule';
import { openDb } from '@/lib/db';

const execFileAsync = promisify(execFile);

type WorkerResult = { ok: boolean; error?: string };

describe('G1: concurrent booking requests', () => {
  let directory: string;
  let dbPath: string;
  const startAt = '2026-06-16T10:00:00.000Z';

  beforeAll(() => {
    directory = mkdtempSync(path.join(os.tmpdir(), 'barber-concurrency-'));
    dbPath = path.join(directory, 'test.db');
    const { db, sqlite } = openDb(dbPath);
    migrate(db, { migrationsFolder: path.join(process.cwd(), 'drizzle') });
    db.update(shops)
      .set({
        name: 'Salon Test',
        timezone: 'Africa/Tunis',
        countryCallingCode: '+216',
        paidUntil: '9999-12-31T00:00:00.000Z',
      })
      .run();
    seedShopData(db, 1);
    sqlite.close();
  });

  afterAll(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  async function bookInChildProcess(): Promise<WorkerResult> {
    const { stdout } = await execFileAsync(
      process.execPath,
      ['--import', 'tsx', 'tests/helpers/book-worker.ts', dbPath, startAt],
      { cwd: process.cwd() },
    );
    return JSON.parse(stdout.trim().split(/\r?\n/).at(-1) ?? '{}') as WorkerResult;
  }

  it('gives exactly one booking and one clean slot-taken error', async () => {
    const results = await Promise.all([bookInChildProcess(), bookInChildProcess()]);
    expect(
      results.filter((result) => result.ok),
      JSON.stringify(results),
    ).toHaveLength(1);
    expect(
      results.filter((result) => result.error === 'slot_taken'),
      JSON.stringify(results),
    ).toHaveLength(1);

    const { sqlite } = openDb(dbPath);
    const rows = sqlite.prepare('select * from bookings').all() as Array<{ start_at: string }>;
    expect(rows).toHaveLength(1);
    expect(rows[0]?.start_at).toBe(startAt);
    sqlite.close();
  });
});
