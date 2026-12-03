"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { setUserGroups } from "@/app/(app)/team/permissions/actions";

/**
 * Pill colours. Each of a team's groups gets its own (by its place in the team's groups A–Z, so
 * "admin" and "member" always look the same); anyone in two or more groups gets the one MULTI
 * colour instead. These avoid the EM/CM pills' sky, rose and violet in the same table, and the
 * lead's green.
 */
const GROUP_COLOURS = [
  "bg-amber-100 text-amber-800",
  "bg-fuchsia-100 text-fuchsia-800", // second A–Z: "member" on the worship teams (teal looked too like the lead's green)
  "bg-teal-100 text-teal-800",
  "bg-lime-100 text-lime-800",
  "bg-orange-100 text-orange-800",
  "bg-cyan-100 text-cyan-800",
];
const MULTI = "bg-indigo-100 text-indigo-800";
const NONE = "bg-stone-100 text-muted";
/** The lead's "everything (lead)" pill. */
const LEAD = "bg-emerald-100 text-emerald-800";

/**
 * Someone's permission groups as one pill ("member, admin"). Where they can be changed,
 * clicking the pill opens a tick-box dropdown of the team's groups; each tick saves at once.
 * Used in the Team table and the Manage permissions table.
 *
 * While the dropdown is open, a clear layer covers the rest of the page: hovering or clicking
 * outside the dropdown does nothing to the page, and a click there just closes the dropdown.
 */
export function GroupPill({
  userId,
  groups,
  selected: initial,
  fixed,
  lead = false,
}: {
  userId: string;
  /** The team's permission groups. */
  groups: { id: string; name: string }[];
  /** The ids of the groups they're in. */
  selected: string[];
  /** Shown instead, not changeable (the lead, a developer): e.g. "everything (lead)". */
  fixed?: string;
  /** The fixed pill is the lead's: green. */
  lead?: boolean;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState(initial);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();

  // Fresh data from the server (after a save or elsewhere) replaces ours.
  const [seen, setSeen] = useState(initial);
  if (initial.join() !== seen.join()) {
    setSeen(initial);
    setSelected(initial);
  }

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [open]);

  const pill = "inline-block max-w-full truncate rounded-full px-2 py-0.5 text-xs";
  // The lead: green; developers: plain grey.
  if (fixed) return <span className={`${pill} ${lead ? LEAD : "bg-stone-100 text-stone-700"}`}>{fixed}</span>;

  const label = groups.filter((g) => selected.includes(g.id)).map((g) => g.name).join(", ");
  const sorted = [...groups].sort((a, b) => a.name.localeCompare(b.name));
  const colour =
    selected.length === 0
      ? NONE
      : selected.length > 1
        ? MULTI
        : GROUP_COLOURS[Math.max(0, sorted.findIndex((g) => g.id === selected[0])) % GROUP_COLOURS.length];

  function toggle(id: string) {
    const before = selected;
    const next = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
    setSelected(next);
    setError(null);
    start(async () => {
      const r = await setUserGroups(userId, next);
      if (!r.ok) {
        setSelected(before);
        setError(r.message);
      } else router.refresh();
    });
  }

  return (
    // Clicks here (and on the cover layer, which React treats as inside) never reach the row,
    // which opens the person's page.
    <div className="relative inline-block max-w-full" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`Permission groups: ${label || "none"}. Change`}
        onClick={() => setOpen((o) => !o)}
        className={`${pill} ${colour} relative transition hover:brightness-95 ${open ? "z-50 ring-2 ring-accent/30" : ""} ${saving ? "opacity-60" : ""}`}
      >
        {label || "no groups"}
      </button>
      {open &&
        // The clear cover over the whole page, in <body> so it doesn't sit inside the table row (whose
        // hover it would trigger). Under the pill and the dropdown, over everything else.
        createPortal(<div aria-hidden className="fixed inset-0 z-40" onClick={() => setOpen(false)} />, document.body)}
      {open && (
        // Anchored to the pill's left edge, which never moves, so the dropdown stays put however
        // long the pill gets as groups are ticked.
        <div role="group" aria-label="Permission groups" className="absolute left-0 z-50 mt-1.5 w-56 overflow-hidden rounded-xl border border-border bg-surface py-1 text-sm shadow-lg">
          {groups.map((g) => {
            const on = selected.includes(g.id);
            return (
              // The name on the left, its tick box on the right.
              <label key={g.id} className="flex cursor-pointer items-center justify-between gap-2.5 px-3 py-2 hover:bg-background">
                {g.name}
                <input type="checkbox" checked={on} disabled={saving} onChange={() => toggle(g.id)} className="accent-accent" />
              </label>
            );
          })}
          {error && <p className="border-t border-border px-3 py-2 text-xs text-danger">{error}</p>}
        </div>
      )}
    </div>
  );
}
