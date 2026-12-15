export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const globalForWorkers = globalThis as unknown as { __barberBooted?: boolean };
  if (globalForWorkers.__barberBooted) return;
  globalForWorkers.__barberBooted = true;

  const { getConfig } = await import('@/lib/config');
  const config = getConfig();
  const { logger } = await import('@/lib/log');
  const { runMigrations } = await import('@/lib/db');
  const { getDb } = await import('@/lib/db');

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
}
