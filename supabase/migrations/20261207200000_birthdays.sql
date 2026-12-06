-- A person's birthday, as month and day only ("MM-DD", no year), set by their team lead on the
-- member form. On the day, their home page's countdown box wishes them a happy birthday. The
-- person's, like their name and gender: every team they're on sees the same one.
ALTER TABLE "public"."profiles"
  ADD COLUMN IF NOT EXISTS "birthday" "text"
  CONSTRAINT "profiles_birthday_check" CHECK ("birthday" ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$');
