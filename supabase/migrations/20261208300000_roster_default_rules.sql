-- A roster keeps the team's default rules as they were when it was generated, so adding, editing,
-- switching off or deleting a default rule later (or changing a permanent rule's weight) doesn't
-- change rosters already generated: their rule lists, problems and hand-edit checks stay as they were.
--
-- `default_rules` is an array of the default roster_rules rows (roster_id null), switched-off ones
-- included: [{ id, hard, weight, enabled, permanent, template, params, created_at }, ...].
-- Null = never generated: the team's current defaults apply. A roster's own rules (roster_id set)
-- aren't copied; they only ever apply to that roster.
--
-- Generating a draft again takes the current defaults and replaces the copy. A revision of a
-- published roster copies the published roster's copy.
ALTER TABLE "public"."rosters"
  ADD COLUMN IF NOT EXISTS "default_rules" "jsonb"
    CONSTRAINT "rosters_default_rules_array" CHECK ("default_rules" IS NULL OR "jsonb_typeof"("default_rules") = 'array');

-- Rosters generated before this: the closest we have is today's defaults.
UPDATE "public"."rosters" r
SET "default_rules" = coalesce((
  SELECT "jsonb_agg"("jsonb_build_object"(
           'id', x."id", 'hard', x."hard", 'weight', x."weight", 'enabled', x."enabled",
           'permanent', x."permanent", 'template', x."template", 'params', x."params", 'created_at', x."created_at")
         ORDER BY x."permanent" DESC, x."created_at")
  FROM "public"."roster_rules" x
  WHERE x."team_id" = r."team_id" AND x."roster_id" IS NULL
), '[]'::"jsonb")
WHERE r."generated_at" IS NOT NULL AND r."default_rules" IS NULL;
