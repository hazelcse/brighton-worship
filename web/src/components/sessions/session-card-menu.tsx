"use client";

import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deletePersonalSession, duplicateSession, leavePersonalSession } from "@/app/(app)/sessions/personal-actions";
import { previewSession } from "@/app/(app)/sessions/actions";
import { CapoDialog } from "@/components/sessions/capo-dialog";
import { hasCapos } from "@/app/(app)/sessions/capo-actions";
import { OwnSetDialog } from "@/components/sessions/own-set-dialog";
import { Presentation } from "@/components/sessions/presentation";
import { standardSet } from "@/lib/set-pdf";

/**
 * The ⋮ at a Sessions card's bottom right (phones: top right, its menu opening down). It sits over the card (which is one big link),
 * not in it. Presentation mode; Download set (every songsheet as one PDF); Upload own set; Add capo, or Capo Config once they've set one (the viewer's own capo per
 * song, shown only to them in presentation mode); Duplicate session (a copy
 * as the viewer's own personal session, not linked to this one, opened); and Delete session, which is only for personal sessions: these are all on a
 * roster, so it's greyed out.
 *
 * `changes`: in the session viewer, the same ⋮ sits in its toolbar (left of Share), opening down, with
 * Show/Hide changes first. Deleting from there goes back to Sessions.
 */
