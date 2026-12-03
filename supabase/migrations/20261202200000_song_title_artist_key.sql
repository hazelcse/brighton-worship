-- A song is identified by its title AND artist: "敬拜的心" by Matt Redman and "敬拜的心" by
-- 约书亚乐团 are two songs. title_key is written by the app (worker ingest.title_key / the song
-- edit form); artist_key follows the artist column ('' when there's none).
--
-- Run worker/scripts/strip_artist_from_titles.py --apply first if any song's title still carries
-- its artist ("Hosanna (Hillsong United)"), otherwise two songs could clash here.
ALTER TABLE "public"."songs"
    ADD COLUMN IF NOT EXISTS "artist_key" "text" GENERATED ALWAYS AS (
        "lower"("btrim"("regexp_replace"("regexp_replace"(COALESCE("artist", ''::"text"), '[[:punct:]]'::"text", ''::"text", 'g'::"text"), '\s+'::"text", ' '::"text", 'g'::"text")))
    ) STORED;

DROP INDEX IF EXISTS "public"."songs_title_key";

CREATE UNIQUE INDEX IF NOT EXISTS "songs_title_artist_key" ON "public"."songs" USING "btree" ("title_key", "artist_key");
