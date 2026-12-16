import { and, asc, eq, gte, inArray, lt, ne, or } from 'drizzle-orm';
import type { BlockedTime, Booking, OpeningHours, Service } from '@/db/schema';
import { blockedTimes, bookings, hours, services, settings } from '@/db/schema';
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

export function getSettings(db: DbExecutor, shopId: number): BusinessSettings {
  const rows = db.select().from(settings).where(eq(settings.shopId, shopId)).all();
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
  shopId: number,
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
  const key = SETTING_KEYS[field];
  const existing = db
    .select()
    .from(settings)
    .where(and(eq(settings.shopId, shopId), eq(settings.key, key)))
    .get();
  if (existing) {
    db.update(settings)
      .set({ value: String(value) })
      .where(eq(settings.id, existing.id))
      .run();
  } else {
    db.insert(settings)
      .values({ shopId, key, value: String(value) })
      .run();
  }
  return { ok: true, settings: getSettings(db, shopId) };
}

export function seedShopData(db: DbExecutor, shopId: number): void {
  // Defaults are seeded exactly once per shop. A `seeded` marker prevents the
  // default services/hours from reappearing after the barber manages them.
  const alreadySeeded = db
    .select()
    .from(settings)
    .where(and(eq(settings.shopId, shopId), eq(settings.key, 'seeded')))
    .get();
  if (alreadySeeded) return;

  const serviceCount = db.select().from(services).where(eq(services.shopId, shopId)).all().length;
  if (serviceCount === 0) {
    db.insert(services)
      .values([
        {
          shopId,
          nameFr: 'Coupe homme',
          nameAr: 'حلاقة رجالية',
          minutes: 30,
          price: null,
          active: true,
        },
        {
          shopId,
          nameFr: 'Coupe + barbe',
          nameAr: 'حلاقة ولحية',
          minutes: 45,
          price: null,
          active: true,
        },
        { shopId, nameFr: 'Barbe', nameAr: 'لحية', minutes: 15, price: null, active: true },
      ])
      .run();
  }

  const hourCount = db.select().from(hours).where(eq(hours.shopId, shopId)).all().length;
  if (hourCount === 0) {
    // Default week: Tuesday-Saturday 09:00-18:00. Monday and Sunday are days off
    // unless the barber opens them in My shop.
    for (const weekday of [2, 3, 4, 5, 6]) {
      db.insert(hours).values({ shopId, weekday, open: '09:00', close: '18:00' }).run();
    }
  }

  const settingCount = db.select().from(settings).where(eq(settings.shopId, shopId)).all().length;
  if (settingCount === 0) {
    for (const [field, key] of Object.entries(SETTING_KEYS)) {
      db.insert(settings)
        .values({
          shopId,
          key,
          value: String(DEFAULT_SETTINGS[field as keyof BusinessSettings]),
        })
        .run();
    }
  }

  db.insert(settings).values({ shopId, key: 'seeded', value: '1' }).run();
}

export function listServices(
  db: DbExecutor,
  shopId: number,
  options: { activeOnly?: boolean } = {},
): Service[] {
  const conditions = [eq(services.shopId, shopId)];
  if (options.activeOnly) conditions.push(eq(services.active, true));
  return db
    .select()
    .from(services)
    .where(and(...conditions))
    .orderBy(asc(services.id))
    .all();
}

export function getService(db: DbExecutor, shopId: number, id: number): Service | undefined {
  return db
    .select()
    .from(services)
    .where(and(eq(services.shopId, shopId), eq(services.id, id)))
    .get();
}

type ServiceInput = {
  nameFr: string;
  nameAr: string;
  minutes: number;
  price?: number | null;
};

function validateService(input: ServiceInput): string | null {
  if (input.nameFr.trim().length < 2 || input.nameAr.trim().length < 2) {
    return 'Les noms doivent contenir au moins 2 caractères.';
  }
  if (!Number.isInteger(input.minutes) || input.minutes < 15 || input.minutes > 240) {
    return 'La durée doit être entre 15 et 240 minutes.';
  }
  if (input.minutes % 15 !== 0) return 'La durée doit être un multiple de 15 minutes.';
  const price = input.price ?? null;
  if (price !== null && (!Number.isInteger(price) || price < 0 || price > 100000)) {
    return 'Le prix doit être un nombre entier positif.';
  }
  return null;
}

