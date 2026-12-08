"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { savePersonalShares, shareCandidates, type ShareCandidate } from "@/app/(app)/sessions/personal-actions";
import { copyPlan } from "@/components/sessions/copy-on-click";
import type { PlanCopy } from "@/components/sessions/plan-text";

/**
 * The share icon left of Edit: copies the simplified version, or the changes (the same run sheet with
 * what's new in red, what Show changes compares), and (a personal session's owner) shares it with
 * other worship team members.
 */
export function ShareMenu({
  planId,
  copy,
  copyChanges,
  canShare,
}: {
  planId: string;
  /** undefined: a rostered session that isn't published yet, so it can't be copied. */
  copy: (() => PlanCopy) | undefined;
  /** The run sheet with what's new in red. undefined: nothing to compare (no option). */
  copyChanges?: () => PlanCopy;
  /** It's the viewer's own personal session. */
  canShare: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [state, setState] = useState<"copied" | "failed" | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<number | null>(null);
  useEffect(() => () => void (timer.current && window.clearTimeout(timer.current)), []);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  async function copyNow(what: () => PlanCopy) {
    setOpen(false);
    try {
      await copyPlan(what());
      setState("copied");
    } catch {
      setState("failed");
    }
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState(null), 2000);
  }
  const item = "flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm enabled:hover:bg-background disabled:cursor-not-allowed disabled:opacity-40";
  const icon = { width: 16, height: 16, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true, className: "shrink-0" } as const;
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label="Share"
        title="Share"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex size-9 items-center justify-center rounded-lg border border-border bg-surface text-muted hover:border-accent/50 hover:text-foreground max-sm:border-0 max-sm:bg-transparent max-sm:text-foreground"
      >
        {/* Three joined dots */}
        <svg {...icon} width={17} height={17}>
          <circle cx="18" cy="5" r="3" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="19" r="3" />
          <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
        </svg>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-30 mt-2 w-64 overflow-hidden rounded-xl border border-border bg-surface py-1 shadow-lg">
          <button type="button" role="menuitem" disabled={!copy} title={copy ? undefined : "Publish the session first"} onClick={() => copy && void copyNow(copy)} className={item}>
            <svg {...icon}>
              <rect x="9" y="9" width="12" height="12" rx="2" />
              <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
            </svg>
            Copy simplified version
          </button>
          {copyChanges && (
            <button type="button" role="menuitem" onClick={() => void copyNow(copyChanges)} className={item}>
              <svg {...icon}>
                <rect x="9" y="9" width="12" height="12" rx="2" />
                <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1M15 12v6M12 15h6" />
              </svg>
              Copy changes (new in red)
            </button>
          )}
          {canShare && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                setSharing(true);
              }}
              className={item}
            >
              <svg {...icon}>
                <circle cx="9" cy="8" r="4" />
                <path d="M2 21a7 7 0 0 1 14 0M19 8v6M16 11h6" />
              </svg>
              Share with team member
            </button>
          )}
        </div>
      )}
      {state && (
        <span
          role="status"
          className={`pointer-events-none absolute right-0 top-full z-30 mt-2 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium shadow-sm ${state === "copied" ? "bg-ink text-ink-foreground" : "bg-red-50 text-danger"}`}
        >
          {state === "copied" ? "Copied" : "Couldn't copy"}
        </span>
      )}
      {sharing && <ShareDialog planId={planId} onClose={() => setSharing(false)} />}
    </div>
  );
}

/** Who the session is shared with: the worship team, ticked or not. */
function ShareDialog({ planId, onClose }: { planId: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [people, setPeople] = useState<ShareCandidate[] | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  useEffect(() => {
    let live = true;
    shareCandidates(planId).then(
      (p) => {
        if (!live) return;
        // Who it's already shared with first (stable sort keeps the name order within each group).
        // Sorted once on load, not on tick, so rows don't jump while picking.
        setPeople([...p].sort((a, b) => Number(b.shared) - Number(a.shared)));
        setPicked(new Set(p.filter((x) => x.shared).map((x) => x.id)));
      },
      () => live && setError("Couldn't load the team. Close this and try again."),
    );
    return () => {
      live = false;
    };
  }, [planId]);
  const save = () =>
    start(async () => {
      setError(null);
      const res = await savePersonalShares(planId, [...picked]).catch(() => ({ ok: false as const, message: "Couldn't share it. Try again." }));
      if (res.ok) ref.current?.close();
      else setError(res.message);
    });
  const q = query.trim().toLowerCase();
  const shown = people?.filter((p) => p.name.toLowerCase().includes(q));
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="share-title"
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl bg-surface p-0 text-foreground shadow-2xl"
    >
      <div className="flex max-h-[80dvh] flex-col gap-4 p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="share-title" className="text-lg font-semibold">
              Share session
            </h2>
            <p className="mt-1 text-sm text-muted">They can see and edit it. Only you can delete it.</p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={() => ref.current?.close()}
            className="-mr-2 -mt-1 inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted hover:text-foreground"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search names"
          aria-label="Search names"
          className="h-10 w-full shrink-0 rounded-lg border border-border bg-surface px-3 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/20"
        />
        <ul className="min-h-24 flex-1 overflow-y-auto">
          {!shown && !error && <li className="text-sm text-muted">Loading the team…</li>}
          {shown?.length === 0 && <li className="text-sm text-muted">Nobody found.</li>}
          {shown?.map((p) => (
            <li key={p.id}>
              <label className="flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-2 text-sm hover:bg-background">
                <input
                  type="checkbox"
                  checked={picked.has(p.id)}
                  onChange={() =>
                    setPicked((s) => {
                      const next = new Set(s);
                      if (!next.delete(p.id)) next.add(p.id);
                      return next;
                    })
                  }
                  className="size-4 accent-[var(--accent)]"
                />
                <span className="min-w-0 truncate">{p.name}</span>
              </label>
            </li>
          ))}
        </ul>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end">
          <button
            type="button"
            onClick={save}
            disabled={pending || !people}
            className="inline-flex h-9 items-center rounded-lg bg-ink px-3 text-sm font-medium text-ink-foreground hover:bg-ink/90 disabled:opacity-60"
          >
            {pending ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
