"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import {
  acquireLock,
  getSongDetail,
  previewSession,
  releaseLock,
  renewLock,
  saveDraft,
  type BankSongDetail,
  type SessionPreview,
} from "@/app/(app)/sessions/actions";
import { myAnnotations, saveAnnotation } from "@/app/(app)/sessions/annotation-actions";
import { BottomSheet } from "@/components/sessions/bottom-sheet";
import { InkLayer, ToolIsland, focusTextBox, readInkSettings, useTwoFingerTap, writeInkSettings, type InkSettings, type TextEvents } from "@/components/sessions/ink";
import { sessionSheetSrc, sessionSheets } from "@/components/sessions/plan-editor";
import { PortalTarget } from "@/components/sessions/sequence-builder";
import { SequenceText } from "@/components/sessions/sequence-text";
import { SequenceLines } from "@/components/sessions/simple-plan";
import { usePinchZoom, type ZoomControl } from "@/components/sessions/use-pinch-zoom";
import { LeavePrompt } from "@/components/sessions/workbench";
import { PdfSheet } from "@/components/songs/pdf-viewer-dialog";
import { isText, type Mark, type SheetInk, type Stroke, type TextBox } from "@/lib/annotations";
import { capoBySong, capoLabel } from "@/lib/capo";
import { OWN_SET_CHOICE_KEY } from "@/lib/own-set";
import { LOCK_RENEW_MS, isSecondary, keyLabel, leadOf, stepsFrom, withSecondariesJoined, type PlanItem, type PlanLink, type PlanSection, type SeqStep } from "@/lib/session-plan";

/** How far down the part of the screen above the sequence a song has to reach to be the one you're on. */
const READING_LINE = 0.35;
/** Desktop style: how much bigger the song on screen is (scale-115), and how much of the column fades out at each end. */
const ENLARGED = 1.15;
const FADE = 0.18;
/** A line of the phone style's sequence, as a multiple of its text size. */
const LINE = 1.4;

// The phone style's sequence text size (px), remembered in this browser's localStorage.
const SIZE_KEY = "presentation-text-size";
const SIZE = 13;
const SIZE_MIN = 11;
const SIZE_MAX = 33;
const SIZE_STEP = 2;
function readSize() {
  try {
    const v = Number(localStorage.getItem(SIZE_KEY));
    return v >= SIZE_MIN && v <= SIZE_MAX ? v : SIZE;
  } catch {
    return SIZE;
  }
}

// Tap to flip on a phone: each songsheet page's last zoom and place on it ([zoom, left, top, when]: the
// screen's top left corner from the page's, as a share of the page's width), remembered in this
// browser's localStorage so it's there again next time. Keyed by the songsheet's address and page.
const PAGE_ZOOM_KEY = "presentation-page-zoom";
const PAGE_ZOOM_MAX = 400;
type PageView = [zoom: number, left: number, top: number, at: number];
function readPageViews(): Record<string, PageView> {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(PAGE_ZOOM_KEY) ?? "{}");
    if (!all || typeof all !== "object") return {};
    return Object.fromEntries(
      Object.entries(all).filter((e): e is [string, PageView] => Array.isArray(e[1]) && e[1].length === 4 && e[1].every((n) => typeof n === "number" && Number.isFinite(n))),
    );
  } catch {
    return {};
  }
}
function writePageView(key: string, view: PageView) {
  const all = readPageViews();
  all[key] = view;
  // Only the most recent pages.
  const keys = Object.keys(all);
  if (keys.length > PAGE_ZOOM_MAX)
    keys
      .sort((a, b) => all[a]![3] - all[b]![3])
      .slice(0, keys.length - PAGE_ZOOM_MAX)
      .forEach((k) => delete all[k]);
  try {
    localStorage.setItem(PAGE_ZOOM_KEY, JSON.stringify(all));
  } catch {
    // Not remembered, then.
  }
}

const WIDE = "(min-width: 640px)";
const subscribeWide = (cb: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", cb);
  return () => query.removeEventListener("change", cb);
};

// The style chosen on wider screens, remembered in this browser's localStorage (a per-viewer convenience).
const STYLE_KEY = "presentation-style";
function readStyle() {
  try {
    return localStorage.getItem(STYLE_KEY) === "phone";
  } catch {
    return false;
  }
}

// Whether the viewer's Own songsheets are shown (rather than Standard), remembered in this browser's localStorage.
const SET_KEY = OWN_SET_CHOICE_KEY;
function readOwn() {
  try {
    return localStorage.getItem(SET_KEY) !== "standard";
  } catch {
    return true;
  }
}

/**
 * Presentation mode: every song's songsheet, in order, as one long scroll filling the screen. Phones:
 * the songsheets pinch-zoom on their own, and a sheet at the bottom (dragged like the song bank's) shows the sequence of the song on screen.
 * From 640px a button in the bar switches between the phone style and the desktop one: the songsheets take the left half, and every song's sequence is in the
 * right half, fading out at its top and bottom, greyed out but for the one on screen, which is a little bigger and always in the middle.
 * Standard / Own in the bar: Standard is always the songsheets as they are, unwritten on. Own is the
 * viewer's: the set they uploaded (own-set-dialog.tsx), else the standard songsheets with their notes on
 * them; writing always happens there. An uploaded set's page n is taken to be the same song as the
 * standard set's page n.
 */
