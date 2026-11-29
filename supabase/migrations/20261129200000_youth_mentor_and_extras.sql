-- Youth Worship: adult mentors, pre-service and ministry time.
--
-- Adult mentor is a new role members can have (team_members.instruments). Each Saturday service
-- rosters one, and whoever is on as adult mentor isn't also a worship leader, vocalist or musician
-- there (one part per person per session, as for every part).
--
-- Pre-service (1 singer, 1 AG) and ministry time (1 singer, 1 AG, 1 keys) are picked after the
-- roster is generated, from that Saturday's band (web/src/lib/session-extras.ts), and stored on
-- the session (roster_sessions.extras). They aren't extra services: the generator never sees them.

alter table public.team_members drop constraint team_members_instruments_valid;
alter table public.team_members add constraint team_members_instruments_valid check (instruments <@ array[
  'keys', 'synth/pads', 'electric guitar', 'acoustic guitar', 'bass', 'drums', 'worship leader', 'vocalist', 'band leader',
  'adult mentor',
  'media ic', 'wide angle cam', 'close up cam', 'roving cam',
  'director', 'video mixer', 'projectionist', 'lights', 'soundboard'
]::text[]);

alter table public.roster_sessions add column extras jsonb not null default '{}'::jsonb;

update public.teams set config = config || '{
  "roles": ["keys", "synth/pads", "electric guitar", "acoustic guitar", "bass", "drums", "worship leader", "vocalist", "band leader", "adult mentor"],
  "compositions": {"saturday": {"worship leader": 1, "vocalist": 2, "keys": 1, "band leader": 1, "electric guitar": 1, "acoustic guitar": 1, "bass": 1, "drums": 1, "adult mentor": 1}},
  "extras": {"saturday": {
    "pre_service": {"vocals": 1, "acoustic guitar": 1},
    "ministry_time": {"vocals": 1, "acoustic guitar": 1, "keys": 1}
  }}
}'::jsonb where slug = 'youth-worship';

-- Youth Worship's draft rosters not generated yet: their Saturday services need an adult mentor too.
-- (Generated drafts and published rosters keep their bands; add one to a session there by hand.)
update public.roster_sessions s
set composition = s.composition || '{"adult mentor": 1}'::jsonb
from public.rosters r, public.teams t
where r.id = s.roster_id and t.id = r.team_id and t.slug = 'youth-worship'
  and r.status = 'draft' and r.generated_at is null and s.kind = 'saturday';
