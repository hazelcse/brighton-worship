-- Settings › Display: light or dark mode, and the text size (small, default or large), per person.
ALTER TABLE "public"."profiles"
    ADD COLUMN IF NOT EXISTS "theme" text NOT NULL DEFAULT 'light' CHECK ("theme" IN ('light', 'dark')),
    ADD COLUMN IF NOT EXISTS "text_size" text NOT NULL DEFAULT 'default' CHECK ("text_size" IN ('small', 'default', 'large'));