export function SessionCardMenu({
  planId,
  name,
  personal,
  changes,
}: {
  /** null: nothing planned yet. */
  planId: string | null;
  name: string;
  /** A personal session: the viewer's own (Delete deletes it), or shared with them (Delete takes it out of their view). */
  personal?: "mine" | "shared";
  /** In the session viewer: Show changes, if there are any to show (null: none). */
  changes?: { on: boolean; toggle: () => void } | null;
}) {
  const viewer = changes !== undefined;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [presenting, setPresenting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [capo, setCapo] = useState(false);
  /** Whether they've set a capo on it: asked the first time the menu opens (null: not known yet). */
  const [capoSet, setCapoSet] = useState<boolean | null>(null);
  useEffect(() => {
    if (!open || !planId || capoSet !== null) return;
    let live = true;
    hasCapos(planId).then(
      (v) => live && setCapoSet(v),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [open, planId, capoSet]);
  const [error, setError] = useState<string | null>(null);
  /** How the set's PDF is coming along, while it's being made. */
  const [making, setMaking] = useState<string | null>(null);
  const download = async () => {
    setOpen(false);
    if (!planId || making) return;
    setError(null);
    setMaking("Making the PDF…");
    try {
      const session = await previewSession(planId);
      if (!session) throw new Error("This session can't be opened any more.");
      const set = await standardSet(planId, session, (n, of) => setMaking(`Making the PDF… ${n + 1} of ${of}`));
      if (!set.pages.length) throw new Error("No songsheets in this session yet.");
      const url = URL.createObjectURL(new Blob([new Uint8Array(await set.save())], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `${name.replace(/[\\/:*?"<>|]+/g, " ").trim() || "Set"}.pdf`;
      a.click();
      // The browser may still be reading it.
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The set couldn't be downloaded. Try again.");
    } finally {
      setMaking(null);
    }
  };
  const [duplicating, startDuplicate] = useTransition();
  const duplicate = () => {
    setOpen(false);
    if (!planId) return;
    setError(null);
    startDuplicate(async () => {
      // It opens the copy; it only comes back when it couldn't be made.
      try {
        const res = await duplicateSession(planId);
        if (res?.message) setError(res.message);
      } catch (e) {
        // redirect() throws to navigate; only real errors land here.
        if (!(e instanceof Error && e.message.includes("NEXT_REDIRECT"))) setError("Couldn't duplicate it. Try again.");
      }
    });
  };
  const [deleting, startDelete] = useTransition();
  const remove = () => {
    setOpen(false);
    const mine = personal === "mine";
    const ask = mine
      ? `Delete "${name}"? This can't be undone, and anyone it's shared with loses it too.`
      : `Remove "${name}" from your sessions? It isn't deleted: whoever made it and others it's shared with keep it.`;
    if (!planId || !confirm(ask)) return;
    startDelete(async () => {
      const res = await (mine ? deletePersonalSession : leavePersonalSession)(planId).catch(() => ({ ok: false as const, message: "Couldn't delete it. Try again." }));
      setError(res.ok ? null : res.message);
      if (res.ok && viewer) router.push("/sessions");
    });
  };
  const ref = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  /**
   * From 640px a card's menu opens up from its ⋮, unless that would put it under what's stuck to the top
   * of the screen (the nav bar, the day's heading) or off it: then it opens down.
   */
  const [down, setDown] = useState(false);
  useLayoutEffect(() => {
    if (!open || viewer || down) return;
    const top = menu.current?.getBoundingClientRect().top;
    if (top === undefined) return;
    const stuck = Array.from(document.querySelectorAll<HTMLElement>("header, h2"))
      .filter((el) => el.offsetHeight > 0 && getComputedStyle(el).position === "sticky")
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.top < 120 && r.bottom > 0)
      .reduce((most, r) => Math.max(most, r.bottom), 0);
    if (top < stuck + 8) setDown(true);
  }, [open, viewer, down]);
  if (!open && down) setDown(false);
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
  const item = "flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm enabled:hover:bg-background disabled:cursor-not-allowed disabled:opacity-40";
  return (
    <div ref={ref} className={viewer ? "relative" : "absolute right-1.5 top-2.5 sm:bottom-3 sm:right-2 sm:top-auto"}>
      <button
        type="button"
        aria-label={`${name}: more options`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={
          viewer
            ? "inline-flex size-9 items-center justify-center rounded-lg border border-border bg-surface text-muted hover:border-accent/50 hover:text-foreground max-sm:border-0 max-sm:bg-transparent max-sm:text-foreground"
            : "flex size-9 items-center justify-center rounded-full text-muted hover:bg-foreground/5 hover:text-foreground aria-expanded:bg-foreground/5"
        }
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <circle cx="12" cy="5" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="12" cy="19" r="1.8" />
        </svg>
      </button>
      {open && (
        <div
          ref={menu}
          role="menu"
          className={`absolute right-0 w-56 overflow-hidden rounded-xl border border-border bg-surface py-1 shadow-lg ${viewer ? "top-full z-30 mt-2" : down ? "top-full mt-1" : "max-sm:top-full max-sm:mt-1 sm:bottom-full sm:mb-1"}`}
        >
          {changes && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                changes.toggle();
              }}
              className={item}
            >
              {/* Plus over minus, like a diff */}
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
                <path d="M12 4v8M8 8h8" />
                <path d="M8 18h8" />
              </svg>
              {changes.on ? "Hide changes" : "Show changes"}
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            disabled={!planId}
            title={planId ? undefined : "Nothing planned yet"}
            onClick={() => {
              setOpen(false);
              setPresenting(true);
            }}
            className={item}
          >
            {/* An eye */}
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
              <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
            Presentation mode
          </button>
          <button type="button" role="menuitem" disabled={!planId || Boolean(making)} title={planId ? undefined : "Nothing planned yet"} onClick={download} className={item}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
              <path d="M12 4v12m0 0-4-4m4 4 4-4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
            </svg>
            Download set
          </button>
          <button type="button" role="menuitem" disabled={!planId} title={planId ? undefined : "Nothing planned yet"} onClick={() => {
              setOpen(false);
              setUploading(true);
            }} className={item}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
              <path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
            </svg>
            Upload own set
          </button>
          <button type="button" role="menuitem" disabled={!planId} title={planId ? undefined : "Nothing planned yet"} onClick={() => {
              setOpen(false);
              setCapo(true);
            }} className={item}>
            {/* A capo across a guitar neck */}
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
              <path d="M9 3v18M15 3v18" />
              <rect x="6" y="9" width="12" height="4" rx="1" />
            </svg>
            {capoSet ? "Capo Config" : "Add capo"}
          </button>
          <button type="button" role="menuitem" disabled={!planId || duplicating} title={planId ? undefined : "Nothing planned yet"} onClick={duplicate} className={item}>
            {/* Two overlapping pages */}
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
              <rect x="9" y="9" width="12" height="12" rx="2" />
              <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
            </svg>
            Duplicate session
          </button>
          <button type="button" role="menuitem" disabled={!personal || deleting} onClick={remove} title={personal ? undefined : "Rostered sessions can't be deleted"} className={`${item} text-danger`}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
              <path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6" />
            </svg>
            Delete session
          </button>
        </div>
      )}
      {duplicating && (
        <p role="status" className="absolute right-0 top-full z-10 w-56 rounded-lg border border-border bg-surface p-2 text-xs text-muted shadow-lg">
          Making a copy…
        </p>
      )}
      {making && (
        <p role="status" className="absolute right-0 top-full z-10 w-56 rounded-lg border border-border bg-surface p-2 text-xs text-muted shadow-lg">
          {making}
        </p>
      )}
      {error && (
        <p role="alert" className="absolute right-0 top-full z-10 w-56 rounded-lg border border-border bg-surface p-2 text-xs text-danger shadow-lg">
          {error}
        </p>
      )}
      {uploading && planId && <OwnSetDialog planId={planId} name={name} onClose={() => setUploading(false)} />}
      {capo && planId && <CapoDialog planId={planId} onClose={() => setCapo(false)} onSaved={setCapoSet} />}
      {presenting && planId && <Presentation planId={planId} name={name} onClose={() => setPresenting(false)} />}
    </div>
  );
}
