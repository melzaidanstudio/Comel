ALTER TABLE "posts" ADD COLUMN "replies" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "revision_replies" jsonb DEFAULT '[]'::jsonb NOT NULL;