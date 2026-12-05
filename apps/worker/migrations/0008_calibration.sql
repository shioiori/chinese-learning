CREATE TABLE `path_calibrations` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`week_start` text NOT NULL,
	`old_quota` integer NOT NULL,
	`new_quota` integer NOT NULL,
	`decision` text NOT NULL,
	`status` text NOT NULL,
	`stats_json` text NOT NULL,
	`path_id` integer,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`resolved_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`path_id`) REFERENCES `learning_paths`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `path_calibrations_user_week_uq` ON `path_calibrations` (`user_id`,`week_start`);