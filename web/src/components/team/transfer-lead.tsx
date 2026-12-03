"use client";

import { useActionState, useState } from "react";
import { transferLead, type ActionResult } from "@/app/(app)/team/permissions/actions";

// Same size as the permission override dropdowns above it.
const input =
  "w-full rounded-lg border border-border bg-surface px-2 py-1.5 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/20";
const label = "min-w-0 flex-1 basis-28 space-y-1 text-xs text-muted";

/**
 * Hand the team's lead to someone else. Needs your password. The lead hands over their own lead;
 * root or a developer (`currentLead` set) changes it from the current lead and stays root themselves.
 * One compact row (new lead, where the old lead goes, password, button) that wraps on narrow widths.
 */
export function TransferLead({
  people,
  groups,
  currentLead = null,
}: {
  people: { id: string; name: string }[];
  groups: { id: string; name: string }[];
  /** Root or a developer acting: the current lead's name ("" when the team has none). Null when the lead is acting. */
  currentLead?: string | null;
}) {
  const forLead = currentLead !== null;
  const oldLead = currentLead || "The current lead";
  const [state, formAction, pending] = useActionState<ActionResult, FormData>(transferLead, { ok: false, message: null });
  const [to, setTo] = useState("");
  const toName = people.find((p) => p.id === to)?.name;

  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        const msg = forLead
          ? `Make ${toName ?? "this person"} the lead? ${oldLead} loses lead access straight away.`
          : `Make ${toName ?? "this person"} the lead? You lose lead access straight away.`;
        if (!window.confirm(msg)) {
          e.preventDefault();
        }
      }}
      className="space-y-2 px-4 py-3"
    >
      <div className="flex flex-wrap items-end gap-2">
        <label className={label}>
          <span className="block">New lead</span>
          <select name="new_root" required value={to} onChange={(e) => setTo(e.target.value)} className={`${input} text-foreground`}>
            <option value="" disabled>
              Choose…
            </option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          <span className="block">{forLead ? `${oldLead} then in` : "You'll then be in"}</span>
          <select
            name="my_group"
            defaultValue={groups.find((g) => g.name === "admin")?.id ?? ""}
            className={`${input} capitalize text-foreground`}
          >
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
            <option value="">No group</option>
          </select>
        </label>
        <label className={label}>
          <span className="block">Your password</span>
          <input
            name="password"
            type="password"
            required
            autoComplete="current-password"
            title="Needed to confirm it's really you."
            className={`${input} text-foreground`}
          />
        </label>
        <button
          type="submit"
          disabled={pending || !to}
          className="shrink-0 rounded-lg bg-red-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-50"
        >
          {pending ? "Checking…" : "Transfer"}
        </button>
      </div>
      {state.message && (
        <p role="alert" className={`text-xs ${state.ok ? "text-emerald-700" : "text-danger"}`}>
          {state.message}
        </p>
      )}
    </form>
  );
}
