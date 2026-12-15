import { getConfig } from '@/lib/config';
import { closeDb, getDb, runMigrations } from '@/lib/db';
import { logger } from '@/lib/log';

/**
 * Node-only boot work. Imported conditionally from instrumentation.ts so the
 * Edge bundle never sees Node APIs.
 */
export async function registerNode(): Promise<void> {
  const globalForWorkers = globalThis as unknown as {
    __barberBooted?: boolean;
    __barberWorkers?: Array<{ stop: () => Promise<void> }>;
  };
  if (globalForWorkers.__barberBooted) return;
  globalForWorkers.__barberBooted = true;

  const config = getConfig();
  logger.info(
    {
      timezone: config.shopTimezone,
      whatsapp: config.whatsapp.mode,
      calendar: config.google ? 'on' : 'off',
    },
    'server boot',
  );
  runMigrations();
  const { ensureSeedData } = await import('@/domain/schedule');
  ensureSeedData(getDb());

  const workers: Array<{ stop: () => Promise<void> }> = [];
  if (config.google) {
    const { startCalendarWorker } = await import('@/domain/calendar');
    workers.push(startCalendarWorker());
  }
  if (config.whatsapp.mode === 'cloud') {
    const { startReminderWorker } = await import('@/domain/reminders');
    workers.push(startReminderWorker());
  }
  const { startMaintenanceWorker } = await import('@/lib/maintenance');
  workers.push(startMaintenanceWorker());
  globalForWorkers.__barberWorkers = workers;

  if (config.nodeEnv === 'production') {
    const shutdown = async (signal: string): Promise<void> => {
      logger.info({ signal, workers: workers.length }, 'graceful shutdown');
      await Promise.allSettled(workers.map((worker) => worker.stop()));
      closeDb();
    };
    process.once('SIGTERM', () => void shutdown('SIGTERM'));
    process.once('SIGINT', () => void shutdown('SIGINT'));
  }
}