export function createService(
  db: DbExecutor,
  shopId: number,
  input: ServiceInput,
): { ok: true; service: Service } | { ok: false; error: string } {
  const error = validateService(input);
  if (error) return { ok: false, error };
  const service = db
    .insert(services)
    .values({
      shopId,
      nameFr: input.nameFr.trim(),
      nameAr: input.nameAr.trim(),
      minutes: input.minutes,
      price: input.price ?? null,
      active: true,
    })
    .returning()
    .get();
  return { ok: true, service };
}

export function updateService(
  db: DbExecutor,
  shopId: number,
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
      price: input.price ?? null,
      active: input.active,
    })
    .where(and(eq(services.shopId, shopId), eq(services.id, id)))
    .returning()
    .get();
  if (!service) return { ok: false, error: 'Prestation introuvable.' };
  return { ok: true, service };
}

export function deleteService(
  db: DbExecutor,
  shopId: number,
  id: number,
): { ok: true } | { ok: false; error: string } {
  const used = db
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(eq(bookings.shopId, shopId), eq(bookings.serviceId, id)))
    .limit(1)
    .get();
  if (used) return { ok: false, error: 'Cette prestation est utilisée par des rendez-vous.' };
  db.delete(services)
    .where(and(eq(services.shopId, shopId), eq(services.id, id)))
    .run();
  return { ok: true };
}

export function listHours(db: DbExecutor, shopId: number): OpeningHours[] {
  return db.select().from(hours).where(eq(hours.shopId, shopId)).orderBy(asc(hours.weekday)).all();
}

export function getHoursForWeekday(
  db: DbExecutor,
  shopId: number,
  weekday: number,
): OpeningHours | undefined {
  return db
    .select()
    .from(hours)
    .where(and(eq(hours.shopId, shopId), eq(hours.weekday, weekday)))
    .get();
}

export type ScheduleConflict = Pick<
  Booking,
  'id' | 'startAt' | 'endAt' | 'clientName' | 'clientPhone' | 'status'
>;

