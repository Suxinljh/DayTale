CREATE TABLE `account_deletions` (
	`user_id` text PRIMARY KEY NOT NULL,
	`requested_at` integer NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`attempt_count` integer DEFAULT 0 NOT NULL,
	`next_attempt_at` integer DEFAULT 0 NOT NULL,
	`last_error` text,
	`finished_at` integer
);
--> statement-breakpoint
CREATE INDEX `idx_account_deletions_due` ON `account_deletions` (`status`,`next_attempt_at`);