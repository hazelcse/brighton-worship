-- People a personal session is shared with: they see and edit it like its owner, but only the owner
-- deletes it or chooses who it's shared with.
CREATE TABLE IF NOT EXISTS "public"."worship_session_shares" (
    "session_id" "uuid" NOT NULL REFERENCES "public"."worship_sessions"("id") ON DELETE CASCADE,
    "member_id" "uuid" NOT NULL REFERENCES "public"."profiles"("id") ON DELETE CASCADE,
    "created_at" timestamp with time zone NOT NULL DEFAULT "now"(),
    PRIMARY KEY ("session_id", "member_id")
);
CREATE INDEX IF NOT EXISTS "worship_session_shares_member" ON "public"."worship_session_shares" ("member_id");

-- Only reached through the app's server (no policies).
ALTER TABLE "public"."worship_session_shares" OWNER TO "postgres";
ALTER TABLE "public"."worship_session_shares" ENABLE ROW LEVEL SECURITY;
GRANT ALL ON TABLE "public"."worship_session_shares" TO "service_role";
