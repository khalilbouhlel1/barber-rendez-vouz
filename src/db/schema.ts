import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const shops = sqliteTable('shops', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  timezone: text('timezone').notNull(),
  countryCallingCode: text('country_calling_code').notNull().default('+216'),
  phone: text('phone'),
  paidUntil: text('paid_until'),
  createdAt: text('created_at').notNull(),
});

export const users = sqliteTable(
  'users',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    shopId: integer('shop_id').references(() => shops.id, { onDelete: 'cascade' }),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    role: text('role', { enum: ['barber', 'super_admin'] })
      .notNull()
      .default('barber'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('users_shop').on(table.shopId)],
);

export const services = sqliteTable(
  'services',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    shopId: integer('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    nameFr: text('name_fr').notNull(),
    nameAr: text('name_ar').notNull(),
    minutes: integer('duration_minutes').notNull(),
    price: integer('price'),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
  },
  (table) => [index('services_shop').on(table.shopId)],
);

export const hours = sqliteTable(
  'hours',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    shopId: integer('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    weekday: integer('weekday').notNull(),
    open: text('open').notNull(),
    close: text('close').notNull(),
  },
  (table) => [uniqueIndex('hours_shop_weekday').on(table.shopId, table.weekday)],
);

export const blockedTimes = sqliteTable(
  'blocked_times',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    shopId: integer('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    startAt: text('start_at').notNull(),
    endAt: text('end_at').notNull(),
    note: text('note').notNull().default(''),
  },
  (table) => [index('blocked_times_shop_start').on(table.shopId, table.startAt)],
);

export const bookings = sqliteTable(
  'bookings',
  {
    id: text('id').primaryKey(),
    shopId: integer('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    serviceId: integer('service_id')
      .notNull()
      .references(() => services.id),
    startAt: text('start_at').notNull(),
    endAt: text('end_at').notNull(),
    clientName: text('client_name').notNull(),
    clientPhone: text('client_phone').notNull(),
    cancelToken: text('cancel_token').notNull().unique(),
    status: text('status', { enum: ['confirmed', 'cancelled'] })
      .notNull()
      .default('confirmed'),
    createdVia: text('created_via', { enum: ['client', 'barber'] }).notNull(),
    createdAt: text('created_at').notNull(),
    cancelledAt: text('cancelled_at'),
  },
  (table) => [
    uniqueIndex('bookings_active_start')
      .on(table.shopId, table.startAt)
      .where(sql`${table.status} = 'confirmed'`),
    index('bookings_shop_start').on(table.shopId, table.startAt),
    index('bookings_shop_phone').on(table.shopId, table.clientPhone),
  ],
);

export const settings = sqliteTable(
  'settings',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    shopId: integer('shop_id')
      .notNull()
      .references(() => shops.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    value: text('value').notNull(),
  },
  (table) => [uniqueIndex('settings_shop_key').on(table.shopId, table.key)],
);

export type Shop = typeof shops.$inferSelect;
export type User = typeof users.$inferSelect;
export type Service = typeof services.$inferSelect;
export type Booking = typeof bookings.$inferSelect;
export type BlockedTime = typeof blockedTimes.$inferSelect;
export type OpeningHours = typeof hours.$inferSelect;
