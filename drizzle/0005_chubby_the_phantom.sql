CREATE TYPE "public"."digest_cadence" AS ENUM('weekly', 'daily');--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "alert_emails" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	"episode_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"match_count" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "episode_interest_matches" ADD COLUMN "alerted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "alert_emails_opt_in" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "digest_cadence" "digest_cadence" DEFAULT 'weekly' NOT NULL;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "alert_emails" ADD CONSTRAINT "alert_emails_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "alert_emails_user_sent_at_idx" ON "alert_emails" USING btree ("user_id","sent_at");