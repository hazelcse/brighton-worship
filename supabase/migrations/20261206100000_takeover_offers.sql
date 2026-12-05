-- "+ New takeover": someone offers to take over another person's place on a session. The person
-- whose place it is (member_id) agrees (they come off, the one offering goes on) or says no.
CREATE TABLE IF NOT EXISTS "public"."takeover_offers" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL PRIMARY KEY,
    "session_id" "uuid" NOT NULL REFERENCES "public"."roster_sessions"("id") ON DELETE CASCADE,
    -- Whose place it is, and the part they play there.
    "member_id" "uuid" NOT NULL REFERENCES "public"."profiles"("id") ON DELETE CASCADE,
    "role" "text" NOT NULL,
    -- Who's offering to take it over.
    "offered_by" "uuid" NOT NULL REFERENCES "public"."profiles"("id") ON DELETE CASCADE,
    "status" "text" DEFAULT 'open'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "closed_at" timestamp with time zone,
    CONSTRAINT "takeover_offers_status_check" CHECK (("status" = ANY (ARRAY['open'::"text", 'accepted'::"text", 'declined'::"text", 'cancelled'::"text"])))
);
-- One open offer per person per place.
CREATE UNIQUE INDEX IF NOT EXISTS "takeover_offers_one_open" ON "public"."takeover_offers" ("session_id", "member_id", "offered_by") WHERE ("status" = 'open'::"text");
CREATE INDEX IF NOT EXISTS "takeover_offers_open" ON "public"."takeover_offers" ("status", "session_id");

-- Only reached through the app's server (no policies).
ALTER TABLE "public"."takeover_offers" OWNER TO "postgres";
ALTER TABLE "public"."takeover_offers" ENABLE ROW LEVEL SECURITY;
GRANT ALL ON TABLE "public"."takeover_offers" TO "service_role";

-- The inbox: an offer made (told to the person whose place it is) and one turned down (told to
-- whoever offered). Agreeing logs the usual "taken".
alter table public.roster_updates drop constraint roster_updates_kind_check;
alter table public.roster_updates add constraint roster_updates_kind_check check (kind = any (array[
  'declined', 'asked', 'posted', 'taken', 'refused', 'cancelled', 'swap_proposed', 'swap_declined', 'swapped',
  'band_role_asked', 'band_role_taken', 'band_role_refused', 'band_role_missing', 'session_updated',
  'roster_added', 'roster_removed', 'roster_part_changed', 'roster_session_changed', 'roster_band_changed',
  'member_added', 'member_removed', 'service_linked', 'service_unlinked',
  'takeover_offered', 'takeover_declined'
]));
