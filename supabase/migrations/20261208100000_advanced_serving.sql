-- Advanced config (Team › edit member): where someone can serve, per instrument and per service
-- type, instead of one EM/CM share and one "serves at" for everything.
--
-- `advanced` turns it on for this person on this team. `advanced_serving` holds the settings:
--   { "<instrument>": { "sunday": <EM %> | null, "pnp": <EM %> | null }, ... }
-- An instrument listed is rostered for (orange); one left out is played but not rostered for. Under
-- it, "sunday" (Sunday services: every session that isn't a P&P) and "pnp" (P&P) are present when
-- they can serve there, absent when they can't. The number is their EM share for that instrument
-- at that service type (100 = EM only, 0 = CM only), like em_percent; null = no EM/CM preference.
--
-- With `advanced` on, the app still saves no_roster_roles, serves and em_percent as a summary of
-- these settings (anything that only needs the person, not the instrument, keeps reading those).
-- Turning `advanced` off keeps `advanced_serving` (ignored) so turning it on again brings it back.
ALTER TABLE "public"."team_members"
  ADD COLUMN IF NOT EXISTS "advanced" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "advanced_serving" "jsonb"
    CONSTRAINT "team_members_advanced_serving_object" CHECK ("advanced_serving" IS NULL OR "jsonb_typeof"("advanced_serving") = 'object');
