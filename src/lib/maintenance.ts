import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { anonymizeOldBookings } from '@/domain/schedule';
import { getConfig } from './config';
import { getDbHandle, type DbHandle } from './db';
import { logger } from './log';
import { formatDateInZone, formatTimeInZone } from './time';
import { startLoop, type WorkerHandle } from './worker';

export const BACKUP_RETENTION = 14;
export const BACKUP_PREFIX = 'barber-';
const RETENTION_DAYS = 365;

export function backupFileName(now: Date): string {
  return `${BACKUP_PREFIX}${now.toISOString().replace(/[:.]/g, '-')}.db`;
}

/** Online backup through better-sqlite3's backup API; safe while the app is serving. */
export async function backupDatabase(destination: string): Promise<string> {
  mkdirSync(path.dirname(path.resolve(destination)), { recursive: true });
  await getDbHandle().sqlite.backup(destination);
  return destination;
}

export function pruneBackups(directory: string, keep = BACKUP_RETENTION): string[] {
  if (!existsSync(directory)) return [];
  const files = readdirSync(directory)
    .filter((file) => file.startsWith(BACKUP_PREFIX) && file.endsWith('.db'))
    .sort()
    .reverse();
  const removed = files.slice(keep);
  for (const file of removed) rmSync(path.join(directory, file), { force: true });
  return removed;
}

/** Anonymizes >12-month bookings first, then backs up, so backups carry no old PII. */
export async function runNightlyMaintenance(
  options: { now?: Date; directory?: string; handle?: DbHandle } = {},
): Promise<{ backupPath: string; anonymized: number; pruned: string[] }> {
  const now = options.now ?? new Date();
  const handle = options.handle ?? getDbHandle();
  const directory = options.directory ?? path.resolve(getConfig().backupDir);
  const cutoff = new Date(now.getTime() - RETENTION_DAYS * 86_400_000).toISOString();

  const anonymized = anonymizeOldBookings(handle.db, cutoff);
  mkdirSync(directory, { recursive: true });
  await handle.sqlite.backup(path.join(directory, backupFileName(now)));
  const backupPath = path.join(directory, backupFileName(now));
  const pruned = pruneBackups(directory);
  logger.info({ backupPath, anonymized, pruned: pruned.length }, 'nightly maintenance');
  return { backupPath, anonymized, pruned };
}

export type RestoreResult = { ok: true; target: string } | { ok: false; error: string };

/** Validates a backup and copies it over DATABASE_PATH. The app must be stopped. */
export function restoreBackup(source: string, target: string): RestoreResult {
  if (!existsSync(source)) return { ok: false, error: `Backup introuvable : ${source}` };
  let check: Database.Database;
  try {
    check = new Database(source, { readonly: true, fileMustExist: true });
  } catch (error) {
    return { ok: false, error: `Fichier SQLite invalide : ${String(error)}` };
  }
  try {
    const integrity = check.pragma('integrity_check', { simple: true });
    if (integrity !== 'ok') return { ok: false, error: `Intégrité invalide : ${String(integrity)}` };
    const tables = check
      .prepare("select name from sqlite_master where type = 'table'")
      .all()
      .map((row) => (row as { name: string }).name);
    if (!tables.includes('bookings') || !tables.includes('services')) {
      return { ok: false, error: 'Le fichier ne ressemble pas à une base du salon.' };
    }
  } finally {
    check.close();
  }

  mkdirSync(path.dirname(path.resolve(target)), { recursive: true });
  for (const suffix of ['-wal', '-shm']) rmSync(`${target}${suffix}`, { force: true });
  copyFileSync(source, target);
  return { ok: true, target };
}

export function startMaintenanceWorker(): WorkerHandle {
  let lastRunDate: string | null = null;
  return startLoop('maintenance', 10 * 60_000, async () => {
    const now = new Date();
    const timeZone = getConfig().shopTimezone;
    const date = formatDateInZone(now, timeZone);
    const time = formatTimeInZone(now, timeZone);
    if (time >= '03:00' && lastRunDate !== date) {
      lastRunDate = date;
      await runNightlyMaintenance({ now });
    }
  });
}
