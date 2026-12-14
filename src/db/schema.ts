import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const services = sqliteTable('services', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  nameFr: text('name_fr').notNull(),
  nameAr: text('name_ar').notNull(),
  minutes: integer('minutes').notNull(),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
});

export const hours = sqliteTable('hours', {
  weekday: integer('weekday').primaryKey(),
  open: text('open').notNull(),
  close: text('close').notNull(),
});

export const closures = sqliteTable('closures', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  date: text('date').notNull().unique(),
  note: text('note').notNull().default(''),
});

export const bookings = sqliteTable(
  'bookings',
  {
    id: text('id').primaryKey(),
    serviceId: integer('service_id')
      .notNull()
      .references(() => services.id),
    startAt: text('start_at').notNull(),
    endAt: text('end_at').notNull(),
    clientName: text('client_name').notNull(),
    clientPhone: text('client_phone').notNull(),
    token: text('token').notNull().unique(),
    status: text('status', { enum: ['confirmed', 'cancelled'] })
      .notNull()
      .default('confirmed'),
    createdVia: text('created_via', { enum: ['client', 'barber'] }).notNull(),
    googleEventId: text('google_event_id'),
    syncStatus: text('sync_status', {
      enum: ['pending', 'synced', 'failed', 'deleted', 'skipped'],
    })
      .notNull()
      .default('pending'),
    syncAttempts: integer('sync_attempts').notNull().default(0),
    syncNextAt: text('sync_next_at'),
    syncError: text('sync_error'),
    reminderOptIn: integer('reminder_opt_in', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull(),
    cancelledAt: text('cancelled_at'),
  },
  (table) => [
    uniqueIndex('bookings_active_start')
      .on(table.startAt)
      .where(sql`${table.status} = 'confirmed'`),
    index('bookings_start').on(table.startAt),
    index('bookings_phone').on(table.clientPhone),
    index('bookings_sync').on(table.syncStatus, table.syncNextAt),
  ],
);

export const reminders = sqliteTable(
  'reminders',
  {
    id: text('id').primaryKey(),
    bookingId: text('booking_id')
      .notNull()
      .unique()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    sendAt: text('send_at').notNull(),
    status: text('status', { enum: ['pending', 'sent', 'failed', 'cancelled'] })
      .notNull()
      .default('pending'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    nextAttemptAt: text('next_attempt_at').notNull(),
    sentAt: text('sent_at'),
  },
  (table) => [index('reminders_due').on(table.status, table.nextAttemptAt)],
);

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

export type Service = typeof services.$inferSelect;
export type Booking = typeof bookings.$inferSelect;
export type Reminder = typeof reminders.$inferSelect;
export type Closure = typeof closures.$inferSelect;
export type OpeningHours = typeof hours.$inferSelect;
