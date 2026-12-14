import { createBooking } from '../../src/domain/bookings';
import { openDb } from '../../src/lib/db';

const [dbPath, startAt] = process.argv.slice(2);
if (!dbPath || !startAt) {
  process.stdout.write(`${JSON.stringify({ ok: false, error: 'missing_args' })}\n`);
  process.exit(1);
}

const { db, sqlite } = openDb(dbPath);
try {
  const result = createBooking(
    db,
    {
      serviceId: 1,
      startAt,
      clientName: 'Client Test',
      clientPhone: '+21612345678',
      consent: false,
      via: 'client',
    },
    {
      now: new Date('2026-06-15T08:00:00.000Z'),
      timeZone: 'Africa/Tunis',
      callingCode: '+216',
      reminderEnabled: false,
      calendarEnabled: false,
    },
  );
  process.stdout.write(
    `${JSON.stringify(result.ok ? { ok: true } : { ok: false, error: result.error })}\n`,
  );
} catch (error) {
  process.stdout.write(
    `${JSON.stringify({ ok: false, error: 'exception', message: error instanceof Error ? error.message : String(error) })}\n`,
  );
} finally {
  sqlite.close();
}
