import { and, asc, eq, gte, inArray, lt, ne, or } from 'drizzle-orm';
import type { Booking, Closure, OpeningHours, Service } from '@/db/schema';
import { bookings, closures, hours, services, settings } from '@/db/schema';
import { getConfig } from '@/lib/config';
import type { DbExecutor } from '@/lib/db';
import {
  addDays,
  formatDateInZone,
  isValidDate,
  isValidTime,
  startOfDateUtc,
  timeToMinutes,
  weekdayOfDate,
  zonedTimeToUtc,
} from '@/lib/time';

export type BusinessSettings = {
  bufferMinutes: number;
  minNoticeMinutes: number;
  horizonDays: number;
  cancelCutoffMinutes: number;
  maxActiveBookingsPerPhone: number;
  slotGridMinutes: number;
};

export const DEFAULT_SETTINGS: BusinessSettings = {
  bufferMinutes: 5,
  minNoticeMinutes: 120,
  horizonDays: 30,
  cancelCutoffMinutes: 180,
  maxActiveBookingsPerPhone: 2,
  slotGridMinutes: 15,
};

const SETTING_KEYS: Record<keyof BusinessSettings, string> = {
  bufferMinutes: 'buffer_minutes',
  minNoticeMinutes: 'min_notice_minutes',
  horizonDays: 'horizon_days',
  cancelCutoffMinutes: 'cancel_cutoff_minutes',
  maxActiveBookingsPerPhone: 'max_active_bookings_per_phone',
  slotGridMinutes: 'slot_grid_minutes',
};

export const SETTING_RANGES: Record<keyof BusinessSettings, { min: number; max: number }> = {
  bufferMinutes: { min: 0, max: 60 },
  minNoticeMinutes: { min: 0, max: 7 * 24 * 60 },
  horizonDays: { min: 1, max: 365 },
  cancelCutoffMinutes: { min: 0, max: 72 * 60 },
  maxActiveBookingsPerPhone: { min: 1, max: 10 },
  slotGridMinutes: { min: 5, max: 60 },
};

function settingKeyToField(key: string): keyof BusinessSettings | null {
  const entry = Object.entries(SETTING_KEYS).find(([, value]) => value === key);
  return entry ? (entry[0] as keyof BusinessSettings) : null;
}

export function getSettings(db: DbExecutor): BusinessSettings {
  const rows = db.select().from(settings).all();
  const result = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    const field = settingKeyToField(row.key);
    if (!field) continue;
    const parsed = Number.parseInt(row.value, 10);
    const range = SETTING_RANGES[field];
    if (Number.isFinite(parsed) && parsed >= range.min && parsed <= range.max) {
      result[field] = parsed;
    }
  }
  return result;
}

export function updateSetting(
  db: DbExecutor,
  field: keyof BusinessSettings,
  value: number,
): { ok: true; settings: BusinessSettings } | { ok: false; error: string } {
  const range = SETTING_RANGES[field];
  if (!Number.isInteger(value) || value < range.min || value > range.max) {
    return {
      ok: false,
      error: `La valeur doit être un entier entre ${range.min} et ${range.max}.`,
    };
  }
  if (field === 'slotGridMinutes' && value % 5 !== 0) {
    return { ok: false, error: 'Le pas des créneaux doit être un multiple de 5 minutes.' };
  }
  db.insert(settings)
    .values({ key: SETTING_KEYS[field], value: String(value) })
    .onConflictDoUpdate({ target: settings.key, set: { value: String(value) } })
    .run();
  return { ok: true, settings: getSettings(db) };
}

export function ensureSeedData(db: DbExecutor): void {
  const serviceCount = db.select().from(services).all().length;
  if (serviceCount === 0) {
    db.insert(services)
      .values([
        { nameFr: 'Coupe homme', nameAr: 'حلاقة رجالية', minutes: 30, active: true },
        { nameFr: 'Coupe + barbe', nameAr: 'حلاقة ولحية', minutes: 45, active: true },
        { nameFr: 'Barbe', nameAr: 'لحية', minutes: 15, active: true },
      ])
      .run();
  }

  const hourCount = db.select().from(hours).all().length;
  if (hourCount === 0) {
    for (const weekday of [1, 2, 3, 4, 5, 6]) {
      db.insert(hours).values({ weekday, open: '09:00', close: '19:00' }).run();
    }
  }

  const settingCount = db.select().from(settings).all().length;
  if (settingCount === 0) {
    for (const [field, key] of Object.entries(SETTING_KEYS)) {
      db.insert(settings)
        .values({ key, value: String(DEFAULT_SETTINGS[field as keyof BusinessSettings]) })
        .run();
    }
  }
}

