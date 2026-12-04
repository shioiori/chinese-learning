CREATE TABLE `examples` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`item_type` text NOT NULL,
	`item_id` integer NOT NULL,
	`order_no` integer DEFAULT 0 NOT NULL,
	`zh` text NOT NULL,
	`pinyin` text NOT NULL,
	`vi` text NOT NULL,
	`source` text DEFAULT 'ai' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `examples_item_zh_uq` ON `examples` (`item_type`,`item_id`,`zh`);--> statement-breakpoint
CREATE TABLE `grammar_points` (
	`id` integer PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`hsk_level` integer NOT NULL,
	`order_no` integer NOT NULL,
	`category` text,
	`title` text NOT NULL,
	`structure` text NOT NULL,
	`explanation_vi` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `grammar_points_code_unique` ON `grammar_points` (`code`);--> statement-breakpoint
CREATE INDEX `grammar_level_order_idx` ON `grammar_points` (`hsk_level`,`order_no`);--> statement-breakpoint
CREATE TABLE `hanzi` (
	`char` text PRIMARY KEY NOT NULL,
	`hsk_level` integer NOT NULL,
	`first_word` text NOT NULL,
	`word_count` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `hanzi_level_idx` ON `hanzi` (`hsk_level`);--> statement-breakpoint
CREATE TABLE `placement_questions` (
	`id` integer PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`level` integer NOT NULL,
	`skill` text NOT NULL,
	`type` text NOT NULL,
	`payload_json` text NOT NULL,
	`difficulty` integer DEFAULT 2 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `placement_questions_code_unique` ON `placement_questions` (`code`);--> statement-breakpoint
CREATE INDEX `placement_level_skill_idx` ON `placement_questions` (`level`,`skill`);--> statement-breakpoint
CREATE TABLE `unit_items` (
	`unit_id` integer NOT NULL,
	`item_type` text NOT NULL,
	`item_id` integer NOT NULL,
	`order_no` integer NOT NULL,
	PRIMARY KEY(`unit_id`, `item_type`, `item_id`),
	FOREIGN KEY (`unit_id`) REFERENCES `units`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `unit_items_item_uq` ON `unit_items` (`item_type`,`item_id`);--> statement-breakpoint
CREATE TABLE `units` (
	`id` integer PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`level` integer NOT NULL,
	`order_no` integer NOT NULL,
	`title` text NOT NULL,
	`topic` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `units_code_unique` ON `units` (`code`);--> statement-breakpoint
CREATE INDEX `units_level_order_idx` ON `units` (`level`,`order_no`);