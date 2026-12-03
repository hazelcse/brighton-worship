-- Personal sessions: ones people make for themselves. They belong to one account (owner_id), aren't
-- on a roster, have no date, and their band is typed in ([{ "role", "name" }]) rather than rostered.
ALTER TABLE "public"."worship_sessions"
    ADD COLUMN IF NOT EXISTS "owner_id" "uuid" REFERENCES "public"."profiles"("id") ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS "personal_band" "jsonb" NOT NULL DEFAULT '[]'::"jsonb",
    ALTER COLUMN "date" DROP NOT NULL;

-- Either a service on a date, or someone's own with neither a date nor a roster session.
ALTER TABLE "public"."worship_sessions" DROP CONSTRAINT IF EXISTS "worship_sessions_personal_check";
ALTER TABLE "public"."worship_sessions" ADD CONSTRAINT "worship_sessions_personal_check" CHECK (
    ("owner_id" IS NULL AND "date" IS NOT NULL)
    OR ("owner_id" IS NOT NULL AND "date" IS NULL AND "roster_session_id" IS NULL AND "status" = 'draft')
);

CREATE INDEX IF NOT EXISTS "worship_sessions_owner" ON "public"."worship_sessions" ("owner_id");
