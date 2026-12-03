"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { addGroupMembers, setGroupMember } from "./actions";

type Person = { id: string; name: string };

/**
 * A permission group's Members box: everyone in it, two per row, each with a ticked box.
 * Unticking takes them out of the group straight away; they stay listed (unticked) until you leave
 * the group, so a slip can be undone by ticking again. Each name opens their row in Users.
 * The + by "Members" opens a dropdown of the people who aren't in it: tick any number, then Add.
 * From 1280px the box is no taller than the permissions beside it and scrolls inside (no visible
 * scrollbar); below that it's capped at 320px.
 */
export function MemberChecklist({ groupId, members, addable }: { groupId: string; members: Person[]; addable: Person[] }) {
  // Kept on the client after the first render, so people taken out stay listed (see above).
  const [list, setList] = useState(members);
  const [inGroup, setInGroup] = useState(() => new Set(members.map((m) => m.id)));
  const [others, setOthers] = useState(addable);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  // A click outside the dropdown or Escape closes it.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function toggle(id: string, on: boolean) {
    setError(null);
    const flip = (s: Set<string>, add: boolean) => {
      const n = new Set(s);
      if (add) n.add(id);
      else n.delete(id);
      return n;
    };
    setInGroup((s) => flip(s, on));
    startTransition(async () => {
      const res = await setGroupMember(groupId, id, on);
      if (!res.ok) {
        setError(res.message);
        setInGroup((s) => flip(s, !on));
      }
    });
  }

  async function add() {
    if (!picked.size) return;
    setError(null);
    setAdding(true);
    const ids = others.filter((p) => picked.has(p.id)).map((p) => p.id); // in list order
    const res = await addGroupMembers(groupId, ids);
    const added = new Set(res.added);
    setList((l) => [...l, ...others.filter((p) => added.has(p.id))]);
    setInGroup((s) => new Set([...s, ...added]));
    setOthers((o) => o.filter((p) => !added.has(p.id)));
    setPicked(new Set());
    setAdding(false);
    if (!res.ok) setError(res.message);
    else setOpen(false);
  }

  return (
    // Below 1280px the box sits in the flow (max 320px). From 1280px the wrapper stretches to the
    // permissions' height and the box hangs inside it, growing with its people up to that height.
    <div ref={wrapRef} className="relative min-w-0">
      <div className="flex max-h-80 flex-col overflow-hidden rounded-xl border border-border bg-surface xl:absolute xl:inset-x-0 xl:top-0 xl:max-h-full">
        <h4 className="flex shrink-0 items-center justify-between gap-2 bg-background px-4 py-2 text-xs font-semibold uppercase tracking-wider text-muted">
          <span className="flex items-center gap-1.5">
            Members
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              aria-label="Add people to this group"
              aria-expanded={open}
              className="grid h-5 w-5 place-items-center rounded text-sm leading-none text-muted hover:bg-border/60 hover:text-foreground"
            >
              +
            </button>
          </span>
          <span className="font-normal normal-case tracking-normal">{inGroup.size}</span>
        </h4>
        {list.length ? (
          <ul className="no-scrollbar grid min-h-0 grid-cols-2 gap-x-3 overflow-y-auto px-4 py-2">
            {list.map((m) => (
              <li key={m.id} className="flex min-w-0 items-center gap-2 py-1">
                <input
                  type="checkbox"
                  checked={inGroup.has(m.id)}
                  onChange={(e) => toggle(m.id, e.target.checked)}
                  aria-label={`${m.name} is in this group`}
                  className="accent-accent"
                />
                <Link
                  href={`/team/permissions?open=${m.id}`}
                  scroll={false}
                  className={`truncate text-[13px] hover:text-accent ${inGroup.has(m.id) ? "" : "text-muted"}`}
                >
                  {m.name}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-3 text-[13px] text-muted">No one is in this group yet.</p>
        )}
        {error && (
          <p role="alert" className="shrink-0 border-t border-border px-4 py-2 text-xs text-danger">
            {error}
          </p>
        )}
      </div>

      {/* The + dropdown: outside the box so the box's rounded clipping doesn't cut it off. */}
      {open && (
        <div className="absolute left-2 top-9 z-20 w-64 rounded-xl border border-border bg-surface shadow-lg">
          {others.length ? (
            <>
              <ul className="max-h-60 overflow-y-auto py-1">
                {others.map((p) => (
                  <li key={p.id}>
                    <label className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-[13px] hover:bg-background">
                      <input
                        type="checkbox"
                        checked={picked.has(p.id)}
                        onChange={(e) =>
                          setPicked((s) => {
                            const n = new Set(s);
                            if (e.target.checked) n.add(p.id);
                            else n.delete(p.id);
                            return n;
                          })
                        }
                        className="accent-accent"
                      />
                      <span className="truncate">{p.name}</span>
                    </label>
                  </li>
                ))}
              </ul>
              <div className="flex items-center justify-between gap-2 border-t border-border px-3 py-2">
                <span className="text-xs text-muted">{picked.size ? `${picked.size} selected` : "Choose people"}</span>
                <button
                  type="button"
                  onClick={add}
                  disabled={!picked.size || adding}
                  className="rounded-lg bg-ink px-3 py-1 text-sm font-medium text-ink-foreground hover:bg-ink/90 disabled:opacity-50"
                >
                  {adding ? "Adding…" : "Add"}
                </button>
              </div>
            </>
          ) : (
            <p className="px-3 py-3 text-[13px] text-muted">Everyone who can be added is already in this group.</p>
          )}
        </div>
      )}
    </div>
  );
}
