"use server";

import { overseesLeads, requirePermissionsManager } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { membership, teamMemberIds } from "@/lib/teams";
import { byCategory, loadGroups, loadPermissionCatalogue } from "./data";

export type AccessPermission = {
  key: string;
  description: string;
  /** They have it now (groups, overrides, or being the lead). */
  has: boolean;
  /** The groups that give it to them. */
  from: string[];
  override: "allow" | "deny" | null;
};

export type UserAccess = {
  name: string;
  isLead: boolean;
  isDeveloper: boolean;
  /** An ordinary member whose overrides the viewer may change. */
  editable: boolean;
  /** The lead, and the viewer oversees leads (root, a developer, the observer): can deny the lead permissions. */
  leadEditable: boolean;
  /** The lead's row, for the lead themself or someone above them: hand the lead over. */
  canTransfer: boolean;
  /** Root / a developer acting for the lead: the lead's name (TransferLead's currentLead). Null when it's the lead. */
  currentLead: string | null;
  /** Who the lead can go to (active members other than the lead). */
  others: { id: string; name: string }[];
  groups: { id: string; name: string }[];
  categories: [string, AccessPermission[]][];
};

/**
 * One person's access, for the dropdown under their row in Manage permissions (which replaced their
 * own page, 1 Dec 2026). The same data and rules that page used.
 */
export async function loadUserAccess(userId: string): Promise<{ ok: true; access: UserAccess } | { ok: false; message: string }> {
  try {
    const me = await requirePermissionsManager();
    if (!me.can("users.view") && !me.observerManagesPermissions) return { ok: false, message: "You can't see people's access." };
    const admin = createAdminClient();
    const [{ data: user }, groups, catalogue, { data: memberships }, { data: overrides }, { data: effective }, { data: groupPerms }, place] =
      await Promise.all([
        admin.from("profiles").select("id, email, full_name, is_developer").eq("id", userId).maybeSingle(),
        loadGroups(me.team.id),
        loadPermissionCatalogue(me.team.id),
        admin.from("user_groups").select("group_id").eq("user_id", userId),
        admin.from("user_permission_overrides").select("permission_key, effect").eq("user_id", userId).eq("team_id", me.team.id),
        admin.rpc("team_permissions", { p_user_id: userId, p_team_id: me.team.id }),
        admin.from("group_permissions").select("group_id, permission_key"),
        membership(me.team.id, userId),
      ]);
    if (!user || !place) return { ok: false, message: "They aren't on this team." };

    const isLead = place.isLead;
    const isDeveloper = Boolean(user.is_developer);
    const name = (user.full_name as string) || (user.email as string);
    const memberOf = new Set((memberships ?? []).map((m) => m.group_id as string));
    const overrideOf = new Map((overrides ?? []).map((o) => [o.permission_key as string, o.effect as "allow" | "deny"]));
    const effectiveSet = new Set((effective as string[] | null) ?? []);
    const fromGroups = (perm: string) =>
      groups
        .filter((g) => memberOf.has(g.id) && (groupPerms ?? []).some((gp) => gp.group_id === g.id && gp.permission_key === perm))
        .map((g) => g.name);

    const canTransfer = isLead && (me.id === userId || overseesLeads(me));
    const others = canTransfer
      ? ((await admin.from("profiles").select("id, email, full_name, is_active").in("id", await teamMemberIds(me.team.id))).data ?? [])
          .filter((u) => u.is_active && u.id !== userId)
          .map((u) => ({ id: u.id as string, name: (u.full_name as string) || (u.email as string) }))
          .sort((x, y) => x.name.localeCompare(y.name))
      : [];

    return {
      ok: true,
      access: {
        name,
        isLead,
        isDeveloper,
        editable:
          (me.can("users.manage") || me.observerManagesPermissions) &&
          !isLead &&
          !isDeveloper &&
          (me.isLead || me.observerManagesPermissions || me.id !== userId),
        leadEditable: isLead && overseesLeads(me),
        canTransfer,
        currentLead: me.id !== userId ? name : null,
        others,
        groups: groups.map((g) => ({ id: g.id, name: g.name })),
        categories: byCategory(catalogue).map(([category, perms]) => [
          category,
          perms.map((p) => ({
            key: p.key,
            description: p.description,
            has: effectiveSet.has(p.key),
            from: fromGroups(p.key),
            override: overrideOf.get(p.key) ?? null,
          })),
        ]),
      },
    };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Something went wrong." };
  }
}
