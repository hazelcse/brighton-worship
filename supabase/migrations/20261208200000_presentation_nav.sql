-- Settings › Display › Presentation Mode, per person: how presentation mode moves through the
-- songsheets. scroll (one long scroll), tap (tap the left or right third to flip a page) or swipe
-- (swipe left or right to flip a page).
ALTER TABLE "public"."profiles"
    ADD COLUMN IF NOT EXISTS "presentation_nav" text NOT NULL DEFAULT 'scroll' CHECK ("presentation_nav" IN ('scroll', 'tap', 'swipe'));