export function listServices(db: DbExecutor, options: { activeOnly?: boolean } = {}): Service[] {
  const query = db.select().from(services).orderBy(asc(services.id));
  return options.activeOnly ? query.where(eq(services.active, true)).all() : query.all();
}

export function getService(db: DbExecutor, id: number): Service | undefined {
  return db.select().from(services).where(eq(services.id, id)).get();
}

type ServiceInput = { nameFr: string; nameAr: string; minutes: number };

function validateService(input: ServiceInput): string | null {
  if (input.nameFr.trim().length < 2 || input.nameAr.trim().length < 2) {
    return 'Les noms doivent contenir au moins 2 caractères.';
  }
  if (!Number.isInteger(input.minutes) || input.minutes < 15 || input.minutes > 240) {
    return 'La durée doit être entre 15 et 240 minutes.';
  }
  if (input.minutes % 15 !== 0) return 'La durée doit être un multiple de 15 minutes.';
  return null;
}

export function createService(
  db: DbExecutor,
  input: ServiceInput,
): { ok: true; service: Service } | { ok: false; error: string } {
  const error = validateService(input);
  if (error) return { ok: false, error };
  const service = db
    .insert(services)
    .values({
      nameFr: input.nameFr.trim(),
      nameAr: input.nameAr.trim(),
      minutes: input.minutes,
      active: true,
    })
    .returning()
    .get();
  return { ok: true, service };
}

export function updateService(
  db: DbExecutor,
  id: number,
  input: ServiceInput & { active: boolean },
): { ok: true; service: Service } | { ok: false; error: string } {
  const error = validateService(input);
  if (error) return { ok: false, error };
  const service = db
    .update(services)
    .set({
      nameFr: input.nameFr.trim(),
      nameAr: input.nameAr.trim(),
      minutes: input.minutes,
      active: input.active,
    })
    .where(eq(services.id, id))
    .returning()
    .get();
  if (!service) return { ok: false, error: 'Prestation introuvable.' };
  return { ok: true, service };
}

export function deleteService(
  db: DbExecutor,
  id: number,
): { ok: true } | { ok: false; error: string } {
  const used = db
    .select({ id: bookings.id })
    .from(bookings)
    .where(eq(bookings.serviceId, id))
    .limit(1)
    .get();
  if (used) return { ok: false, error: 'Cette prestation est utilisée par des rendez-vous.' };
  db.delete(services).where(eq(services.id, id)).run();
  return { ok: true };
}

export function listHours(db: DbExecutor): OpeningHours[] {
  return db.select().from(hours).orderBy(asc(hours.weekday)).all();
}

export type ScheduleConflict = Pick<
  Booking,
  'id' | 'startAt' | 'endAt' | 'clientName' | 'clientPhone' | 'status'
>;

function getScheduleConflicts(
  db: DbExecutor,
  predicate: (booking: Booking) => boolean,
  now: Date = new Date(),
): ScheduleConflict[] {
  const nowIso = now.toISOString();
  const future = db
    .select()
    .from(bookings)
    .where(and(eq(bookings.status, 'confirmed'), gte(bookings.startAt, nowIso)))
    .orderBy(asc(bookings.startAt))
    .all();
  return future
    .filter(predicate)
    .map(({ id, startAt, endAt, clientName, clientPhone, status }) => ({
      id,
      startAt,
      endAt,
      clientName,
      clientPhone,
      status,
    }));
}

