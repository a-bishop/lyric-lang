ALTER TABLE `jobs` ADD `starter` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `jobs` ADD `copied_from` text;--> statement-breakpoint
CREATE UNIQUE INDEX `jobs_one_copy_each_idx` ON `jobs` (`user_id`,`copied_from`);