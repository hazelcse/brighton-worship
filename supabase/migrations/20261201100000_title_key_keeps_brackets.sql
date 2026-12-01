-- A song's title_key now ignores only a key in brackets, "Forever (G)". Other brackets tell songs
-- apart: "Forever (Sing Praise)", "I Believe (Phil Wickham)". Recalculates the saved keys to match
-- ingest.title_key (worker) and updateSongDetails (web); titles are not changed. Safe to run twice.
WITH "recalculated" AS (
    SELECT "id", btrim(regexp_replace(regexp_replace(regexp_replace(lower("title"),
        '\s*\(\s*(?:key\s*(?:of)?\s*:?\s*)?(?:[a-g][#b]?m?(?:\s*[-–—,/→>]+\s*[a-g][#b]?m?)*|nns)\s*\)', '', 'g'),
        '[^\w\s]', '', 'g'),
        '\s+', ' ', 'g')) AS "new_key"
    FROM "public"."songs"
)
UPDATE "public"."songs" AS "s"
SET "title_key" = "r"."new_key"
FROM "recalculated" AS "r"
WHERE "r"."id" = "s"."id" AND "s"."title_key" IS DISTINCT FROM "r"."new_key";
