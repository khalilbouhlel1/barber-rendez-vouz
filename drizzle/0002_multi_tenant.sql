PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `shops` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`timezone` text NOT NULL,
	`country_calling_code` text DEFAULT '+216' NOT NULL,
	`phone` text,
	`paid_until` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `shops_slug_unique` ON `shops` (`slug`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`shop_id` integer,
	`email` text NOT NULL,
	`password_hash` text NOT NULL,
	`role` text DEFAULT 'barber' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`shop_id`) REFERENCES `shops`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);--> statement-breakpoint
CREATE INDEX `users_shop` ON `users` (`shop_id`);--> statement-breakpoint
INSERT INTO `shops` (`id`, `slug`, `name`, `timezone`, `country_calling_code`, `phone`, `paid_until`, `created_at`) VALUES (1, 'barber', 'Barber', 'Africa/Tunis', '+216', NULL, '9999-12-31T00:00:00.000Z', '1970-01-01T00:00:00.000Z');--> statement-breakpoint
ALTER TABLE `services` RENAME COLUMN `minutes` TO `duration_minutes`;--> statement-breakpoint
ALTER TABLE `services` ADD COLUMN `shop_id` integer NOT NULL DEFAULT 1;--> statement-breakpoint
ALTER TABLE `services` ADD COLUMN `price` integer;--> statement-breakpoint
CREATE INDEX `services_shop` ON `services` (`shop_id`);--> statement-breakpoint
CREATE TABLE `__new_hours` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`shop_id` integer NOT NULL,
	`weekday` integer NOT NULL,
	`open` text NOT NULL,
	`close` text NOT NULL,
	FOREIGN KEY (`shop_id`) REFERENCES `shops`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_hours` (`shop_id`, `weekday`, `open`, `close`) SELECT 1, `weekday`, `open`, `close` FROM `hours`;--> statement-breakpoint
DROP TABLE `hours`;--> statement-breakpoint
ALTER TABLE `__new_hours` RENAME TO `hours`;--> statement-breakpoint
CREATE UNIQUE INDEX `hours_shop_weekday` ON `hours` (`shop_id`,`weekday`);--> statement-breakpoint
CREATE TABLE `blocked_times` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`shop_id` integer NOT NULL,
	`start_at` text NOT NULL,
	`end_at` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`shop_id`) REFERENCES `shops`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `blocked_times` (`id`, `shop_id`, `start_at`, `end_at`, `note`) SELECT `id`, 1, `date` || 'T00:00:00.000Z', date(`date`, '+1 day') || 'T00:00:00.000Z', `note` FROM `closures`;--> statement-breakpoint
DROP TABLE `closures`;--> statement-breakpoint
CREATE INDEX `blocked_times_shop_start` ON `blocked_times` (`shop_id`,`start_at`);--> statement-breakpoint
CREATE TABLE `__new_bookings` (
	`id` text PRIMARY KEY NOT NULL,
	`shop_id` integer NOT NULL,
	`service_id` integer NOT NULL,
	`start_at` text NOT NULL,
	`end_at` text NOT NULL,
	`client_name` text NOT NULL,
	`client_phone` text NOT NULL,
	`cancel_token` text NOT NULL,
	`status` text DEFAULT 'confirmed' NOT NULL,
	`created_via` text NOT NULL,
	`created_at` text NOT NULL,
	`cancelled_at` text,
	FOREIGN KEY (`shop_id`) REFERENCES `shops`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_bookings` (`id`, `shop_id`, `service_id`, `start_at`, `end_at`, `client_name`, `client_phone`, `cancel_token`, `status`, `created_via`, `created_at`, `cancelled_at`) SELECT `id`, 1, `service_id`, `start_at`, `end_at`, `client_name`, `client_phone`, `token`, `status`, `created_via`, `created_at`, `cancelled_at` FROM `bookings`;--> statement-breakpoint
DROP TABLE `bookings`;--> statement-breakpoint
ALTER TABLE `__new_bookings` RENAME TO `bookings`;--> statement-breakpoint
CREATE UNIQUE INDEX `bookings_cancel_token_unique` ON `bookings` (`cancel_token`);--> statement-breakpoint
CREATE UNIQUE INDEX `bookings_active_start` ON `bookings` (`shop_id`,`start_at`) WHERE "bookings"."status" = 'confirmed';--> statement-breakpoint
CREATE INDEX `bookings_shop_start` ON `bookings` (`shop_id`,`start_at`);--> statement-breakpoint
CREATE INDEX `bookings_shop_phone` ON `bookings` (`shop_id`,`client_phone`);--> statement-breakpoint
CREATE TABLE `__new_settings` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`shop_id` integer NOT NULL,
	`key` text NOT NULL,
	`value` text NOT NULL,
	FOREIGN KEY (`shop_id`) REFERENCES `shops`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_settings` (`shop_id`, `key`, `value`) SELECT 1, `key`, `value` FROM `settings`;--> statement-breakpoint
DROP TABLE `settings`;--> statement-breakpoint
ALTER TABLE `__new_settings` RENAME TO `settings`;--> statement-breakpoint
CREATE UNIQUE INDEX `settings_shop_key` ON `settings` (`shop_id`,`key`);--> statement-breakpoint
PRAGMA foreign_keys=ON;
