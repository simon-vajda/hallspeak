ALTER TABLE `channels` ADD `hidden` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `channels` ADD `ai_text_source_id` integer REFERENCES channels(id);--> statement-breakpoint
ALTER TABLE `channels` ADD `ai_text_language` text;--> statement-breakpoint
ALTER TABLE `events` ADD `ai_text_context` text;