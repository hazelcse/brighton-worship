-- "stage camera" and "back camera" are gone (Main Media now has wide angle, close up and roving
-- cameras; see 20261117900000_main_media_roles.sql). Take them off everyone who still had them,
-- then stop allowing them.

update public.team_members
set instruments = array_remove(array_remove(instruments, 'stage camera'), 'back camera'),
    no_roster_roles = array_remove(array_remove(no_roster_roles, 'stage camera'), 'back camera')
where instruments && array['stage camera', 'back camera']::text[]
   or no_roster_roles && array['stage camera', 'back camera']::text[];

alter table public.team_members drop constraint team_members_instruments_valid;
alter table public.team_members add constraint team_members_instruments_valid check (instruments <@ array[
  'keys', 'synth/pads', 'electric guitar', 'acoustic guitar', 'bass', 'drums', 'worship leader', 'vocalist', 'band leader',
  'media ic', 'wide angle cam', 'close up cam', 'roving cam',
  'director', 'video mixer', 'projectionist', 'lights', 'soundboard'
]::text[]);
