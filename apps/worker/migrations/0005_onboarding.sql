CREATE TABLE `learning_paths` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`start_level` integer NOT NULL,
	`target_level` integer NOT NULL,
	`target_date` text,
	`daily_new_quota` integer NOT NULL,
	`daily_minutes` integer NOT NULL,
	`path_json` text NOT NULL,
	`version` integer NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `learning_paths_user_version_uq` ON `learning_paths` (`user_id`,`version`);--> statement-breakpoint
CREATE TABLE `onboarding_surveys` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`answers_json` text NOT NULL,
	`completed_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `onboarding_surveys_user_uq` ON `onboarding_surveys` (`user_id`);--> statement-breakpoint
CREATE TABLE `placement_attempts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`question_id` integer NOT NULL,
	`correct` integer NOT NULL,
	`answer_json` text,
	`time_ms` integer,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`question_id`) REFERENCES `placement_questions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `placement_attempts_user_question_uq` ON `placement_attempts` (`user_id`,`question_id`);--> statement-breakpoint
CREATE INDEX `placement_attempts_user_idx` ON `placement_attempts` (`user_id`,`id`);--> statement-breakpoint
CREATE TABLE `placement_results` (
	`user_id` integer PRIMARY KEY NOT NULL,
	`overall_level` integer NOT NULL,
	`skill_levels_json` text NOT NULL,
	`est_known_words_json` text NOT NULL,
	`completed_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `user_progress` (
	`user_id` integer PRIMARY KEY NOT NULL,
	`current_path_id` integer,
	`current_unit_id` integer,
	`placement_done` integer DEFAULT false NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`current_path_id`) REFERENCES `learning_paths`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`current_unit_id`) REFERENCES `units`(`id`) ON UPDATE no action ON DELETE no action
);
