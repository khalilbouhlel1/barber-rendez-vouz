import { mkdirSync } from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { type BetterSQLite3Database, drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import * as schema from '@/db/schema';
import { getConfig } from '@/lib/config';
import { describeError, logger } from '@/lib/log';

export type Db = BetterSQLite3Database<typeof schema>;
export type DbExecutor = Pick<Db, 'select' | 'insert' | 'update' | 'delete'>;
export type DbHandle = { sqlite: Database.Database; db: Db };

export function openDb(databasePath: string): DbHandle {
  if (databasePath !== ':memory:') {
    mkdirSync(path.dirname(path.resolve(databasePath)), { recursive: true });
  }
  const sqlite = new Database(databasePath);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('busy_timeout = 5000');
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('synchronous = NORMAL');
  return { sqlite, db: drizzle(sqlite, { schema }) };
}

const globalForDb = globalThis as unknown as { __barberDb?: DbHandle };

export function getDbHandle(): DbHandle {
  if (!globalForDb.__barberDb) {
    const config = getConfig();
    globalForDb.__barberDb = openDb(config.databasePath);
  }
  return globalForDb.__barberDb;
}

export function getDb(): Db {
  return getDbHandle().db;
}

export function runMigrations(): void {
  const startedAt = Date.now();
  try {
    migrate(getDb(), { migrationsFolder: path.join(process.cwd(), 'drizzle') });
    logger.info({ durationMs: Date.now() - startedAt }, 'database migrations applied');
  } catch (error) {
    logger.error({ ...describeError(error) }, 'database migration failed');
    throw error;
  }
}

export function checkDb(): boolean {
  try {
    getDbHandle().sqlite.prepare('select 1 as ok').get();
    return true;
  } catch (error) {
    logger.error({ ...describeError(error) }, 'database health check failed');
    return false;
  }
}

export function closeDb(): void {
  if (globalForDb.__barberDb) {
    globalForDb.__barberDb.sqlite.close();
    globalForDb.__barberDb = undefined;
  }
}
