import { Suspense } from "react";
import { TeamLoader } from "@/components/team-loader";
import type { Metadata } from "next";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { ActionForm } from "@/components/action-form";
import { createGroup } from "./actions";
import { loadGroups, requireAdminViewer } from "./data";
import { teamLeadId, teamMemberIds } from "@/lib/teams";
import { WidePage } from "@/components/wide-page";
import { UsersTable } from "./users-table";
import { GroupPanel } from "./group-panel";
import { GroupsColumn } from "./groups-column";
import { ownerTeams } from "@/lib/teams";

export const metadata: Metadata = { title: "Manage permissions · Brighton Worship" };

const input =
  "w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/20";

async function PermissionsView({ searchParams }: { searchParams: Promise<{ group?: string }> }) {
  // ?group=<id> shows that permission group in place of Users (it used to be its own page).
  const { group: openGroup } = await searchParams;
  const viewer = await requireAdminViewer(
    openGroup ? `/team/permissions?group=${openGroup}` : "/team/permissions",
    openGroup ? () => ownerTeams.group(openGroup) : undefined,
  ); // the lead (or root, or a developer)
  const db = createAdminClient();

  const memberIds = await teamMemberIds(viewer.team.id);
  const [groups, { data: users }, { data: memberships }, leadId] = await Promise.all([
    loadGroups(viewer.team.id),
    // This team's members only.
    db
      .from("profiles")
      .select("id, uid, email, full_name, is_developer, is_active")
      .in("id", memberIds)
      .order("uid", { nullsFirst: false }),
    db.from("user_groups").select("user_id, group_id"),
    teamLeadId(viewer.team.id),
  ]);
  const groupName = new Map(groups.map((g) => [g.id, g.name]));
  const groupIdsOf = (userId: string) =>
    (memberships ?? []).filter((m) => m.user_id === userId && groupName.has(m.group_id)).map((m) => m.group_id as string);
  const memberCount = (groupId: string) => (memberships ?? []).filter((m) => m.group_id === groupId).length;
  const groupOptions = groups.map((g) => ({ id: g.id, name: g.name }));

  // The whole window wide (asked for 1 Dec 2026): a narrow column of the permission groups on the left
  // (Transfer lead is in the lead's row), the people table (or, with ?group=, that group) with each person's groups pill on the right. Stacked below 1024px.
  return (
    <div className="space-y-6">
      <WidePage full />
      <div className="space-y-2">
        <Link href="/team" className="text-sm text-muted hover:text-foreground">
          ← Team
        </Link>
        <h1 className="font-display text-4xl font-semibold">Manage permissions</h1>
        {(viewer.isRoot || viewer.isObserver) && <p className="text-sm font-medium">{viewer.team.name}</p>}
      </div>

      {/* Columns stretch to the same height so blank space under the groups can go back to Users. */}
      <div className="grid gap-8 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <GroupsColumn groupOpen={Boolean(openGroup)}>
          <section className="space-y-3">
            <h2 className="text-lg font-semibold">Permission groups</h2>
            <ul className="space-y-2">
              {groups.map((g) => (
                <li key={g.id}>
                  <Link
                    href={`/team/permissions?group=${g.id}`}
                    scroll={false}
                    aria-current={g.id === openGroup ? "true" : undefined}
                    className={`block rounded-xl border bg-surface p-4 hover:border-accent/50 ${g.id === openGroup ? "border-accent" : "border-border"}`}
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="font-medium capitalize">{g.name}</p>
                      <p className="shrink-0 text-xs text-muted">
                        {memberCount(g.id)} {memberCount(g.id) === 1 ? "person" : "people"}
                      </p>
                    </div>
                    <p className="mt-1 text-sm text-muted">{g.description || "No description"}</p>
                  </Link>
                </li>
              ))}
            </ul>

            <details className="rounded-xl border border-border bg-surface p-4">
              <summary className="cursor-pointer font-medium">New permission group</summary>
              <ActionForm action={createGroup} submitLabel="Create group" className="mt-4 grid gap-4">
                <label className="space-y-1 text-sm font-medium">
                  Name
                  <input name="name" required className={input} />
                </label>
                <label className="space-y-1 text-sm font-medium">
                  Description
                  <input name="description" className={input} />
                </label>
              </ActionForm>
            </details>
          </section>
        </GroupsColumn>

        {openGroup ? (
          <GroupPanel teamId={viewer.team.id} groupId={openGroup} />
        ) : (
        <section className="min-w-0 space-y-3">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-lg font-semibold">Users</h2>
            <span className="text-sm text-muted">{users?.length ?? 0} accounts</span>
          </div>
          {/* Like the Team table: headings, no column rules. A row opens the person's access in a
              dropdown under it; the groups pill changes their groups in place. */}
          <UsersTable
            groups={groupOptions}
            rows={(users ?? []).map((u) => ({
              id: u.id as string,
              name: ((u.full_name as string) || (u.email as string)) ?? "",
              email: (u.email as string) ?? "",
              isLead: u.id === leadId,
              isDeveloper: Boolean(u.is_developer),
              isActive: Boolean(u.is_active),
              groupIds: groupIdsOf(u.id as string),
            }))}
          />
        </section>
        )}
      </div>
    </div>
  );
}

export default function PermissionsPage({ searchParams }: { searchParams: Promise<{ group?: string }> }) {
  return (
    <Suspense fallback={<TeamLoader label="Loading permissions" className="py-24" />}>
      <PermissionsView searchParams={searchParams} />
    </Suspense>
  );
}
