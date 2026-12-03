-- At most 5 personal sessions per person at a time (ones they made; shared ones don't count). Here as
-- well as in the app, so two made at the same moment can't go over. Same number as
-- MAX_PERSONAL_SESSIONS (web/src/lib/personal-session.ts).
CREATE OR REPLACE FUNCTION "public"."personal_session_limit"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
begin
  if new.owner_id is not null then
    perform pg_advisory_xact_lock(hashtext('personal_session_limit'), hashtext(new.owner_id::text));
    if (select count(*) from worship_sessions where owner_id = new.owner_id) >= 5 then
      raise exception 'personal_session_limit';
    end if;
  end if;
  return new;
end $$;
REVOKE ALL ON FUNCTION "public"."personal_session_limit"() FROM PUBLIC, "anon", "authenticated";

DROP TRIGGER IF EXISTS "worship_sessions_personal_limit" ON "public"."worship_sessions";
CREATE TRIGGER "worship_sessions_personal_limit" BEFORE INSERT ON "public"."worship_sessions"
    FOR EACH ROW EXECUTE FUNCTION "public"."personal_session_limit"();
