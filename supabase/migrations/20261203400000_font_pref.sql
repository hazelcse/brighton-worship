-- Settings › Display › Font type, per person: classic (Geist and Cormorant Garamond) or mono (Spline Sans Mono).
ALTER TABLE "public"."profiles"
    ADD COLUMN IF NOT EXISTS "font" text NOT NULL DEFAULT 'classic' CHECK ("font" IN ('mono', 'classic'));
