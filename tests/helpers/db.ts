import path from 'node:path';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { ensureSeedData } from '@/domain/schedule';
import { openDb } from '@/lib/db';

export function createTestDb() {
  const handle = openDb(':memory:');
  migrate(handle.db, { migrationsFolder: path.join(process.cwd(), 'drizzle') });
  ensureSeedData(handle.db);
  return handle;
}
