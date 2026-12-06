-- A person's own handwriting on a session's songsheets, in presentation mode (pen, highlighter,
-- eraser). Only they see it. One row per person per songsheet: `sheet` is the session item's id (with
-- "-to" for the second copy of a song that changes key), or "own" for their uploaded own set.
--
-- `fingerprint`: what the songsheet was when they wrote on it (the song, its key, the file or the
-- customised sheet's version). Once the worship leader changes any of that, the fingerprint no longer
-- matches and that songsheet starts clean; every other song keeps its notes. The next stroke replaces
-- the row.
--
-- `pages`: one list of strokes per page, in the order drawn, positions as fractions of the page's width
-- (lib/annotations.ts). Deleted with the session.
CREATE TABLE IF NOT EXISTS "public"."session_annotations" (
    "session_id" "uuid" NOT NULL REFERENCES "public"."worship_sessions"("id") ON DELETE CASCADE,
    "member_id" "uuid" NOT NULL REFERENCES "public"."profiles"("id") ON DELETE CASCADE,
    "sheet" "text" NOT NULL,
    "fingerprint" "text" NOT NULL,
    "pages" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "updated_at" timestamp with time zone NOT NULL DEFAULT "now"(),
    PRIMARY KEY ("session_id", "member_id", "sheet")
);

-- Only reached through the app's server (no policies).
ALTER TABLE "public"."session_annotations" OWNER TO "postgres";
ALTER TABLE "public"."session_annotations" ENABLE ROW LEVEL SECURITY;
GRANT ALL ON TABLE "public"."session_annotations" TO "service_role";
