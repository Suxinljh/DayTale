ALTER TABLE `albums` ADD `trash_root_id` text;--> statement-breakpoint
ALTER TABLE `assets` ADD `trash_root_id` text;--> statement-breakpoint
CREATE INDEX `idx_assets_trash_root` ON `assets` (`trash_root_id`);--> statement-breakpoint
ALTER TABLE `moments` ADD `trash_root_id` text;--> statement-breakpoint
CREATE INDEX `idx_moments_trash_root` ON `moments` (`trash_root_id`);