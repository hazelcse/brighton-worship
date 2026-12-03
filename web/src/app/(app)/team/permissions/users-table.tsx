"use client";

import { useSearchParams } from "next/navigation";
import { Fragment, useActionState, useEffect, useRef, useState } from "react";
import { GroupPill } from "@/components/team/group-pill";
import { TransferLead } from "@/components/team/transfer-lead";
import { updateUserAccess, type ActionResult } from "./actions";
import { loadUserAccess, type UserAccess } from "./access";

export type UserRow = {
  id: string;
  name: string;
  email: string;
  isLead: boolean;
  isDeveloper: boolean;
  isActive: boolean;
  groupIds: string[];
};

/**
 * Manage permissions' users table. Clicking a row opens that person's access in a dropdown under it
 * (it was a page of its own until 1 Dec 2026); clicking it again closes it. One open at a time.
 */
export function UsersTable({ rows, groups }: { rows: UserRow[]; groups: { id: string; name: string }[] }) {
  // ?open=<id> (old links to a person's access page, the Team member page) opens their row.
  const [openId, setOpenId] = useState<string | null>(useSearchParams().get("open"));
  const linked = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    linked.current?.scrollIntoView({ block: "center" });
  }, []);
  return (
    <div className="rounded-xl border border-border bg-surface">
      <table className="w-full table-fixed border-collapse text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted">
            <th scope="col" className="px-4 py-2.5 font-normal">Name</th>
            <th scope="col" className="hidden w-[34%] px-3 py-2.5 font-normal md:table-cell">Email</th>
            <th scope="col" className="w-[40%] px-4 py-2.5 font-normal md:w-[30%]">Permission groups</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((u) => {
            const open = openId === u.id;
            const toggle = () => setOpenId(open ? null : u.id);
            return (
              <Fragment key={u.id}>
                <tr
                  ref={open ? linked : undefined}
                  onClick={toggle}
                  onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && toggle()}
                  tabIndex={0}
                  aria-expanded={open}
                  className={`group cursor-pointer border-b border-border outline-none transition last:border-b-0 hover:bg-background focus-visible:bg-background`}
                >
                  <td className="px-4 py-2">
                    <div className="flex min-w-0 items-center gap-2">
                      {/* The open row's name is orange (the row itself isn't tinted). */}
                      <p className={`truncate text-[13px] font-medium group-hover:text-accent ${open ? "text-accent" : ""}`}>
                        {u.name}
                        {u.isLead && <span className="ml-2 rounded bg-accent/10 px-1.5 py-0.5 text-xs font-semibold text-accent">lead</span>}
                        {u.isDeveloper && <span className="ml-2 rounded bg-violet-100 px-1.5 py-0.5 text-xs font-semibold text-violet-800">developer</span>}
                        {!u.isActive && <span className="ml-2 rounded bg-stone-200 px-1.5 py-0.5 text-xs text-muted">inactive</span>}
                      </p>
                    </div>
                    {/* Phones: the email under the name (its own column from 768px). */}
                    <p className="truncate text-xs text-muted md:hidden">{u.email}</p>
                  </td>
                  <td className="hidden px-3 py-2 text-xs text-muted md:table-cell">
                    <p className="truncate" title={u.email}>
                      {u.email}
                    </p>
                  </td>
                  <td className="px-4 py-2">
                    <GroupPill
                      userId={u.id}
                      groups={groups}
                      selected={u.groupIds}
                      fixed={u.isLead ? "everything (lead)" : u.isDeveloper ? "everything (developer)" : undefined}
                      lead={u.isLead}
                    />
                  </td>
                </tr>
                {open && (
                  <tr className="border-b border-border last:border-b-0">
                    {/* The dropdown's contents sit straight in it: no padding frame or inner box. */}
                    <td colSpan={3} className="bg-surface p-0">
                      <AccessPanel userId={u.id} />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** One person's permissions (and, on the lead's row, Transfer lead), loaded when their row opens. */
function AccessPanel({ userId }: { userId: string }) {
  const [access, setAccess] = useState<UserAccess | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Bumped after a save, to load the "has access" badges again.
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let live = true;
    loadUserAccess(userId).then((r) => {
      if (!live) return;
      if (r.ok) setAccess(r.access);
      else setError(r.message);
    });
    return () => {
      live = false;
    };
  }, [userId, version]);

  const [state, formAction, pending] = useActionState(async (prev: ActionResult, formData: FormData) => {
    const r = await updateUserAccess(userId, prev, formData);
    if (r.ok) setVersion((v) => v + 1);
    return r;
  }, { ok: false, message: null });

  if (error) return <p className="px-4 py-3 text-sm text-danger">{error}</p>;
  if (!access) return <p className="px-4 py-3 text-sm text-muted">Loading…</p>;

  const fixed = access.isLead || access.isDeveloper;
  const canEdit = access.leadEditable || access.editable;

  return (
    <div>
      {fixed && !access.leadEditable && !access.isLead && (
        <p className="px-4 py-3 text-sm text-muted">
          A developer always has full access. Its permissions can&apos;t be changed.
        </p>
      )}

      {(!fixed || access.leadEditable) && (
        // Saves by itself: each dropdown change sends the form (saves run one after another, each with
        // every dropdown as it is then), so there's no Save button.
        <form action={formAction}>
          <fieldset disabled={!canEdit}>
            <legend className="sr-only">Permissions for {access.name}</legend>
            {access.categories.map(([category, perms], i) => (
              <div key={category} className={i ? "border-t border-border" : ""}>
                <h3 className="bg-background px-4 py-2 text-xs font-semibold uppercase tracking-wider text-muted">{category}</h3>
                <ul className="divide-y divide-border">
                  {perms.map((p) => (
                    <li key={p.key} className="flex flex-col gap-2 px-4 py-2.5 sm:flex-row sm:items-center">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm">
                          {p.description}{" "}
                          <span className={`ml-1 rounded px-1.5 py-0.5 text-xs ${p.has ? "bg-emerald-100 text-emerald-800" : "bg-stone-100 text-muted"}`}>
                            {p.has ? "has access" : "no access"}
                          </span>
                        </p>
                        <p className="text-xs text-muted">
                          <code>{p.key}</code>
                          {!access.isLead && p.from.length > 0 && ` · from ${p.from.join(", ")}`}
                        </p>
                      </div>
                      {/* Re-keyed after each save so the dropdowns show what was saved. */}
                      <select
                        key={`${p.key}:${p.override ?? "inherit"}`}
                        name={`override:${p.key}`}
                        defaultValue={access.isLead ? (p.override === "deny" ? "deny" : "inherit") : (p.override ?? "inherit")}
                        aria-label={`Override for ${p.key}`}
                        onChange={(e) => e.currentTarget.form?.requestSubmit()}
                        className="rounded-lg border border-border bg-surface px-2 py-1.5 text-sm"
                      >
                        <option value="inherit">{access.isLead ? "Lead: allowed" : "From groups"}</option>
                        {!access.isLead && <option value="allow">Allow</option>}
                        <option value="deny">Deny</option>
                      </select>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </fieldset>
          {/* "Saving…", then "Saved." or the error, under the list. */}
          {canEdit && (pending || state.message) && (
            <p role="status" className={`border-t border-border px-4 py-2 text-xs ${pending ? "text-muted" : state.ok ? "text-emerald-700" : "text-danger"}`}>
              {pending ? "Saving…" : state.message}
            </p>
          )}
        </form>
      )}

      {access.canTransfer && (
        <section aria-label="Transfer lead" className="border-t border-border">
          <h3 className="bg-background px-4 py-2 text-xs font-semibold uppercase tracking-wider text-muted">Transfer lead</h3>
          <TransferLead people={access.others} groups={access.groups} currentLead={access.currentLead} />
        </section>
      )}
    </div>
  );
}
