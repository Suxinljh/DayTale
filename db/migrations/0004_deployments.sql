CREATE TABLE `deployments` (
	`id` text PRIMARY KEY NOT NULL,
	`version` text NOT NULL,
	`worker_version_id` text,
	`deployed_at` integer NOT NULL,
	`head_sha` text,
	`commits` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_deployments_deployed` ON `deployments` (`deployed_at`);