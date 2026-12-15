import { closeDb, runMigrations } from '@/lib/db';
import { runNightlyMaintenance } from '@/lib/maintenance';
import { loadEnv } from './env';

loadEnv();
runMigrations();
const result = await runNightlyMaintenance();
closeDb();
process.stdout.write(
  `Backup: ${result.backupPath} (anonymized: ${result.anonymized}, pruned: ${result.pruned.length})\n`,
);
