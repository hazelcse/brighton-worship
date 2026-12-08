-- A person's own capo on a session's songs ("Add capo" in a session's ⋮ menu). Only they see it, and
-- only in presentation mode: a capo of +3 shows that song's songsheets 3 semitones lower (the shapes
-- they play with a capo on the 3rd fret); -2 shows them 2 semitones higher. The session itself, and
-- everyone else's view of it, is unchanged.
--
-- `capos`: { <song's session item id>: n } with n from -11 to 11, never 0 (no entry: no capo). A song
-- and its secondary song share their main song's. Deleted with the session.
CREATE TABLE IF NOT EXISTS "public"."session_capos" (
    "session_id" "uuid" NOT NULL REFERENCES "public"."worship_sessions"("id") ON DELETE CASCADE,
    "member_id" "uuid" NOT NULL REFERENCES "public"."profiles"("id") ON DELETE CASCADE,
    "capos" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "updated_at" timestamp with time zone NOT NULL DEFAULT "now"(),
    PRIMARY KEY ("session_id", "member_id")
);

-- Only reached through the app's server (no policies).
ALTER TABLE "public"."session_capos" OWNER TO "postgres";
ALTER TABLE "public"."session_capos" ENABLE ROW LEVEL SECURITY;
GRANT ALL ON TABLE "public"."session_capos" TO "service_role";
