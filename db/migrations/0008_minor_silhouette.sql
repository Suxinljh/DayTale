CREATE TABLE `app_releases` (
	`id` text PRIMARY KEY NOT NULL,
	`platform` text DEFAULT 'android' NOT NULL,
	`channel` text DEFAULT 'stable' NOT NULL,
	`version_code` integer NOT NULL,
	`version_name` text NOT NULL,
	`object_key` text NOT NULL,
	`size` integer NOT NULL,
	`sha256` text NOT NULL,
	`notes` text,
	`revoked_at` integer,
	`published_at` integer NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_app_releases_lookup` ON `app_releases` (`platform`,`channel`,`version_code`);