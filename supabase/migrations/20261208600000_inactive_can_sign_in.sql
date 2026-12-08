-- Inactive members keep using their accounts: "inactive" now only means they aren't rostered from
-- now on, aren't offered for covers and don't get team emails. They stay on rosters they're already
-- on, and can still sign in with the permissions their groups give them.

create or replace function public.team_permissions(p_user_id uuid, p_team_id uuid) returns setof text
  language sql stable security definer
  set search_path to ''
as $$
  with me as (
    select pr.is_developer or pr.is_root or coalesce(tm.is_lead, false) as is_all,
           pr.is_developer or pr.is_root as is_super,
           tm.user_id is not null or pr.is_developer or pr.is_root as is_member
    from public.profiles pr
    left join public.team_members tm on tm.user_id = pr.id and tm.team_id = p_team_id
    where pr.id = p_user_id
  ),
  ceiling as (select permission_ceiling as keys from public.teams where id = p_team_id),
  granted as (
    select p.key from public.permissions p, me where me.is_all
    union
    select gp.permission_key
    from public.user_groups ug
    join public.groups g on g.id = ug.group_id and g.team_id = p_team_id
    join public.group_permissions gp on gp.group_id = ug.group_id, me
    where ug.user_id = p_user_id and not me.is_all
    union
    select o.permission_key
    from public.user_permission_overrides o, me
    where o.user_id = p_user_id and o.team_id = p_team_id and o.effect = 'allow' and not me.is_all
  )
  select g.key
  from granted g, me, ceiling c
  where me.is_member
    and (c.keys is null or g.key = any (c.keys))
    and (me.is_super or not exists (
      select 1 from public.user_permission_overrides d
      where d.user_id = p_user_id and d.team_id = p_team_id and d.permission_key = g.key and d.effect = 'deny'
    ));
$$;

-- Making someone inactive used to ban their login: lift those bans.
update auth.users u set banned_until = null
from public.profiles p
where p.id = u.id and not p.is_active and u.banned_until is not null;
