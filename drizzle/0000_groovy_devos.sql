CREATE TABLE `bookings` (
	`id` text PRIMARY KEY NOT NULL,
	`service_id` integer NOT NULL,
	`start_at` text NOT NULL,
	`end_at` text NOT NULL,
	`client_name` text NOT NULL,
	`client_phone` text NOT NULL,
	`token` text NOT NULL,
	`status` text DEFAULT 'confirmed' NOT NULL,
	`created_via` text NOT NULL,
	`google_event_id` text,
	`sync_status` text DEFAULT 'pending' NOT NULL,
	`sync_attempts` integer DEFAULT 0 NOT NULL,
	`sync_next_at` text,
	`sync_error` text,
	`reminder_opt_in` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`cancelled_at` text,
	FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bookings_token_unique` ON `bookings` (`token`);--> statement-breakpoint
CREATE UNIQUE INDEX `bookings_active_start` ON `bookings` (`start_at`) WHERE "bookings"."status" = 'confirmed';--> statement-breakpoint
CREATE INDEX `bookings_start` ON `bookings` (`start_at`);--> statement-breakpoint
CREATE INDEX `bookings_phone` ON `bookings` (`client_phone`);--> statement-breakpoint
CREATE INDEX `bookings_sync` ON `bookings` (`sync_status`,`sync_next_at`);--> statement-breakpoint
CREATE TABLE `closures` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`date` text NOT NULL,
	`note` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `closures_date_unique` ON `closures` (`date`);--> statement-breakpoint
CREATE TABLE `hours` (
	`weekday` integer PRIMARY KEY NOT NULL,
	`open` text NOT NULL,
	`close` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `reminders` (
	`id` text PRIMARY KEY NOT NULL,
	`booking_id` text NOT NULL,
	`send_at` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`last_error` text,
	`next_attempt_at` text NOT NULL,
	`sent_at` text,
	FOREIGN KEY (`booking_id`) REFERENCES `bookings`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `reminders_booking_id_unique` ON `reminders` (`booking_id`);--> statement-breakpoint
CREATE INDEX `reminders_due` ON `reminders` (`status`,`next_attempt_at`);--> statement-breakpoint
CREATE TABLE `services` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name_fr` text NOT NULL,
	`name_ar` text NOT NULL,
	`minutes` integer NOT NULL,
	`active` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
