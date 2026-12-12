CREATE TYPE "public"."app_event_name" AS ENUM('account_created', 'first_feed_added', 'first_opml_import_completed', 'first_summary_viewed', 'first_kb_search', 'digest_email_sent', 'alert_email_sent');--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "app_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" "app_event_name" NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"metadata" jsonb
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "llm_usage" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"purpose" text NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"prompt_tokens" integer DEFAULT 0 NOT NULL,
	"completion_tokens" integer DEFAULT 0 NOT NULL,
	"estimated_cost_usd" real,
	"latency_ms" integer,
	"audio_minutes" real,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "app_events" ADD CONSTRAINT "app_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "llm_usage" ADD CONSTRAINT "llm_usage_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "app_events_user_name_idx" ON "app_events" USING btree ("user_id","name");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "app_events_name_occurred_at_idx" ON "app_events" USING btree ("name","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "app_events_first_once_unique" ON "app_events" USING btree ("user_id","name") WHERE name not in ('digest_email_sent', 'alert_email_sent');--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "llm_usage_created_at_idx" ON "llm_usage" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "llm_usage_user_id_idx" ON "llm_usage" USING btree ("user_id");