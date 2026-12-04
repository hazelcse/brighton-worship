-- A person's own edited copy of a session's songsheets (one document, kept as a PDF), shown only to
-- them, in presentation mode. One per person per session: uploading again replaces it. The file is in
-- the songsheets bucket: session-sets/<session id>/<member id>/<id>.pdf. Deleted 30 days after the
-- session's date, like attached songsheets (web/src/lib/session-sets.ts).
--
-- `pages`: the session item (song) each page of the standard set belonged to when this was uploaded,
-- in page order. Presentation mode takes page n of the uploaded set to be the same song.
CREATE TABLE IF NOT EXISTS "public"."session_own_sets" (
    "session_id" "uuid" NOT NULL REFERENCES "public"."worship_sessions"("id") ON DELETE CASCADE,
    "member_id" "uuid" NOT NULL REFERENCES "public"."profiles"("id") ON DELETE CASCADE,
    "id" "uuid" NOT NULL,
    "file_name" "text" NOT NULL,
    "pages" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "created_at" timestamp with time zone NOT NULL DEFAULT "now"(),
    PRIMARY KEY ("session_id", "member_id")
);

-- Only reached through the app's server (no policies).
ALTER TABLE "public"."session_own_sets" OWNER TO "postgres";
ALTER TABLE "public"."session_own_sets" ENABLE ROW LEVEL SECURITY;
GRANT ALL ON TABLE "public"."session_own_sets" TO "service_role";
