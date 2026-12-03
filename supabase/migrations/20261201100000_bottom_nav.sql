-- The pages someone puts in the phone's bottom bar (chosen in Settings, up to four; the profile
-- button is always there too), as their paths in order, e.g. {/roster,/sessions,/songs}. Null: the
-- defaults for their kind of account.
ALTER TABLE "public"."profiles"
    ADD COLUMN IF NOT EXISTS "bottom_nav" text[];