export function Presentation({ planId, name, onClose }: { planId: string; name: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [session, setSession] = useState<SessionPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const wide = useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE).matches, () => false);
  const [phoneStyle, setPhoneStyle] = useState(readStyle);
  const phone = !wide || phoneStyle;
  const switchStyle = () => {
    setPhoneStyle(!phoneStyle);
    try {
      localStorage.setItem(STYLE_KEY, phoneStyle ? "desktop" : "phone");
    } catch {
      // Not remembered, then.
    }
  };
  /** Showing Own (the uploaded set, else the standard songsheets with the viewer's notes); else Standard, unwritten on. */
  const [own, setOwn] = useState(readOwn);
  const chooseOwn = (to: boolean) => {
    setOwn(to);
    try {
      localStorage.setItem(SET_KEY, to ? "own" : "standard");
    } catch {
      // Not remembered, then.
    }
  };
  const notes = useAnnotations(planId);
  const [size, setSize] = useState(readSize);
  const resize = (by: number) => {
    const next = Math.max(SIZE_MIN, Math.min(SIZE_MAX, size + by));
    setSize(next);
    try {
      localStorage.setItem(SIZE_KEY, String(next));
    } catch {
      // Not remembered, then.
    }
  };
  const switchLabel = phoneStyle ? "Switch to desktop view" : "Switch to mobile view";
  // The dialog, once it's there: the sequence editor's menus open inside it.
  const [dialogEl, setDialogEl] = useState<HTMLDialogElement | null>(null);
  useEffect(() => {
    setDialogEl(ref.current);
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  /** The leaders' saved unpublished changes, whose sequences show instead of the published ones. */
  const [saved, setSaved] = useState<PlanSection[] | null>(null);
  useEffect(() => {
    let live = true;
    previewSession(planId).then(
      (p) => {
        if (!live) return;
        if (!p) return setError("This session can't be opened any more.");
        setSession(p);
        setSaved(p.revision);
      },
      () => live && setError("Couldn't load the session. Try again."),
    );
    return () => {
      live = false;
    };
  }, [planId]);

  // ---- Editing (the session's worship leaders) ----------------------------------------------------
  // The pencil takes the session's editing lock, like the session page's: the whole session is being
  // edited, and the other worship leader is told who by if they tap theirs. Saving writes the edits to
  // the same draft the session page edits (for a published session, its unpublished changes).
  const [editing, setEditing] = useState(false);
  const editingRef = useRef(false);
  /** Writing on the songsheets (anyone; each person's own notes, always on Own). */
  const [annotating, setAnnotating] = useState(false);
  const switchSet = () => {
    // Standard is never written on.
    if (own) setAnnotating(false);
    chooseOwn(!own);
  };
  const startAnnotating = () => {
    if (!own) chooseOwn(true);
    setAnnotating(true);
  };
  /** The plan being edited. */
  const [draft, setDraft] = useState<PlanSection[] | null>(null);
  const latest = useRef<PlanSection[]>([]);
  const links = useRef<PlanLink[]>([]);
  /** The draft's fingerprint when editing started (acquireLock), sent back with the save. */
  const base = useRef<string | null>(null);
  /** Edited since editing started (a ref: only the save and the close ask). */
  const dirtyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  useEffect(() => {
    if (!notice || notice.error) return;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  const stopEditing = useCallback((text: string | null, error = false) => {
    editingRef.current = false;
    dirtyRef.current = false;
    setEditing(false);
    setDraft(null);
    setNotice(text ? { text, error } : null);
  }, []);

  const startEditing = async () => {
    setBusy(true);
    setNotice(null);
    const res = await acquireLock(planId).catch(() => ({ ok: false as const, lockedBy: null, message: "Couldn't reach the server. Try again." }));
    setBusy(false);
    if (!res.ok) return setNotice({ text: res.message, error: true });
    const w = res.workbench;
    // The latest of everything, in case the other worship leader saved since this opened.
    setSession((s) => (s ? { ...s, plan: w.plan, sheetKeys: w.sheetKeys } : s));
    const start = w.revision?.plan ?? w.plan;
    setSaved(w.revision?.plan ?? null);
    latest.current = start;
    links.current = w.revision?.links ?? w.links;
    base.current = res.version;
    setDraft(start);
    dirtyRef.current = false;
    editingRef.current = true;
    setEditing(true);
  };

  const changeItem = useCallback((itemId: string, patch: Partial<PlanItem>) => {
    const next = latest.current.map((sec) => ({ ...sec, items: sec.items.map((i) => (i.id === itemId ? { ...i, ...patch } : i)) }));
    latest.current = next;
    setDraft(next);
    dirtyRef.current = true;
  }, []);

  /** Save the edits and stop editing: true once they're saved (or there were none). */
  const save = async (): Promise<boolean> => {
    if (!dirtyRef.current) {
      await releaseLock(planId);
      stopEditing(null);
      return true;
    }
    setBusy(true);
    const edited = latest.current;
    const res = await saveDraft(planId, edited, links.current, base.current).catch(() => ({ ok: false as const, lostLock: false, message: "Couldn't reach the server. Try again." }));
    setBusy(false);
    if (res.ok) {
      setSaved(edited);
      stopEditing(session?.published ? "Your edits are saved. The band sees them once they're published from the session's page." : "Your edits are saved.");
      return true;
    }
    if (res.lostLock) stopEditing(res.message, true);
    else setNotice({ text: res.message, error: true });
    return false;
  };

  // Keep the lock while editing. If it went (e.g. the phone slept past the 2-minute timeout), the
  // edits are saved for them if nobody else has edited since, as on the session page.
  useEffect(() => {
    if (!editing) return;
    let saving = false;
    const lost = async () => {
      if (saving || !editingRef.current) return;
      saving = true;
      if (!dirtyRef.current) {
        void releaseLock(planId);
        return stopEditing(null);
      }
      const edited = latest.current;
      const res = await saveDraft(planId, edited, links.current, base.current).catch(() => ({ ok: false as const, lostLock: false, message: "Couldn't reach the server." }));
      if (res.ok) {
        setSaved(edited);
        stopEditing("You were away long enough for the session to be unlocked, so your edits were saved for you.");
      } else if (res.lostLock) stopEditing(res.message, true);
      else {
        setNotice({ text: `Your edits couldn't be saved (${res.message}). They'll be tried again shortly.`, error: true });
        saving = false;
      }
    };
    const beat = setInterval(async () => {
      if (!(await renewLock(planId).catch(() => true))) lost();
    }, LOCK_RENEW_MS);
    const onVisible = async () => {
      if (document.visibilityState === "visible" && !(await renewLock(planId).catch(() => true))) lost();
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    // Gone anyway: the edits are thrown away and the session is unlocked straight away.
    const onHide = () => editingRef.current && navigator.sendBeacon(`/api/sessions/${planId}/release`);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("pagehide", onHide);
    return () => {
      clearInterval(beat);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("pagehide", onHide);
    };
  }, [editing, planId, stopEditing]);
  // Closed some other way mid-edit (e.g. leaving the page): the session is unlocked.
  useEffect(() => () => void (editingRef.current && releaseLock(planId)), [planId]);

  const menuOpen = useRef(false);
  /** The × or Esc: unsaved edits are only thrown away once they say so. */
  /** Leaving with unsaved edits (the × or Esc): the session page's "Save before you go?" popup. */
  const [leaving, setLeaving] = useState(false);
  const close = () => {
    if (dirtyRef.current) return setLeaving(true);
    ref.current?.close();
  };
  const saveAndLeave = async () => {
    if (await save()) {
      setLeaving(false);
      ref.current?.close();
    } else setLeaving(false);
  };
  const leaveAnyway = async () => {
    setBusy(true);
    await releaseLock(planId).catch(() => {});
    setBusy(false);
    stopEditing(null);
    setLeaving(false);
    ref.current?.close();
  };
  const onClosed = () => {
    if (editingRef.current) {
      editingRef.current = false;
      void releaseLock(planId);
    }
    onClose();
  };
  // What the sequences show: the edits as they're typed, the leaders' saved changes, or the plan.
  const sequences = editing ? draft : saved;

  return (
    <dialog
      ref={ref}
      onClose={onClosed}
      // Esc with one of the sequence box's menus open closes just the menu (noted before it goes).
      onKeyDownCapture={(e) => {
        menuOpen.current = e.key === "Escape" && Boolean(ref.current?.querySelector("[data-seq-popover]"));
      }}
      onCancel={(e) => {
        // Esc in the leave popup itself is that popup's.
        if (e.target !== e.currentTarget) return;
        if (menuOpen.current || dirtyRef.current) e.preventDefault();
        if (!menuOpen.current && dirtyRef.current) setLeaving(true);
        menuOpen.current = false;
      }}
      aria-label={`${name}: presentation mode`}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-background p-0 text-foreground"
    >
      <PortalTarget.Provider value={dialogEl}>
      <div className="flex h-full flex-col">
        <div className="relative flex h-12 shrink-0 items-center gap-3 border-b border-border bg-surface pl-4 pr-2">
          <h2 className="min-w-0 flex-1 truncate text-sm font-medium">{name}</h2>
          {/* Once there's something of their own: an uploaded set, or notes. */}
          {session && (session.ownSet || notes.any || annotating) && (
            <button
              type="button"
              onClick={switchSet}
              aria-label={own ? "Showing your own songsheets: switch to the standard ones, unwritten on" : "Showing the standard songsheets: switch to your own"}
              title={own ? "Switch to the standard songsheets (unwritten on)" : "Switch to your own songsheets"}
              className="-mr-1 flex h-9 shrink-0 items-center gap-1.5 text-xs font-medium"
            >
              {/* Both words show; the one in view is orange, the other muted, like the Sessions page's Me / Team. */}
              <span className={own ? "text-muted" : "text-accent"}>Standard</span>
              <span aria-hidden className="text-muted">
                /
              </span>
              <span className={own ? "text-accent" : "text-muted"}>Own</span>
            </button>
          )}
          {phone && <FontMenu size={size} onResize={resize} />}
          {wide && (
            <button type="button" aria-label={switchLabel} title={switchLabel} onClick={switchStyle} className="-mr-3 flex size-9 items-center justify-center rounded-full text-muted hover:text-foreground">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                {phoneStyle ? (
                  <path d="M4 4h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM7 20h10M12 16v4" />
                ) : (
                  <path d="M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM11 18h2" />
                )}
              </svg>
            </button>
          )}
          {/* Writing on the songsheets (everyone, their own notes): the tool island shows; autosaved, so Done just stops. */}
          {session && !editing &&
            (annotating ? (
              <button
                type="button"
                onClick={() => setAnnotating(false)}
                aria-label="Done writing on the songsheets"
                title="Done (your notes save as you write)"
                className="flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-accent px-3 text-xs font-medium text-accent-foreground hover:bg-accent/90"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M5 12.5 10 17 19 7" />
                </svg>
                Done
              </button>
            ) : (
              <button
                type="button"
                onClick={startAnnotating}
                aria-label="Write on the songsheets"
                title="Write on the songsheets"
                className="-mr-3 flex size-9 items-center justify-center rounded-full text-muted hover:text-foreground"
              >
                {/* A pen writing on a page */}
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6" />
                  <path d="M18.4 2.6a2 2 0 0 1 2.9 2.9L13 13.8l-3.6.8.8-3.6Z" />
                </svg>
              </button>
            ))}
          {/* The sequence pencil (worship leaders): edit the sequences. While editing it's the Save button. */}
          {session?.canEdit && !annotating &&
            (editing ? (
              <button
                type="button"
                onClick={save}
                disabled={busy}
                aria-label="Save edits"
                title="Save edits"
                className="flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-accent px-3 text-xs font-medium text-accent-foreground hover:bg-accent/90 disabled:opacity-60"
              >
                {/* A tick */}
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M5 12.5 10 17 19 7" />
                </svg>
                {busy ? "Saving…" : "Save"}
              </button>
            ) : (
              <button
                type="button"
                onClick={startEditing}
                disabled={busy}
                aria-label="Edit the sequences"
                title="Edit the sequences"
                className="-mr-3 flex size-9 items-center justify-center rounded-full text-muted hover:text-foreground disabled:opacity-40"
              >
                {/* Lines of a list with a pencil */}
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M3 6h11M3 12h7M3 18h4" />
                  <path d="M18.2 9.8a1.8 1.8 0 0 1 2.6 2.6L14 19.2l-3.4.8.8-3.4Z" />
                </svg>
              </button>
            ))}
          <button type="button" aria-label="Close" onClick={close} className="flex size-9 items-center justify-center rounded-full text-muted hover:text-foreground">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
          {notice && (
            <div
              role={notice.error ? "alert" : "status"}
              className={`absolute inset-x-2 top-full z-50 mt-2 flex items-start gap-2 rounded-lg border bg-surface px-3 py-2 text-sm shadow-lg sm:left-auto sm:w-96 ${notice.error ? "border-danger/40 text-danger" : "border-border"}`}
            >
              <p className="min-w-0 flex-1">{notice.text}</p>
              <button type="button" aria-label="Dismiss" onClick={() => setNotice(null)} className="-mr-1 shrink-0 text-muted hover:text-foreground">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
          )}
        </div>
        {session ? (
          <Slides planId={planId} session={session} phone={phone} size={size} own={own && Boolean(session.ownSet)} inked={own} notes={notes} sequences={sequences} editing={editing} annotating={annotating} onChangeItem={changeItem} />
        ) : (
          <p role={error ? "alert" : "status"} className="p-4 text-sm text-muted">
            {error ?? "Loading the session…"}
          </p>
        )}
      </div>
      {leaving && (
        <LeavePrompt busy={busy} dirty personal={false} onSave={() => void saveAndLeave()} onLeaveAnyway={() => void leaveAnyway()} onKeep={() => setLeaving(false)} />
      )}
      </PortalTarget.Provider>
    </dialog>
  );
}

/** Phones: the sequence's text size, as − and + in a little menu under a text-size button. */
function FontMenu({ size, onResize }: { size: number; onResize: (by: number) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    // Esc closes the menu, not presentation mode.
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc, true);
    };
  }, [open]);
  const step = "flex size-10 items-center justify-center rounded-full text-foreground hover:bg-background disabled:opacity-40";
  return (
    <div ref={box} className="relative -mr-3">
      <button
        type="button"
        aria-label="Sequence text size"
        title="Sequence text size"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex size-9 items-center justify-center rounded-full text-muted hover:text-foreground aria-expanded:text-foreground"
      >
        {/* A big and a small T */}
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M3 7V5h11v2M8.5 5v14M6.5 19h4M14 12v-1h7v1M17.5 11v8M16 19h3" />
        </svg>
      </button>
      {open && (
        <div role="group" aria-label="Sequence text size" className="absolute right-0 top-full z-50 mt-1 flex items-center gap-1 rounded-full border border-border bg-surface p-1 shadow-lg">
          <button type="button" aria-label="Smaller sequence text" title="Smaller" disabled={size <= SIZE_MIN} onClick={() => onResize(-SIZE_STEP)} className={step}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M5 12h14" />
            </svg>
          </button>
          <button type="button" aria-label="Larger sequence text" title="Larger" disabled={size >= SIZE_MAX} onClick={() => onResize(SIZE_STEP)} className={step}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M5 12h14M12 5v14" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
}

// Song details (for "Use song's sequence" and the element buttons), fetched once per song.
const details = new Map<string, Promise<BankSongDetail | null>>();
const detailOf = (songId: string) => {
  if (!details.has(songId)) details.set(songId, getSongDetail(songId).catch(() => null));
  return details.get(songId)!;
};

/** The sequence of the song on screen, as the session page's sequence box. */
function EditSequence({ item, onChangeItem, large }: { item: PlanItem; onChangeItem: (id: string, patch: Partial<PlanItem>) => void; large?: boolean }) {
  const [detail, setDetail] = useState<BankSongDetail | null>(null);
  useEffect(() => {
    if (!item.song_id) return;
    let live = true;
    detailOf(item.song_id).then((d) => live && setDetail(d));
    return () => {
      live = false;
    };
  }, [item.song_id]);
  const sheetSteps: SeqStep[] = item.sheet?.sequence?.length ? stepsFrom(item.sheet.sequence) : [];
  return (
    <SequenceText
      key={item.id}
      steps={item.sequence ?? []}
      onChange={(sequence) => onChangeItem(item.id, { sequence })}
      scanned={detail?.elements ?? item.sheet?.sections ?? []}
      presets={[{ label: item.sheet ? "Use songsheet's sequence" : "Use song's sequence", steps: detail?.steps ?? sheetSteps }]}
      custom={item.custom_elements}
      onCustom={(custom_elements) => onChangeItem(item.id, { custom_elements })}
      large={large}
    />
  );
}

function Slides({
  planId,
  session,
  phone,
  size,
  own,
  inked,
  notes,
  sequences,
  editing,
  annotating,
  onChangeItem,
}: {
  planId: string;
  session: SessionPreview;
  phone: boolean;
  size: number;
  /** Showing the uploaded set. */
  own: boolean;
  /** Showing Own: the viewer's notes are drawn (never on Standard). */
  inked: boolean;
  notes: Annotations;
  /** The edits being made, or the leaders' saved unpublished changes: their sequences show instead. */
  sequences: PlanSection[] | null;
  editing: boolean;
  /** Writing on the songsheets: the tool island shows and the pages take the pen. */
  annotating: boolean;
  onChangeItem: (id: string, patch: Partial<PlanItem>) => void;
}) {
  // A song and its secondary song are one: one title ("Hosanna (E) + Worthy of It All (G)"), one
  // sequence, and both their songsheets.
  const songs = withSecondariesJoined(session.plan)
    .flatMap((s) => s.items)
    .filter((i) => i.kind === "song");
  /** Every song (secondary ones too) -> the place of the song it's shown with. */
  const songAt = useMemo(() => {
    const out = new Map<string, number>();
    let n = -1;
    for (const s of session.plan)
      s.items.forEach((item, i) => {
        if (item.kind === "song") out.set(item.id, isSecondary(s.items, i) ? n : ++n);
      });
    return out;
  }, [session.plan]);
  // The songs (and their songsheets) are the plan's; the sequences, the edited ones where there are.
  const edited = new Map((sequences ?? []).flatMap((s) => s.items).map((i) => [i.id, i]));
  /**
   * Each song -> the transitions straight after it (or after its secondary song), in order, shown under
   * its sequence. A transition at the top of a section follows the last song of the one before; one
   * before the first song has no song to go under, so it isn't shown. The text is the edited one where there is.
   */
  const transitionsAfter = useMemo(() => {
    const out = new Map<string, PlanItem[]>();
    let last: string | null = null;
    for (const s of session.plan)
      s.items.forEach((item, i) => {
        if (item.kind === "song") {
          if (!isSecondary(s.items, i)) last = item.id;
        } else if (last) out.set(last, [...(out.get(last) ?? []), item]);
      });
    return out;
  }, [session.plan]);
  const transitions = (song: PlanItem) => (
    <SongTransitions items={(transitionsAfter.get(song.id) ?? []).map((t) => edited.get(t.id) ?? t)} />
  );
  const withSequence = (item: PlanItem): PlanItem => {
    const e = edited.get(item.id);
    return e ? { ...item, sequence: e.sequence } : item;
  };
  /** The song on screen's sequence, to edit (or why it can't be). */
  const editor = (item: PlanItem) => {
    const e = edited.get(item.id);
    return e ? (
      <EditSequence item={e} onChangeItem={onChangeItem} large />
    ) : (
      <p className="text-sm text-muted">This song has been taken out in the unpublished changes, so there&apos;s no sequence to edit.</p>
    );
  };
  // One sheet is fetched at a time, in order (some have to be transposed first).
  const sheets = sessionSheets(
    session.plan.flatMap((s) => s.items),
    session.sheetKeys,
  );
  /** The viewer's own capo on each song ("Add capo"): its songsheets come that many semitones lower. */
  const capos = useMemo(() => capoBySong(session.plan, session.capos), [session.plan, session.capos]);
  const [settled, setSettled] = useState(0);
  const [ink, setInk] = useState<InkSettings>(readInkSettings);
  const changeInk = (s: InkSettings) => {
    setInk(s);
    writeInkSettings(s);
  };
  const [height, setHeight] = useState<number | null>(220);
  const [collapsed, setCollapsed] = useState(false);
  const [at, setAt] = useState(0);
  // Editing on a phone: the sequence opens up, with room for the element buttons.
  const [wasEditing, setWasEditing] = useState(editing);
  if (editing !== wasEditing) {
    setWasEditing(editing);
    if (editing) {
      setCollapsed(false);
      setHeight((h) => (h === null ? h : Math.max(h, Math.round(window.innerHeight * 0.45))));
    }
  }
  const scroller = useRef<HTMLDivElement>(null);
  const pages = useRef<HTMLDivElement>(null);
  // Settings › Display › Presentation Mode: flipping a page at a time (not while writing on them). Zoomed
  // in, only tap mode's taps still flip (a finger drag pans, so no swipes, and the wheel scrolls).
  const flipping = session.nav !== "scroll" && !annotating;
  /** A tap at this x in the left or right third of the songsheets: a flip in tap mode. */
  const sideTap = useRef<((x: number) => boolean) | null>(null);
  const zoomControl = useRef<ZoomControl | null>(null);
  const zoom = usePinchZoom(scroller, pages, phone, sideTap, zoomControl);
  const flips = flipping && zoom === 1;
  /** Tap to flip on a phone: each page keeps its own zoom (and place on it), remembered between visits. */
  const pageZoom = flipping && session.nav === "tap" && phone;
  // Writing: a two-finger tap on the songsheets undoes the last stroke.
  useTwoFingerTap(scroller, annotating && notes.ready, notes.undo);

  // ---- Text boxes: the one chosen (to type in, resize or recolour), and making new ones.
  const [chosen, setChosen] = useState<TextAt | null>(null);
  // Stopping annotating puts it down.
  if (chosen && !annotating) setChosen(null);
  const notesRef = useRef(notes);
  useLayoutEffect(() => {
    notesRef.current = notes;
  });
  // Put down (or presentation mode closed) with nothing typed in it: it goes.
  useEffect(() => {
    if (!chosen) return;
    return () => {
      const box = notesRef.current.text(chosen);
      if (box && !box.v.trim()) notesRef.current.removeText(chosen);
    };
  }, [chosen]);
  // Tapping anywhere but a text box (or its options) puts it down.
  useEffect(() => {
    if (!chosen) return;
    const away = (e: PointerEvent) => {
      if (!(e.target as Element).closest?.("[data-text-box], [data-text-keep]")) setChosen(null);
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [chosen]);
  const chosenBox = chosen && annotating ? (notes.text(chosen) ?? null) : null;
  /** A new, empty text box on the page in the middle of the screen, ready to type in. */
  const addText = () => {
    // One just made and left empty goes first (so undo doesn't bring it back).
    const was = chosen && notes.text(chosen);
    if (chosen && was && !was.v.trim()) notes.removeText(chosen);
    const box = scroller.current;
    if (!box) return;
    const r = box.getBoundingClientRect();
    const midX = r.left + r.width / 2;
    const midY = r.top + r.height * READING_LINE;
    let best: { el: HTMLElement; b: DOMRect; d: number } | null = null;
    for (const el of box.querySelectorAll<HTMLElement>("[data-ink-layer]")) {
      const b = el.getBoundingClientRect();
      const d = midY < b.top ? b.top - midY : midY > b.bottom ? midY - b.bottom : 0;
      if (!best || d < best.d) best = { el, b, d };
    }
    const where = best && layerAt(best.el.dataset.inkLayer ?? "");
    if (!best || !where) return;
    const { b } = best;
    const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
    const round = (v: number) => Math.round(v * 1e4) / 1e4;
    const tb: TextBox = {
      t: "tx",
      id: newTextId(),
      x: round(clamp((midX - b.left) / b.width - 0.15, 0.02, 0.7)),
      y: round(clamp((midY - b.top) / b.width, 0.02, Math.max(0.02, b.height / b.width - 0.1))),
      s: ink.tx.s / 1000,
      c: ink.tx.c,
      v: "",
    };
    // On screen straight away, so the keyboard can come up from this tap.
    flushSync(() => {
      notes.addText(where, tb);
      setChosen({ ...where, id: tb.id });
    });
    focusTextBox(tb.id);
  };
  const styleText = (patch: { s?: number; c?: string }) => {
    if (!chosen) return;
    const s = patch.s === undefined ? undefined : patch.s / 1000;
    notes.changeText(chosen, { ...(s === undefined ? {} : { s }), ...(patch.c ? { c: patch.c } : {}) }, `style:${chosen.id}`);
    changeInk({ ...ink, tx: { ...ink.tx, ...patch } });
  };
  const sequence = useRef<HTMLDivElement>(null);
  // The sequence only closes when it's dragged down past its first line.
  const firstLine = () => {
    const first = sequence.current?.firstElementChild as HTMLElement | null | undefined;
    const content = sequence.current?.parentElement;
    if (!first || !content) return 70;
    const top = first.getBoundingClientRect().top - content.getBoundingClientRect().top + content.scrollTop;
    return 24 + top + Math.min(first.offsetHeight, Math.round(size * LINE));
  };
  const list = useRef<HTMLDivElement>(null);
  // What's scrolled through: the standard set's songs, or the own set's pages; and the song each is.
  const blocks = useCallback(() => {
    const els = Array.from(pages.current?.querySelectorAll<HTMLElement>(own ? "[data-pdf-page]" : "[data-song]") ?? []);
    let last = 0;
    return els.map((el, i) => {
      // A page past the standard set's last (or of a song since taken out) goes with the song before it.
      const song = own ? (songAt.get(session.ownSet?.pages[i] ?? "") ?? -1) : i;
      if (song >= 0) last = song;
      return { el, song: last };
    });
  }, [own, session, songAt]);
  /** Just switched sets: the song to stay on until the viewer scrolls. */
  const pending = useRef<number | null>(null);
  const keep = () => {
    pending.current = null;
  };
  // The block (song or page) at the top of the screen, and how far through it (0–1) that is.
  const top = useRef<{ i: number; part: number } | null>(null);
  const covered = collapsed ? 24 : (height ?? 220);

  const locate = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    const all = blocks();
    if (pending.current != null) {
      const b = all.find((x) => x.song === pending.current);
      if (b) el.scrollTop += b.el.getBoundingClientRect().top - box.top;
      setAt(pending.current);
      return;
    }
    const under = phone ? Math.min(covered, box.height * 0.8) : 0;
    const line = box.top + (box.height - under) * READING_LINE;
    let now = 0;
    all.forEach((b, i) => {
      if (b.el.getBoundingClientRect().top <= line) now = i;
    });
    // The very top and the very end: short songs there may not be the ones on the line.
    if (el.scrollTop <= 0) now = 0;
    else if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) now = Math.max(0, all.length - 1);
    // None yet: the own set is still loading.
    if (all.length) setAt(all[now]!.song);
    all.forEach((b, i) => {
      const r = b.el.getBoundingClientRect();
      if ((i === 0 || r.top <= box.top)) top.current = { i, part: (box.top - r.top) / (r.height || 1) };
    });
  }, [covered, phone, blocks]);
  // Scrolling fires far more often than the screen redraws: work out where we are once a frame.
  const locating = useRef(0);
  const onScroll = () => {
    if (pageZoom) {
      clearTimeout(saveSoon.current);
      saveSoon.current = setTimeout(() => latestSave.current(), 250);
    }
    if (locating.current) return;
    locating.current = requestAnimationFrame(() => {
      locating.current = 0;
      locate();
    });
  };
  useEffect(() => () => cancelAnimationFrame(locating.current), []);

  // ---- Each page's own zoom (tap mode on a phone) ----
  /** The songsheet pages (and the stand-ins for songs without one), in order. */
  const units = () => Array.from(pages.current?.querySelectorAll<HTMLElement>("[data-pdf-page], [data-flip]") ?? []);
  /** A page's key: its songsheet's address and its page number (none for a stand-in). */
  const unitKey = (u: HTMLElement) => {
    const sheet = u.closest<HTMLElement>("[data-sheet-key]")?.dataset.sheetKey;
    return sheet && u.dataset.pdfPage != null ? `${sheet}#${u.dataset.pdfPage}` : null;
  };
  /** The padding above the first page (every page sits that far below the one before), unzoomed. */
  const gap = phone ? 8 : 16;
  /** The page at the top of the screen: the last one whose top has reached it. */
  const pageAtTop = (all: HTMLElement[]) => {
    const box = scroller.current?.getBoundingClientRect();
    if (!box) return -1;
    const line = box.top + gap * (zoomControl.current?.zoom() ?? 1) + 2;
    let cur = 0;
    all.forEach((u, i) => {
      if (u.getBoundingClientRect().top <= line) cur = i;
    });
    return all.length ? cur : -1;
  };
  /** Opened, the first page's remembered zoom has been put back (or they've touched the songsheets first). */
  const viewsReady = useRef(false);
  /** Remember the zoom of the page on screen, and where on it the screen is. */
  const saveView = () => {
    const box = scroller.current?.getBoundingClientRect();
    const c = zoomControl.current;
    if (!pageZoom || !viewsReady.current || !box || !c) return;
    const all = units();
    const u = all[pageAtTop(all)];
    const key = u && unitKey(u);
    if (!u || !key) return;
    const r = u.getBoundingClientRect();
    if (r.width) writePageView(key, [Math.round(c.zoom() * 1000) / 1000, (box.left - r.left) / r.width, (box.top - r.top) / r.width, Date.now()]);
  };
  /**
   * Show page `u` at its remembered zoom and place; never zoomed in on before, at the zoom now (and as far
   * across), its top at the top. A page last seen at 1× opens at its top.
   */
  const showPage = (u: HTMLElement) => {
    const c = zoomControl.current;
    const content = pages.current;
    const box = scroller.current?.getBoundingClientRect();
    if (!c || !content || !box) return false;
    const key = unitKey(u);
    const saved = key ? readPageViews()[key] : undefined;
    const z = c.zoom();
    const r = u.getBoundingClientRect();
    const e = content.getBoundingClientRect();
    // The page's place and width in the content, unzoomed.
    const x = (r.left - e.left) / z;
    const y = (r.top - e.top) / z;
    const w = r.width / z;
    if (saved && saved[0] > 1) c.set(saved[0], x + saved[1] * w, y + saved[2] * w);
    else c.set(saved ? 1 : z, (box.left - e.left) / z, y - gap);
    return true;
  };
  const saveSoon = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latestSave = useRef(saveView);
  useLayoutEffect(() => {
    latestSave.current = saveView;
  });
  // Zoomed (or back to 1×): remembered for the page.
  useEffect(() => {
    latestSave.current();
  }, [zoom]);
  // Leaving tap mode (writing on the songsheets, say) remembers where the page on screen was. (Closing
  // presentation mode is covered by the save a quarter of a second after each scroll or zoom.)
  useLayoutEffect(() => {
    if (!pageZoom) return;
    return () => latestSave.current();
  }, [pageZoom]);
  // Opened: once the page at the top has loaded, it goes back to its remembered zoom.
  useEffect(() => {
    const content = pages.current;
    if (!pageZoom || !content || viewsReady.current) return;
    const tryNow = () => {
      if (viewsReady.current) return;
      const all = units();
      const u = all[pageAtTop(all)];
      if (!u || !unitKey(u) || u.getBoundingClientRect().height < 50) return;
      viewsReady.current = true;
      const saved = readPageViews()[unitKey(u)!];
      if (saved && saved[0] > 1) showPage(u);
    };
    const watch = new ResizeObserver(tryNow);
    watch.observe(content);
    const touched = () => (viewsReady.current = true);
    content.addEventListener("pointerdown", touched);
    return () => {
      watch.disconnect();
      content.removeEventListener("pointerdown", touched);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening (and per switch to tap mode)
  }, [pageZoom]);

  // ---- Flipping a page at a time (tap or swipe mode) ----
  /**
   * The next (1) or previous (-1) songsheet page, its top at the top of the screen. A page taller than
   * the screen (or than what the sequence sheet leaves of it) is gone through a screenful at a time first.
   */
  const flip = useCallback(
    (d: 1 | -1) => {
      const el = scroller.current;
      const content = pages.current;
      if (!el || !content) return;
      keep();
      const box = el.getBoundingClientRect();
      const view = box.height - (phone ? Math.min(covered, box.height * 0.8) : 0);
      const z = pageZoom ? (zoomControl.current?.zoom() ?? 1) : 1;
      // Every page sits the padding above the first page down.
      const top = box.top + gap * z;
      const els = Array.from(content.querySelectorAll<HTMLElement>("[data-pdf-page], [data-flip]"));
      const units = els.map((u) => u.getBoundingClientRect());
      if (!units.length) return;
      let cur = 0;
      units.forEach((r, i) => {
        if (r.top <= top + 2) cur = i;
      });
      // Tap mode on a phone: a page has its own zoom. Zoomed in, a tap goes straight to the next (or
      // previous) page; at 1× a tall page is still gone through a screenful at a time first.
      const to = (i: number) => {
        const u = els[i];
        if (!u) return;
        saveView();
        showPage(u);
      };
      if (pageZoom && z > 1) return to(cur + d);
      const r = units[cur]!;
      let by: number | null = null;
      // Less of a page than this left to see (under the sequence sheet, say) isn't a flip of its own:
      // it'd look like the same page nudged up.
      const nudge = view * 0.15;
      if (d > 0) {
        if (r.top <= top + 2 && r.bottom - (box.top + view) > nudge) by = Math.min(view * 0.9, r.bottom - (box.top + view));
        else {
          const next = units.findIndex((u) => u.top > top + 2);
          if (next >= 0 && pageZoom) return to(next);
          if (next >= 0) by = units[next]!.top - top;
        }
      } else if (r.top < top - nudge) by = Math.max(-view * 0.9, r.top - top);
      else if (cur > 0 && pageZoom) return to(cur - 1);
      else if (cur > 0) by = units[cur - 1]!.top - top;
      else by = r.top - top;
      if (by) el.scrollTop += by;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- saveView / showPage read refs only
    [phone, covered, pageZoom, gap],
  );
  const inSide = useCallback((x: number) => {
    const r = scroller.current?.getBoundingClientRect();
    return Boolean(r) && (x < r!.left + r!.width / 3 || x > r!.left + (r!.width * 2) / 3);
  }, []);
  useLayoutEffect(() => {
    sideTap.current = flipping && session.nav === "tap" ? inSide : null;
  });
  /** Tap mode: the left third goes back a page, the right third on. */
  const onTap = (e: React.MouseEvent) => {
    // (Zoomed in too.)
    if (!flipping || session.nav !== "tap" || !pages.current?.contains(e.target as Node)) return;
    if ((e.target as Element).closest?.("[data-text-box], button, a, input, textarea")) return;
    const r = scroller.current!.getBoundingClientRect();
    if (e.clientX < r.left + r.width / 3) flip(-1);
    else if (e.clientX > r.left + (r.width * 2) / 3) flip(1);
  };
  // Swipe mode: a quick sideways swipe on the songsheets; left goes on a page, right goes back.
  useEffect(() => {
    const el = pages.current;
    if (!el || !flips || session.nav !== "swipe") return;
    let start: { x: number; y: number; at: number } | null = null;
    const down = (e: TouchEvent) => {
      start = e.touches.length === 1 ? { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY, at: e.timeStamp } : null;
    };
    const up = (e: TouchEvent) => {
      const s = start;
      start = null;
      const t = e.changedTouches[0];
      if (!s || !t || e.touches.length) return;
      const dx = t.clientX - s.x;
      const dy = t.clientY - s.y;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5 && e.timeStamp - s.at < 800) flip(dx < 0 ? 1 : -1);
    };
    const cancel = () => (start = null);
    el.addEventListener("touchstart", down, { passive: true });
    el.addEventListener("touchend", up);
    el.addEventListener("touchcancel", cancel);
    return () => {
      el.removeEventListener("touchstart", down);
      el.removeEventListener("touchend", up);
      el.removeEventListener("touchcancel", cancel);
    };
  }, [flips, session.nav, flip]);
  // Either mode, with a keyboard or a mouse: the arrow keys (and Page Up / Down, Space), and the
  // wheel a page per turn (a trackpad's flick keeps sending: only the first of a run flips).
  useEffect(() => {
    if (!flips) return;
    const key = (e: KeyboardEvent) => {
      if ((e.target as Element).closest?.("input, textarea, select, [contenteditable='true']")) return;
      const d = ["ArrowRight", "ArrowDown", "PageDown", " "].includes(e.key) ? 1 : ["ArrowLeft", "ArrowUp", "PageUp"].includes(e.key) ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      flip(d);
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [flips, flip]);
  const lastWheel = useRef(0);
  const onWheel = (e: React.WheelEvent) => {
    keep();
    if (!flips || Math.abs(e.deltaY) < 4) return;
    const quiet = e.timeStamp - lastWheel.current > 300;
    lastWheel.current = e.timeStamp;
    if (quiet) flip(e.deltaY > 0 ? 1 : -1);
  };

  // Switching styles resizes the songsheets: stay at the same place in the same song.
  useLayoutEffect(() => {
    const el = scroller.current;
    const b = top.current && blocks()[top.current.i]?.el;
    if (!el || !b || !top.current) return;
    const r = b.getBoundingClientRect();
    el.scrollLeft = 0;
    el.scrollTop += r.top + top.current.part * r.height - el.getBoundingClientRect().top;
    // Only when the style changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phone]);

  // Switching sets: stay on the same song, while the other set's pages load in.
  const wasOwn = useRef(own);
  useLayoutEffect(() => {
    if (wasOwn.current === own) return;
    wasOwn.current = own;
    pending.current = at;
    top.current = null;
    locate();
  }, [own, at, locate]);

  // Pages loading in change where everything is.
  useEffect(() => {
    const inner = scroller.current?.firstElementChild;
    if (!inner) return;
    const observer = new ResizeObserver(locate);
    observer.observe(inner);
    return () => observer.disconnect();
  }, [locate]);

  // The column's highlighted song stays in the middle of it, like a lyrics screen. One too tall for that
  // starts just under the fade at the top.
  const centre = useCallback(
    (behavior: ScrollBehavior) => {
      const box = list.current;
      const el = box?.firstElementChild?.children[at] as HTMLElement | undefined;
      if (!box || !el || !box.clientHeight) return;
      const tall = el.offsetHeight * ENLARGED;
      const room = box.clientHeight * (1 - 2 * FADE);
      const middle = el.offsetTop + el.offsetHeight / 2;
      const top = tall > room ? middle - tall / 2 - box.clientHeight * FADE : middle - box.clientHeight / 2;
      box.scrollTo({ top, behavior });
    },
    [at],
  );
  const placed = useRef(false);
  useLayoutEffect(() => {
    const still = !placed.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    placed.current = true;
    centre(still ? "instant" : "smooth");
  }, [centre]);
  // Its size and its text's change with the window, and it's hidden in the phone style.
  const measured = useRef("");
  useEffect(() => {
    const box = list.current;
    const inner = box?.firstElementChild;
    if (!box || !inner) return;
    const observer = new ResizeObserver(() => {
      const now = `${box.clientHeight} ${box.clientWidth} ${inner.clientHeight}`;
      if (now === measured.current) return;
      measured.current = now;
      centre("instant");
    });
    observer.observe(box);
    observer.observe(inner);
    return () => observer.disconnect();
  }, [centre]);

  /** The handwriting over a songsheet's pages (`sheet`: its key; `fingerprint`: what it is now). */
  // Only on Own: Standard is never written on.
  const overlay = (sheet: string, fingerprint: string) =>
    inked
      ? function InkOver(page: number) {
          const id = `${sheet}|${fingerprint}|${page}`;
          const where = { sheet, fingerprint, page };
          const text: TextEvents = {
            select: (box) => setChosen(box ? { ...where, id: box } : null),
            change: (box, patch, merge) => notes.changeText({ ...where, id: box }, patch, merge),
            remove: (box) => {
              notes.removeText({ ...where, id: box });
              setChosen((c) => (c?.id === box ? null : c));
            },
          };
          return (
            <InkLayer
              id={id}
              marks={notes.marks(sheet, fingerprint, page)}
              settings={ink}
              active={annotating && notes.ready}
              zoom={zoom}
              selected={chosen && chosen.sheet === sheet && chosen.fingerprint === fingerprint && chosen.page === page ? chosen.id : null}
              onStroke={(stroke) => notes.add(sheet, fingerprint, page, stroke)}
              text={text}
            />
          );
        }
      : undefined;
  if (!songs.length) return <p className="p-4 text-sm text-muted">No songs planned yet.</p>;
  const song = songs[Math.min(at, songs.length - 1)]!;
  return (
    <div className="relative flex min-h-0 flex-1">
      {annotating && (
        <ToolIsland
          settings={ink}
          onSettings={changeInk}
          canUndo={notes.canUndo}
          canRedo={notes.canRedo}
          onUndo={notes.undo}
          onRedo={notes.redo}
          status={notes.status}
          phone={phone}
          text={chosenBox}
          onAddText={addText}
          onTextStyle={styleText}
        />
      )}
      {/* Flipping: it doesn't scroll freely (until zoomed in), only a page at a time. */}
      <div ref={scroller} onScroll={onScroll} onWheel={onWheel} onClick={onTap} onPointerDown={keep} onTouchStart={keep} onKeyDown={keep} className={`min-w-0 overscroll-contain ${flips ? "overflow-hidden" : "overflow-y-auto"} ${phone ? "flex-1" : "w-1/2 flex-none"}`}>
        <div>
          {/* Flipping: a finger drag moves nothing (else a swipe's slight up or down scrolls the window behind). */}
          <div ref={pages} className={`space-y-3 ${phone ? "p-2" : "p-4"} ${flips ? "touch-none" : phone ? "touch-pan-x touch-pan-y" : ""}`}>
            {own && session.ownSet && (
              <div key={session.ownSet.id} data-sheet-key={`own:${session.ownSet.id}`}>
                <PdfSheet
                  src={`/api/sessions/${planId}/own-set?v=${session.ownSet.id}`}
                  title="Your own set"
                  zoom={zoom}
                  onSettled={() => {}}
                  overlay={overlay("own", `own:${session.ownSet.id}`)}
                />
              </div>
            )}
            {!own && songs.map((item, i) => {
              const mine = sheets.filter((s) => songAt.get(s.item.id) === i);
              return (
                <section
                  key={item.id}
                  data-song
                  aria-label={item.title || `Song ${i + 1}`}
                  className="space-y-3"
                >
                  {mine.map((s) => {
                    const order = sheets.indexOf(s);
                    const src = sessionSheetSrc(planId, s, capos.get(s.item.id) ?? 0);
                    return order <= settled ? (
                      // data-sheet-key: what each page's remembered zoom goes by (tap mode).
                      <div key={`${s.item.id}${s.to ? "-to" : ""}`} data-sheet-key={src}>
                        <PdfSheet
                          src={src}
                          title={`${s.name ?? (s.item.title || "Songsheet")}${s.label ? ` (${s.label})` : ""}`}
                          zoom={zoom}
                          onSettled={() => setSettled((v) => Math.max(v, order + 1))}
                          // The song and its sheet's address (key, file, customised version): change any and these notes no longer show.
                          overlay={overlay(`${s.item.id}${s.to ? "-to" : ""}`, `${s.item.song_id ?? ""}|${src}`)}
                        />
                      </div>
                    ) : (
                      <div key={`${s.item.id}${s.to ? "-to" : ""}`} data-flip className="flex aspect-[8.5/11] w-full items-center justify-center rounded-lg bg-surface text-sm text-muted">
                        {s.name ?? s.item.title}
                      </div>
                    );
                  })}
                  {!mine.length && (
                    <div data-flip className="flex min-h-64 items-center justify-center rounded-lg border border-dashed border-border bg-surface p-4 text-center text-sm text-muted">
                      {item.title || "Song to be chosen"}: no songsheet
                    </div>
                  )}
                </section>
              );
            })}
          </div>
          <div className={phone ? "" : "hidden"}>
            <BottomSheet label="Sequence" overNav={false} snap={firstLine} height={height} onHeight={setHeight} collapsed={collapsed} onCollapsed={setCollapsed}>
              <div key={song.id} aria-live="polite" style={{ fontSize: size, lineHeight: LINE }} className="h-full overflow-y-auto overscroll-contain px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] [overflow-wrap:anywhere]">
                <SongTitle song={song} n={songs.indexOf(song) + 1} names={session.names} capo={session.capos[song.id]} />
                <div ref={sequence} className="mt-2">
                  {editing && phone ? editor(song) : <SongSequence song={withSequence(song)} highlight={session.myRole} flow />}
                </div>
                {transitions(song)}
              </div>
            </BottomSheet>
          </div>
          {/* Room for a short last song to scroll up to where it counts as the one on screen. */}
          <div aria-hidden className={`h-[40vh] ${phone ? "hidden" : ""}`} />
        </div>
      </div>
      <div
        ref={list}
        role="region"
        aria-label="Song sequences"
        tabIndex={0}
        style={{ maskImage: `linear-gradient(to bottom, transparent, black ${FADE * 100}%, black ${100 - FADE * 100}%, transparent)` }}
        className={`relative w-1/2 overflow-y-auto overscroll-contain pl-6 pr-12 [scrollbar-width:none] text-[clamp(15px,min(1.7vw,3vh),28px)] leading-[1.4] outline-none [overflow-wrap:anywhere] ${phone ? "hidden" : ""}`}
      >
        {/* Narrower than the half, so the enlarged song still fits: at 76% it grows (115%, from its left)
            to just inside the column, so it never comes closer than the column's 48px right padding to
            the screen's edge. Half a screen of room at each end, so the first and last songs can be in
            the middle too. */}
        <div className="mx-auto w-fit max-w-[76%] py-[50vh] space-y-[1.8em]">
          {songs.map((item, i) => (
            <div
              key={item.id}
              aria-current={item === song ? "true" : undefined}
              // Being edited: full size (not enlarged), so the box and its buttons fit.
              className={`origin-left transition duration-200 motion-reduce:transition-none ${item === song ? (editing ? "" : "scale-115") : "opacity-35"}`}
            >
              <SongTitle song={item} n={i + 1} names={session.names} capo={session.capos[item.id]} />
              <div className="mt-[0.5em]">
                {editing && item === song && !phone ? editor(item) : <SongSequence song={withSequence(item)} highlight={session.myRole} />}
              </div>
              {transitions(item)}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const NO_MARKS: Mark[] = [];
const newTextId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
/** An ink layer's songsheet and page, from its id ("sheet|fingerprint|page"; the fingerprint may have | in it). */
function layerAt(id: string): Omit<TextAt, "id"> | null {
  const parts = id.split("|");
  const page = Number(parts.pop());
  const sheet = parts.shift();
  return sheet && parts.length && Number.isInteger(page) ? { sheet, fingerprint: parts.join("|"), page } : null;
}
/** `merge`: the next change of the same kind (typing in the same text box, say) joins this step. */
type InkStep = { sheet: string; before: SheetInk | undefined; after: SheetInk | undefined; merge?: string };
/** Where a text box is: its songsheet (and what that is now), page, and id. */
type TextAt = { sheet: string; fingerprint: string; page: number; id: string };
/** Text boxes left empty are tidied away. */
/**
 * Notes written on a songsheet still belong on it now: the same song and file. A fingerprint is the
 * song's id and the sheet's address; the address's query (?key=…, &to=1, ?v=<customised version>) is
 * only its key or version, so a song moved to another key keeps its notes.
 */
const sameSong = (a: string, b: string) => a.split("?")[0] === b.split("?")[0];

const dropEmptyText = (ink: SheetInk): SheetInk =>
  ink.pages.some((p) => p.some((m) => isText(m) && !m.v.trim())) ? { ...ink, pages: ink.pages.map((p) => p.filter((m) => !isText(m) || m.v.trim())) } : ink;

/**
 * The viewer's handwriting on this session's songsheets: loaded once, autosaved a moment after each
 * stroke (and straight away when presentation mode closes or the app is put away), with undo and redo.
 * A songsheet whose song has changed since (the worship leader chose another song, or attached another
 * file) shows clean, and its next stroke replaces the old notes; the other songsheets keep theirs. A
 * new key (or customised sheet) keeps them: see sameSong.
 */
type Annotations = ReturnType<typeof useAnnotations>;

function useAnnotations(planId: string) {
  const [all, setAll] = useState<Record<string, SheetInk> | null>(null);
  const store = useRef<Record<string, SheetInk>>({});
  const [history, setHistory] = useState<{ undo: InkStep[]; redo: InkStep[] }>({ undo: [], redo: [] });
  const [status, setStatus] = useState<"saved" | "saving" | "failed">("saved");
  const pending = useRef(new Map<string, SheetInk>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const chain = useRef<Promise<void>>(Promise.resolve());
  /** Retrying a failed save later calls the latest flush. */
  const retry = useRef<() => void>(() => {});

  useEffect(() => {
    let live = true;
    myAnnotations(planId).then((loaded) => {
      if (!live) return;
      // One left empty last time isn't shown (and goes with the songsheet's next save).
      const a = Object.fromEntries(Object.entries(loaded).map(([sheet, ink]) => [sheet, dropEmptyText(ink)]));
      store.current = a;
      setAll(a);
    });
    return () => {
      live = false;
    };
  }, [planId]);

  // One save at a time, so an older one never lands after a newer one.
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    chain.current = chain.current.then(async () => {
      const batch = [...pending.current];
      pending.current.clear();
      if (!batch.length) return;
      const results = await Promise.all(batch.map(([sheet, ink]) => saveAnnotation(planId, sheet, ink).catch(() => ({ ok: false as const }))));
      let failed = false;
      results.forEach((res, i) => {
        if (res.ok) return;
        failed = true;
        const [sheet, ink] = batch[i]!;
        if (!pending.current.has(sheet)) pending.current.set(sheet, ink);
      });
      if (failed) {
        setStatus("failed");
        timer.current = setTimeout(() => retry.current(), 5000);
      } else if (!pending.current.size) setStatus("saved");
    });
  }, [planId]);
  useEffect(() => {
    retry.current = flush;
    const away = () => document.visibilityState === "hidden" && flush();
    document.addEventListener("visibilitychange", away);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", away);
      window.removeEventListener("pagehide", flush);
      // Presentation mode closed: whatever's waiting goes now.
      flush();
    };
  }, [flush]);

  const put = (sheet: string, ink: SheetInk | undefined) => {
    const next = { ...store.current };
    if (ink) next[sheet] = ink;
    else delete next[sheet];
    store.current = next;
    setAll(next);
    pending.current.set(sheet, ink ?? { fingerprint: "", pages: [] });
    if (status !== "failed") setStatus("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 800);
  };
  const shown = (sheet: string, fingerprint: string) => {
    const ink = all?.[sheet];
    return ink && sameSong(ink.fingerprint, fingerprint) ? ink : null;
  };
  /**
   * Change one page's marks, as a step to undo. With `merge` the same as the last step's, it joins
   * that step instead; `drop`: true if, joined, the two cancel out (a text box made and left empty).
   */
  const edit = (sheet: string, fingerprint: string, page: number, change: (marks: Mark[]) => Mark[], merge?: string, drop?: (last: InkStep) => boolean) => {
    const before = store.current[sheet];
    const pages = before && sameSong(before.fingerprint, fingerprint) ? before.pages.slice() : [];
    while (pages.length <= page) pages.push([]);
    pages[page] = change(pages[page]!);
    const after = { fingerprint, pages };
    put(sheet, after);
    setHistory((h) => {
      const last = h.undo.at(-1);
      if (merge && last?.merge === merge && last.sheet === sheet) {
        return { undo: drop?.(last) ? h.undo.slice(0, -1) : [...h.undo.slice(0, -1), { ...last, after }], redo: [] };
      }
      return { undo: [...h.undo.slice(-199), { sheet, before, after, merge }], redo: [] };
    });
  };
  /** A text box as it is now (from the store, so a page's handlers from an earlier render still see the latest). */
  const text = (at: TextAt) => {
    const ink = store.current[at.sheet];
    return ink && sameSong(ink.fingerprint, at.fingerprint) ? ink.pages[at.page]?.find((m): m is TextBox => isText(m) && m.id === at.id) : undefined;
  };
  return {
    ready: all !== null,
    /** Any notes at all (so there's an Own to switch to). */
    any: Object.values(all ?? {}).some((ink) => ink.pages.some((p) => p.length)),
    status,
    marks: (sheet: string, fingerprint: string, page: number) => shown(sheet, fingerprint)?.pages[page] ?? NO_MARKS,
    add: (sheet: string, fingerprint: string, page: number, stroke: Stroke) => edit(sheet, fingerprint, page, (marks) => [...marks, stroke]),
    text,
    /** A new text box (typing in it straight after is undone with it). */
    addText: (at: Omit<TextAt, "id">, box: TextBox) => edit(at.sheet, at.fingerprint, at.page, (marks) => [...marks, box], `tx:${box.id}`),
    changeText: (at: TextAt, patch: Partial<TextBox>, merge?: string) => {
      if (!text(at)) return;
      edit(at.sheet, at.fingerprint, at.page, (marks) => marks.map((m) => (isText(m) && m.id === at.id ? { ...m, ...patch, t: "tx", id: m.id } : m)), merge);
    },
    removeText: (at: TextAt) => {
      const box = text(at);
      if (!box) return;
      // Made and left empty (nothing else done since): as if it never was.
      const empty = !box.v.trim();
      const madeIn = (step: InkStep) => !step.before || !sameSong(step.before.fingerprint, at.fingerprint) || !step.before.pages[at.page]?.some((m) => isText(m) && m.id === at.id);
      edit(at.sheet, at.fingerprint, at.page, (marks) => marks.filter((m) => !(isText(m) && m.id === at.id)), empty ? `tx:${at.id}` : undefined, empty ? madeIn : undefined);
    },
    canUndo: history.undo.length > 0,
    canRedo: history.redo.length > 0,
    undo: () => {
      const step = history.undo.at(-1);
      if (!step) return;
      put(step.sheet, step.before);
      setHistory((h) => ({ undo: h.undo.slice(0, -1), redo: [...h.redo, step] }));
    },
    redo: () => {
      const step = history.redo.at(-1);
      if (!step) return;
      put(step.sheet, step.after);
      setHistory((h) => ({ undo: [...h.undo, step], redo: h.redo.slice(0, -1) }));
    },
  };
}

/** `capo`: the viewer's own capo on it ("Add capo"), in orange after its title and key (a medley: after the last song's key). */
function SongTitle({ song, n, names, capo }: { song: PlanItem; n: number; names: Record<string, string>; capo?: number }) {
  const key = keyLabel(song.key, song.transpose_to);
  const lead = leadOf(song, (id) => names[id]);
  const c = capoLabel(capo);
  return (
    <p className="font-bold">
      {n}. {song.title || "Song to be chosen"}
      {key && ` (${key})`}
      {c && (
        <span title={`Your capo: songsheet ${Math.abs(capo!)} semitone${Math.abs(capo!) === 1 ? "" : "s"} ${capo! > 0 ? "lower" : "higher"}`} className="text-orange-500">
          {" "}
          {c}
        </span>
      )}
      {song.bpm && ` - ${song.bpm}bpm`}
      {lead && ` [${lead}]`}
    </p>
  );
}

/** The transitions after a song, under its sequence: "Transition", then what happens in it. */
function SongTransitions({ items }: { items: PlanItem[] }) {
  if (!items.length) return null;
  return (
    <>
      {items.map((t) => (
        <div key={t.id} className="mt-[1em]">
          <p className="font-bold">Transition</p>
          <p className="mt-[0.25em] whitespace-pre-wrap">{t.notes.trim() || <span className="text-muted">No details yet.</span>}</p>
        </div>
      ))}
    </>
  );
}

function SongSequence({ song, highlight, flow }: { song: PlanItem; highlight: string | null; flow?: boolean }) {
  if (!song.sequence?.length) return <p className="text-muted">No sequence yet.</p>;
  return <SequenceLines steps={song.sequence} highlight={highlight} flow={flow} pills />;
}
