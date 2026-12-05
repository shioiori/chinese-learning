CREATE TABLE `assessment_answers` (
	`assessment_id` integer NOT NULL,
	`idx` integer NOT NULL,
	`correct` integer NOT NULL,
	`answer_json` text,
	`time_ms` integer,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	PRIMARY KEY(`assessment_id`, `idx`),
	FOREIGN KEY (`assessment_id`) REFERENCES `assessments`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `assessments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`kind` text NOT NULL,
	`unit_id` integer,
	`level` integer NOT NULL,
	`status` text DEFAULT 'in_progress' NOT NULL,
	`plan_json` text NOT NULL,
	`total` integer NOT NULL,
	`score` integer,
	`sections_json` text,
	`outcome_json` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`completed_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`unit_id`) REFERENCES `units`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `assessments_user_kind_idx` ON `assessments` (`user_id`,`kind`,`status`);--> statement-breakpoint
CREATE TABLE `review_units` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`unit_id` integer NOT NULL,
	`assessment_id` integer,
	`word_ids_json` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`resolved_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`unit_id`) REFERENCES `units`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`assessment_id`) REFERENCES `assessments`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `review_units_user_status_idx` ON `review_units` (`user_id`,`status`);--> statement-breakpoint
CREATE TABLE `skill_level_changes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`skill` text NOT NULL,
	`old_level` integer NOT NULL,
	`new_level` integer NOT NULL,
	`assessment_id` integer,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`assessment_id`) REFERENCES `assessments`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `skill_level_changes_user_idx` ON `skill_level_changes` (`user_id`,`skill`,`id`);--> statement-breakpoint
CREATE TABLE `tts_audio` (
	`text` text PRIMARY KEY NOT NULL,
	`r2_key` text NOT NULL,
	`status` text NOT NULL,
	`model` text,
	`bytes` integer,
	`attempts` integer DEFAULT 1 NOT NULL,
	`error` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL
);
