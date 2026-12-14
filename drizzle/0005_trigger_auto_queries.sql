ALTER TABLE "triggers" ADD COLUMN "auto_queries" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "triggers" ADD COLUMN "auto_queries_at" timestamp with time zone;