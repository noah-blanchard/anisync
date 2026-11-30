CREATE TABLE `companion` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text,
	`born_at` integer NOT NULL,
	`stage_seen` integer DEFAULT 0 NOT NULL,
	`pets` integer DEFAULT 0 NOT NULL
);