function getScheduleConflicts(
  db: DbExecutor,
  shopId: number,
  predicate: (booking: Booking) => boolean,
  now: Date = new Date(),
): ScheduleConflict[] {
  const future = db
    .select()
    .from(bookings)
    .where(
      and(
        eq(bookings.shopId, shopId),
        eq(bookings.status, 'confirmed'),
        gte(bookings.startAt, now.toISOString()),
      ),
    )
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
  shopId: number,
  weekday: number,
  open: string | null,
  close: string | null,
  options: { now?: Date; timeZone: string },
): { ok: true } | { ok: false; error: string; conflicts: ScheduleConflict[] } {
  if (weekday < 0 || weekday > 6) return { ok: false, error: 'Jour invalide.', conflicts: [] };
  const timeZone = options.timeZone;
  const now = options.now ?? new Date();

  if (open === null || close === null) {
    const conflicts = getScheduleConflicts(
      db,
      shopId,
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
    db.delete(hours)
      .where(and(eq(hours.shopId, shopId), eq(hours.weekday, weekday)))
      .run();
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
    shopId,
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

  const existing = getHoursForWeekday(db, shopId, weekday);
  if (existing) {
    db.update(hours).set({ open, close }).where(eq(hours.id, existing.id)).run();
  } else {
    db.insert(hours).values({ shopId, weekday, open, close }).run();
  }
  return { ok: true };
}

export function listBlockedTimes(
  db: DbExecutor,
  shopId: number,
  options: { fromIso?: string } = {},
): BlockedTime[] {
  const conditions = [eq(blockedTimes.shopId, shopId)];
  if (options.fromIso) conditions.push(gte(blockedTimes.endAt, options.fromIso));
  return db
    .select()
    .from(blockedTimes)
    .where(and(...conditions))
    .orderBy(asc(blockedTimes.startAt))
    .all();
}

export function getBlockedOverlap(
  db: DbExecutor,
  shopId: number,
  startIso: string,
  endIso: string,
): BlockedTime | undefined {
  return db
    .select()
    .from(blockedTimes)
    .where(
      and(
        eq(blockedTimes.shopId, shopId),
        lt(blockedTimes.startAt, endIso),
        gte(blockedTimes.endAt, startIso),
      ),
    )
    .orderBy(asc(blockedTimes.startAt))
    .get();
}

function conflictsWithBlocked(
  db: DbExecutor,
  shopId: number,
  startIso: string,
  endIso: string,
  now: Date,
): ScheduleConflict[] {
  const startMs = new Date(startIso).getTime();
  const endMs = new Date(endIso).getTime();
  return getScheduleConflicts(
    db,
    shopId,
    (booking) =>
      new Date(booking.startAt).getTime() < endMs && new Date(booking.endAt).getTime() > startMs,
    now,
  );
}

export function addBlockedTime(
  db: DbExecutor,
  shopId: number,
  input: { startAt: string; endAt: string; note: string },
  options: { now?: Date } = {},
):
  | { ok: true; blockedTime: BlockedTime }
  | { ok: false; error: string; conflicts: ScheduleConflict[] } {
  const start = new Date(input.startAt);
  const end = new Date(input.endAt);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    return { ok: false, error: 'Plage invalide.', conflicts: [] };
  }
  const conflicts = conflictsWithBlocked(
    db,
    shopId,
    start.toISOString(),
    end.toISOString(),
    options.now ?? new Date(),
  );
  if (conflicts.length > 0) {
    return {
      ok: false,
      error: 'Des rendez-vous existent sur cette plage. Déplacez-les avant de bloquer.',
      conflicts,
    };
  }
  const blockedTime = db
    .insert(blockedTimes)
    .values({
      shopId,
      startAt: start.toISOString(),
      endAt: end.toISOString(),
      note: input.note.trim().slice(0, 200),
    })
    .returning()
    .get();
  return { ok: true, blockedTime };
}

/** Blocks a whole shop-local day (day off). */
export function addBlockedDay(
  db: DbExecutor,
  shopId: number,
  date: string,
  note: string,
  options: { now?: Date; timeZone: string },
):
  | { ok: true; blockedTime: BlockedTime }
  | { ok: false; error: string; conflicts: ScheduleConflict[] } {
  if (!isValidDate(date)) return { ok: false, error: 'Date invalide.', conflicts: [] };
  const startIso = new Date(startOfDateUtc(date, options.timeZone)).toISOString();
  const endIso = new Date(startOfDateUtc(addDays(date, 1), options.timeZone)).toISOString();
  if (getBlockedOverlap(db, shopId, startIso, endIso)) {
    return { ok: false, error: 'Cette date est déjà fermée.', conflicts: [] };
  }
  return addBlockedTime(db, shopId, { startAt: startIso, endAt: endIso, note }, options);
}

export function removeBlockedTime(db: DbExecutor, shopId: number, id: number): void {
  db.delete(blockedTimes)
    .where(and(eq(blockedTimes.shopId, shopId), eq(blockedTimes.id, id)))
    .run();
}

export function listBookingsOnWeekday(
  db: DbExecutor,
  shopId: number,
  weekday: number,
  timeZone: string,
  now: Date = new Date(),
): Booking[] {
  return db
    .select()
    .from(bookings)
    .where(
      and(
        eq(bookings.shopId, shopId),
        eq(bookings.status, 'confirmed'),
        gte(bookings.startAt, now.toISOString()),
      ),
    )
    .orderBy(asc(bookings.startAt))
    .all()
    .filter((booking) => weekdayOfDate(formatDateInZone(booking.startAt, timeZone)) === weekday);
}

/** Nightly retention job; intentionally spans all shops. */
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
