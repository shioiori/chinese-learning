CREATE TABLE `words` (
	`id` integer PRIMARY KEY NOT NULL,
	`hanzi` text NOT NULL,
	`traditional` text NOT NULL,
	`pinyin` text NOT NULL,
	`pinyin_numbered` text NOT NULL,
	`meaning_en` text NOT NULL,
	`meaning_vi` text,
	`vi_reviewed` integer DEFAULT false NOT NULL,
	`pos` text,
	`hsk_level` integer NOT NULL,
	`hsk_level_2021` integer,
	`frequency` integer,
	`alt_forms_json` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `words_hanzi_unique` ON `words` (`hanzi`);--> statement-breakpoint
CREATE INDEX `words_level_freq_idx` ON `words` (`hsk_level`,`frequency`);