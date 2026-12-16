CREATE TABLE "insights" (
	"id" serial PRIMARY KEY NOT NULL,
	"account_id" integer NOT NULL,
	"kind" text NOT NULL,
	"data" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "posts" (
	"id" serial PRIMARY KEY NOT NULL,
	"account_id" integer NOT NULL,
	"text" text DEFAULT '' NOT NULL,
	"topic" text DEFAULT '' NOT NULL,
	"schedule_at" timestamp with time zone,
	"status" text DEFAULT 'draft' NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"slot" jsonb,
	"review" jsonb,
	"revision" text DEFAULT '' NOT NULL,
	"repliz_schedule_id" text DEFAULT '' NOT NULL,
	"post_url" text DEFAULT '' NOT NULL,
	"error" text DEFAULT '' NOT NULL,
	"checked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "threads_accounts" ADD COLUMN "post_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "threads_accounts" ADD COLUMN "post_dry_run" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "threads_accounts" ADD COLUMN "post_auto_plan" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "threads_accounts" ADD COLUMN "posts_per_week" integer DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE "insights" ADD CONSTRAINT "insights_account_id_threads_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."threads_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_account_id_threads_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."threads_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "insights_account_id_kind_created_at_index" ON "insights" USING btree ("account_id","kind","created_at");--> statement-breakpoint
CREATE INDEX "posts_account_id_status_index" ON "posts" USING btree ("account_id","status");