-- Sharing a personal session tells whoever it's shared with, in their inbox (kind session_shared):
-- actor_id shared it, member_id is who it's shared with, detail is the session's name then, and
-- plan_id is the session (its notice goes when the session's deleted, or when it's unshared).
alter table public.roster_updates add column if not exists plan_id uuid references public.worship_sessions(id) on delete cascade;

alter table public.roster_updates drop constraint roster_updates_kind_check;
alter table public.roster_updates add constraint roster_updates_kind_check check (kind = any (array[
  'declined', 'asked', 'posted', 'taken', 'refused', 'cancelled', 'swap_proposed', 'swap_declined', 'swapped',
  'band_role_asked', 'band_role_taken', 'band_role_refused', 'band_role_missing', 'session_updated',
  'roster_added', 'roster_removed', 'roster_part_changed', 'roster_session_changed', 'roster_band_changed',
  'member_added', 'member_removed', 'service_linked', 'service_unlinked',
  'takeover_offered', 'takeover_declined', 'session_shared'
]));

create index if not exists roster_updates_session_shared_idx on public.roster_updates (member_id, created_at desc) where kind = 'session_shared';
