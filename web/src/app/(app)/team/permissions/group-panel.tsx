import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { ActionForm } from "@/components/action-form";
import { updateGroup } from "./actions";
import { MemberChecklist } from "./member-checklist";
import { byCategory, loadPermissionCatalogue } from "./data";
import { teamLeadId, teamMemberIds } from "@/lib/teams";

// Plain text that edits in place: no box on hover or while typing, just the text cursor.
const inline =
  "block w-full cursor-text border-0 bg-transparent p-0 outline-none";

/**
 * One permission group, shown in place of the Users section on Manage permissions
 * (`/team/permissions?group=<id>`): its name and description (edited in place) and what it can do. Who is in it is
 * set from each person's groups pill in the Users table, or unticked in the Members box beside the
 * permissions (saves at once, not with Save group).
 */
export async function GroupPanel({
  teamId,
  groupId,
}: {
  teamId: string;
  groupId: string;
}) {
  const db = createAdminClient();
  const [{ data: group }, catalogue, { data: granted }, { data: inGroup }] =
    await Promise.all([
      db
        .from("groups")
        .select("id, name, description")
        .eq("id", groupId)
        .eq("team_id", teamId)
        .maybeSingle(),
      loadPermissionCatalogue(teamId),
      db
        .from("group_permissions")
        .select("permission_key")
        .eq("group_id", groupId),
      db.from("user_groups").select("user_id").eq("group_id", groupId),
    ]);
  if (!group) notFound();
  const has = new Set((granted ?? []).map((g) => g.permission_key));
  const memberIds = new Set((inGroup ?? []).map((m) => m.user_id as string));
  // Everyone on the team, in member-number order; the group's members, and (for the + dropdown)
  // those not in it who can be added: not the lead or developers, whose groups don't change.
  const [teamIds, leadId] = await Promise.all([teamMemberIds(teamId), teamLeadId(teamId)]);
  const { data: people } = await db
    .from("profiles")
    .select("id, full_name, email, is_developer")
    .in("id", teamIds)
    .order("uid", { nullsFirst: false });
  const person = (p: { id: unknown; full_name: unknown; email: unknown }) => ({
    id: p.id as string,
    name: ((p.full_name as string) || (p.email as string)) ?? "",
  });
  const members = (people ?? []).filter((p) => memberIds.has(p.id as string)).map(person);
  const addable = (people ?? [])
    .filter((p) => !memberIds.has(p.id as string) && p.id !== leadId && !p.is_developer)
    .map(person);

  return (
    <section className="min-w-0">
      {/* Keyed on the group so switching groups resets the fields and the "Saved." line. */}
      <ActionForm
        key={group.id}
        action={updateGroup.bind(null, group.id)}
        submitLabel="Save group"
        className="space-y-3"
      >
        {/* The name (the heading) and description read as plain text; clicking either edits it in
            place, and Save group saves it with the permissions. */}
        <div>
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="min-w-0 flex-1 text-lg font-semibold">
              <input
                name="name"
                defaultValue={group.name}
                required
                aria-label="Group name"
                className={`${inline} capitalize`}
              />
            </h2>
            <Link
              href="/team/permissions"
              scroll={false}
              className="shrink-0 text-sm text-muted hover:text-foreground"
            >
              ← Users
            </Link>
          </div>
          <input
            name="description"
            defaultValue={group.description ?? ""}
            placeholder="Add a description"
            aria-label="Group description"
            className={`${inline} text-sm text-muted placeholder:text-muted/60`}
          />
        </div>

        {/* Permissions, and the group's members on the right from 1280px (under them before). The
            row stretches, so the members box can be no taller than the permissions. */}
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_26rem]">
          <div className="overflow-hidden rounded-xl border border-border bg-surface">
            {byCategory(catalogue).map(([category, perms], i) => (
              <div key={category} className={i ? "border-t border-border" : ""}>
                <h4 className="bg-background px-4 py-2 text-xs font-semibold uppercase tracking-wider text-muted">
                  {category}
                </h4>
                <ul className="divide-y divide-border">
                  {perms.map((p) => (
                    <li key={p.key}>
                      {/* Compact rows, 13px regular text (owner's request, 1 Dec 2026). */}
                      <label className="flex items-start gap-3 px-4 py-1.5">
                        <input
                          type="checkbox"
                          name="permissions"
                          value={p.key}
                          defaultChecked={has.has(p.key)}
                          className="mt-[3px] accent-accent"
                        />
                        <span className="text-[13px]">{p.description}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <MemberChecklist groupId={group.id} members={members} addable={addable} />
        </div>
      </ActionForm>
    </section>
  );
}
