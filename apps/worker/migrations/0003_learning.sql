CREATE TABLE `attempts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`session_id` integer,
	`question_id` integer,
	`srs_card_id` integer,
	`exercise_type` text NOT NULL,
	`item_type` text NOT NULL,
	`item_id` integer NOT NULL,
	`correct` integer NOT NULL,
	`rating` integer,
	`answer_json` text,
	`time_ms` integer,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`srs_card_id`) REFERENCES `srs_cards`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `attempts_user_created_idx` ON `attempts` (`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `srs_cards` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`item_type` text NOT NULL,
	`item_id` integer NOT NULL,
	`skill` text NOT NULL,
	`fsrs_state_json` text NOT NULL,
	`due_at` integer NOT NULL,
	`last_review_at` integer,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `srs_cards_user_item_skill_uq` ON `srs_cards` (`user_id`,`item_type`,`item_id`,`skill`);--> statement-breakpoint
CREATE INDEX `srs_cards_user_skill_due_idx` ON `srs_cards` (`user_id`,`skill`,`due_at`);--> statement-breakpoint
CREATE TABLE `user_items` (
	`user_id` integer NOT NULL,
	`item_type` text NOT NULL,
	`item_id` integer NOT NULL,
	`status` text DEFAULT 'new' NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	PRIMARY KEY(`user_id`, `item_type`, `item_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
