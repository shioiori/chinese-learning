DROP TABLE `notification_log`;--> statement-breakpoint
DROP TABLE `push_subscriptions`;--> statement-breakpoint
ALTER TABLE `users` DROP COLUMN `notify_reminder`;--> statement-breakpoint
ALTER TABLE `users` DROP COLUMN `notify_completed`;