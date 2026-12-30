ALTER TABLE `channels` ADD `kind` text DEFAULT 'interpreted' NOT NULL;--> statement-breakpoint
ALTER TABLE `channels` ADD `voice_source_id` integer REFERENCES channels(id);--> statement-breakpoint
ALTER TABLE `channels` ADD `voice_language` text;--> statement-breakpoint
ALTER TABLE `channels` ADD `voice_name` text;--> statement-breakpoint
ALTER TABLE `channels` ADD `voice_muted` integer DEFAULT false NOT NULL;