-- Repeating absences ("Weekly on Wednesday", "Every weekday"…, like Google Calendar's menu). A
-- repeating absence is saved as ordinary absences, one per run of days (runs that touch are joined),
-- so everything that reads absences works as before. They share a `series_id`, so the whole series
-- can be deleted together, and `repeat_label` says how it repeats ("Weekly on Wednesday, until
-- 30 Mar 2027") for the absence's popup. Both null for an absence that doesn't repeat.
ALTER TABLE "public"."absences"
  ADD COLUMN IF NOT EXISTS "series_id" "uuid",
  ADD COLUMN IF NOT EXISTS "repeat_label" "text" CONSTRAINT "absences_repeat_label_check" CHECK ("char_length"("repeat_label") <= 120);

CREATE INDEX IF NOT EXISTS "absences_series_id_idx" ON "public"."absences" ("series_id") WHERE "series_id" IS NOT NULL;
