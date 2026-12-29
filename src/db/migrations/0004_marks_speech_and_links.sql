CREATE TABLE `marked_answers` (
	`job_id` text NOT NULL,
	`exercise` integer NOT NULL,
	`answer` text NOT NULL,
	`verdict` text NOT NULL,
	`correction` text NOT NULL,
	`feedback` text NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`job_id`, `exercise`),
	FOREIGN KEY (`job_id`) REFERENCES `jobs`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `paid_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `paid_requests_user_idx` ON `paid_requests` (`user_id`,`kind`,`created_at`);--> statement-breakpoint
CREATE TABLE `speech_clips` (
	`id` text PRIMARY KEY NOT NULL,
	`pcm` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `song_inputs` ADD `song_url` text;