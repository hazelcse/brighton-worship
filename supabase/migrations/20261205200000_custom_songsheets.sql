-- A worship leader's customised songsheet for a song in one session: the lyric and chord box
-- sections they picked from its songsheet(s), in order. When set, it's the song's songsheet for the
-- band (made into a PDF in the songsheet format), in place of the library's.
ALTER TABLE "public"."worship_session_items" ADD COLUMN IF NOT EXISTS "custom_sheet" "jsonb";

CREATE OR REPLACE FUNCTION "public"."save_worship_session_plan"("p_session_id" "uuid", "p_user_id" "uuid", "p_plan" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  sec jsonb;
  itm jsonb;
  si integer := 0;
  ii integer;
begin
  delete from worship_session_sections where session_id = p_session_id;
  for sec in select * from jsonb_array_elements(coalesce(p_plan, '[]'::jsonb)) loop
    insert into worship_session_sections (id, session_id, name, position)
    values ((sec->>'id')::uuid, p_session_id, coalesce(nullif(trim(sec->>'name'), ''), 'Section'), si);
    ii := 0;
    for itm in select * from jsonb_array_elements(coalesce(sec->'items', '[]'::jsonb)) loop
      insert into worship_session_items
        (id, section_id, position, kind, song_id, lead_id, title, type, bpm, key, transpose_to, artist, sequence, custom_elements, links, notes, sheet, lead_name, secondary, custom_sheet)
      values (
        (itm->>'id')::uuid,
        (sec->>'id')::uuid,
        ii,
        coalesce(itm->>'kind', 'song'),
        nullif(itm->>'song_id', '')::uuid,
        nullif(itm->>'lead_id', '')::uuid,
        coalesce(itm->>'title', ''),
        nullif(itm->>'type', '')::song_type,
        nullif(itm->>'bpm', '')::numeric,
        nullif(itm->>'key', ''),
        nullif(itm->>'transpose_to', ''),
        nullif(itm->>'artist', ''),
        case when jsonb_typeof(itm->'sequence') = 'array' then itm->'sequence' end,
        case when jsonb_typeof(itm->'custom_elements') = 'array'
             then array(select jsonb_array_elements_text(itm->'custom_elements')) else '{}' end,
        case when jsonb_typeof(itm->'links') = 'array' then itm->'links' end,
        coalesce(itm->>'notes', ''),
        case when jsonb_typeof(itm->'sheet') = 'object' then itm->'sheet' end,
        nullif(trim(itm->>'lead_name'), ''),
        coalesce((itm->>'secondary')::boolean, false),
        case when jsonb_typeof(itm->'custom_sheet') = 'object' then itm->'custom_sheet' end
      );
      ii := ii + 1;
    end loop;
    si := si + 1;
  end loop;
  update worship_sessions set updated_at = now(), updated_by = p_user_id where id = p_session_id;
end;
$$;