export function setHours(
  db: DbExecutor,
  weekday: number,
  open: string | null,
  close: string | null,
  options: { now?: Date } = {},
): { ok: true } | { ok: false; error: string; conflicts: ScheduleConflict[] } {
  if (weekday < 0 || weekday > 6) return { ok: false, error: 'Jour invalide.', conflicts: [] };
  const timeZone = getConfig().shopTimezone;
  const now = options.now ?? new Date();

  if (open === null || close === null) {
    const conflicts = getScheduleConflicts(
      db,
      (booking) => weekdayOfDate(formatDateInZone(booking.startAt, timeZone)) === weekday,
      now,
    );
    if (conflicts.length > 0) {
      return {
        ok: false,
        error: 'Des rendez-vous existent ce jour-là. Déplacez-les avant de fermer.',
        conflicts,
      };
    }
    db.delete(hours).where(eq(hours.weekday, weekday)).run();
    return { ok: true };
  }

  if (!isValidTime(open) || !isValidTime(close) || timeToMinutes(open) >= timeToMinutes(close)) {
    return {
      ok: false,
      error: "L'heure d'ouverture doit précéder l'heure de fermeture.",
      conflicts: [],
    };
  }

  const conflicts = getScheduleConflicts(
    db,
    (booking) => {
      const localDate = formatDateInZone(booking.startAt, timeZone);
      if (weekdayOfDate(localDate) !== weekday) return false;
      const openUtc = zonedTimeToUtc(localDate, open, timeZone);
      const closeUtc = zonedTimeToUtc(localDate, close, timeZone);
      if (!openUtc.valid || !closeUtc.valid) return true;
      return (
        new Date(booking.startAt).getTime() < openUtc.epochMs ||
        new Date(booking.endAt).getTime() > closeUtc.epochMs
      );
    },
    now,
  );
  if (conflicts.length > 0) {
    return {
      ok: false,
      error: "Ces rendez-vous sortiraient des nouveaux horaires. Déplacez-les d'abord.",
      conflicts,
    };
  }

  db.insert(hours)
    .values({ weekday, open, close })
    .onConflictDoUpdate({ target: hours.weekday, set: { open, close } })
    .run();
  return { ok: true };
}

export function listClosures(db: DbExecutor, options: { fromDate?: string } = {}): Closure[] {
  const query = db.select().from(closures).orderBy(asc(closures.date));
  return options.fromDate ? query.where(gte(closures.date, options.fromDate)).all() : query.all();
}

export function addClosure(
  db: DbExecutor,
  date: string,
  note: string,
  options: { now?: Date } = {},
): { ok: true; closure: Closure } | { ok: false; error: string; conflicts: ScheduleConflict[] } {
  if (!isValidDate(date)) return { ok: false, error: 'Date invalide.', conflicts: [] };
  const exists = db.select().from(closures).where(eq(closures.date, date)).get();
  if (exists) return { ok: false, error: 'Cette date est déjà fermée.', conflicts: [] };

  const timeZone = getConfig().shopTimezone;
  const now = options.now ?? new Date();
  const dayStart = startOfDateUtc(date, timeZone);
  const dayEnd = startOfDateUtc(addDays(date, 1), timeZone);
  const conflicts = getScheduleConflicts(
    db,
    (booking) => {
      const start = new Date(booking.startAt).getTime();
      const end = new Date(booking.endAt).getTime();
      return start < dayEnd && end > dayStart;
    },
    now,
  );
  if (conflicts.length > 0) {
    return {
      ok: false,
      error: 'Des rendez-vous existent ce jour-là. Déplacez-les avant de fermer.',
      conflicts,
    };
  }

  const closure = db
    .insert(closures)
    .values({ date, note: note.trim().slice(0, 200) })
    .returning()
    .get();
  return { ok: true, closure };
}

export function removeClosure(db: DbExecutor, id: number): void {
  db.delete(closures).where(eq(closures.id, id)).run();
}

export function getClosureForDate(db: DbExecutor, date: string): Closure | undefined {
  return db.select().from(closures).where(eq(closures.date, date)).get();
}

export function getHoursForWeekday(db: DbExecutor, weekday: number): OpeningHours | undefined {
  return db.select().from(hours).where(eq(hours.weekday, weekday)).get();
}

export function listBookingsOnWeekday(
  db: DbExecutor,
  weekday: number,
  now: Date = new Date(),
): Booking[] {
  const timeZone = getConfig().shopTimezone;
  return db
    .select()
    .from(bookings)
    .where(and(eq(bookings.status, 'confirmed'), gte(bookings.startAt, now.toISOString())))
    .orderBy(asc(bookings.startAt))
    .all()
    .filter((booking) => weekdayOfDate(formatDateInZone(booking.startAt, timeZone)) === weekday);
}

export function anonymizeOldBookings(db: DbExecutor, cutoffIso: string): number {
  const result = db
    .update(bookings)
    .set({ clientName: '', clientPhone: '' })
    .where(
      and(
        lt(bookings.startAt, cutoffIso),
        inArray(bookings.status, ['confirmed', 'cancelled']),
        or(ne(bookings.clientName, ''), ne(bookings.clientPhone, '')),
      ),
    )
    .run();
  return result.changes;
}
