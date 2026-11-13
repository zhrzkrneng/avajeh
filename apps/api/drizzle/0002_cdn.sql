ALTER TABLE "books" ADD COLUMN "cover_remote" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "media_files" ADD COLUMN "cdn_prefix" text;