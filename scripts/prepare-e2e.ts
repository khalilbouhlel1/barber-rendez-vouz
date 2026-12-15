import { rmSync } from 'node:fs';
import path from 'node:path';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { ensureSeedData } from '@/domain/schedule';
import { openDb } from '@/lib/db';

const dbPath = process.env.DATABASE_PATH ?? '.data/e2e.db';
for (const suffix of ['', '-shm', '-wal']) {
  rmSync(`${dbPath}${suffix}`, { force: true });
}

const { db, sqlite } = openDb(dbPath);
migrate(db, { migrationsFolder: path.join(process.cwd(), 'drizzle') });
ensureSeedData(db);
sqlite.close();

process.stdout.write(`e2e database prepared at ${dbPath}\n`);
