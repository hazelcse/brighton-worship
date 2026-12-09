"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { acquireLock, getSheetSections, publishCustomSheet, releaseLock, renewLock, saveDraft, type SongSections } from "@/app/(app)/sessions/actions";
import { BottomSheet } from "@/components/sessions/bottom-sheet";
import { uploadSrc } from "@/components/sessions/plan-editor";
import { IconButton, LeavePrompt, SavePrompt } from "@/components/sessions/workbench";
import { PdfSheetPreview } from "@/components/songs/pdf-viewer-dialog";
import {
  LOCK_RENEW_MS,
  MAJOR_KEYS,
  chordKeyLines,
  customSheetTitle,
  transposeChordLines,
  isSecondary,
  majorKey,
  newId,
  partHeading,
  publishedSheet,
  sheetHasUnpublished,
  type CustomSheet,
  type PlanItem,
  type PlanLink,
  type PlanSection,
  type SheetPart,
} from "@/lib/session-plan";

type Kind = "lyrics" | "chords";
type Found = { item: PlanItem; second: PlanItem | null };

/** The song (and its secondary song) in a plan. */
function findSong(plan: PlanSection[], itemId: string): Found | null {
  for (const s of plan) {
    const n = s.items.findIndex((i) => i.id === itemId);
    if (n >= 0) return { item: s.items[n], second: isSecondary(s.items, n + 1) ? s.items[n + 1] : null };
  }
  return null;
}

const EMPTY: CustomSheet = { lyrics: [], chords: [] };

/**
 * From 1024px each half scrolls on its own: held under the nav (as the session editor's song bank),
 * as tall as the window allows, with no scrollbar showing. Phones and tablets: one column, the page scrolls.
 */
const PANE = "lg:sticky lg:top-[4.5rem] lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:overscroll-contain lg:[scrollbar-width:none] lg:[&::-webkit-scrollbar]:hidden";

/**
 * Customising one song's songsheet for a session: its own songsheets on the left (phones: in a
 * pull-up), and on the right the new sheet, built from the sections scanned from them, in the order
 * they're clicked in the toolbar's Add lyrics / Add chords. Saved into the worship leaders' draft,
 * like the session editor (the same lock, save and leave prompts); once saved it replaces the song's
 * songsheet for this session.
 */
export function CustomSheetEditor({
  sessionId,
  itemId,
  plan,
  personal,
  lockedBy,
}: {
  sessionId: string;
  itemId: string;
  /** Another worship leader editing the session (Edit and Publish wait for them). */
  lockedBy: string | null;
  /** The worship leaders' copy of the plan (their revised draft, else the plan). */
  plan: PlanSection[];
  personal: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [sheet, setSheet] = useState<CustomSheet>(EMPTY);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lockMessage, setLockMessage] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<{ href: string | null } | null>(null);
  const [sections, setSections] = useState<{ song: SongSections; second: SongSections | null } | null>(null);
  const [sectionsError, setSectionsError] = useState<string | null>(null);
  const [menu, setMenu] = useState<Kind | null>(null);
  /** Editing: the section picked on the sheet (lyrics added go after it). */
  const [selected, setSelected] = useState<string | null>(null);
  /** A chord section's right-click menu. */
  const [chordMenu, setChordMenu] = useState<{ id: string; at: { x: number; y: number } } | null>(null);
  // Phones: the songsheets' pull-up.
  const [sheetsOpen, setSheetsOpen] = useState(false);
  const [pullHeight, setPullHeight] = useState<number | null>(null);
  const [pullCollapsed, setPullCollapsed] = useState(false);

  const found = findSong(plan, itemId);
  /** What's published, and whether the saved songsheet differs from it. */
  const live = found ? publishedSheet(found.item) : null;
  const unpublished = Boolean(found && sheetHasUnpublished(found.item.custom_sheet));

  async function publish() {
    const removing = !found?.item.custom_sheet?.lyrics.length && !found?.item.custom_sheet?.chords.length;
    const ok = confirm(
      removing
        ? "Publish this? The band goes back to the song's own songsheets."
        : "Publish this songsheet? The band sees it in place of the song's songsheets in the session and Presentation.",
    );
    if (!ok) return;
    setBusy(true);
    setError(null);
    const res = await publishCustomSheet(sessionId, itemId);
    setBusy(false);
    if (res.ok) router.refresh();
    else setError(res.message);
  }
  const shown = editing ? sheet : (found?.item.custom_sheet ?? EMPTY);

  // The sections the songsheets have, for the Add menus (chords in the songs' keys).
  useEffect(() => {
    let cancelled = false;
    getSheetSections(sessionId, itemId).then((res) => {
      if (cancelled) return;
      if ("error" in res) setSectionsError(res.error);
      else setSections(res);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, itemId, found?.item.key, found?.second?.key, found?.item.song_id, found?.second?.song_id]);

  // ---- editing (as the session editor: nothing saves until the floppy disk) ----
  const latestPlan = useRef<PlanSection[]>(plan);
  const latestLinks = useRef<PlanLink[]>([]);
  const latestSheet = useRef<CustomSheet>(EMPTY);
  const base = useRef<string | null>(null);
  const editingRef = useRef(false);
  const dirtyRef = useRef(false);
  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  const stopEditing = useCallback(
    (message: string | null) => {
      editingRef.current = false;
      setEditing(false);
      setDirty(false);
      setMenu(null);
      setSelected(null);
      setChordMenu(null);
      setLeaving(null);
      setLockMessage(message);
      router.refresh();
    },
    [router],
  );

  const startEditing = useCallback(async () => {
    setBusy(true);
    setError(null);
    setLockMessage(null);
    const res = await acquireLock(sessionId);
    setBusy(false);
    if (!res.ok) {
      setLockMessage(res.message);
      router.refresh();
      return;
    }
    const start = res.workbench.revision?.plan ?? res.workbench.plan;
    const song = findSong(start, itemId);
    if (!song) {
      await releaseLock(sessionId);
      setLockMessage("This song isn't in the session any more.");
      router.refresh();
      return;
    }
    latestPlan.current = start;
    latestLinks.current = res.workbench.revision?.links ?? res.workbench.links;
    base.current = res.version;
    const begin = song.item.custom_sheet ?? EMPTY;
    latestSheet.current = begin;
    setSheet(begin);
    setDirty(false);
    editingRef.current = true;
    setEditing(true);
  }, [sessionId, itemId, router]);

  const change = useCallback((fn: (s: CustomSheet) => CustomSheet) => {
    setSheet((s) => {
      const next = fn(s);
      latestSheet.current = next;
      return next;
    });
    setDirty(true);
  }, []);

  /** The plan with this song's customised songsheet as it is now (none if it's empty). */
  const planToSave = useCallback(() => {
    // Kept while there's a working copy or a published one (saving never touches what's published).
    const sh = latestSheet.current;
    const custom = sh.lyrics.length || sh.chords.length || sh.published ? sh : undefined;
    return latestPlan.current.map((s) => ({
      ...s,
      items: s.items.map((i) => {
        if (i.id !== itemId) return i;
        const { custom_sheet: _old, ...rest } = i;
        void _old;
        return custom ? { ...rest, custom_sheet: custom } : rest;
      }),
    }));
  }, [itemId]);

  const saveAndStop = useCallback(async (): Promise<boolean> => {
    setBusy(true);
    setError(null);
    const res = await saveDraft(sessionId, planToSave(), latestLinks.current, base.current);
    setBusy(false);
    if (res.ok) {
      stopEditing(null);
      return true;
    }
    if (res.lostLock) stopEditing(res.message);
    else setError(res.message);
    return false;
  }, [sessionId, planToSave, stopEditing]);

  const discardAndStop = useCallback(async () => {
    await releaseLock(sessionId);
    stopEditing(null);
  }, [sessionId, stopEditing]);

  // Keep the lock while editing; if it lapsed, autosave (or let go, with nothing to save).
  useEffect(() => {
    if (!editing) return;
    let saving = false;
    const lost = async () => {
      if (saving || !editingRef.current) return;
      saving = true;
      if (!dirtyRef.current) {
        void releaseLock(sessionId);
        stopEditing(null);
        return;
      }
      const res = await saveDraft(sessionId, planToSave(), latestLinks.current, base.current);
      if (res.ok) stopEditing("You were away long enough for the session to be unlocked, so your changes were saved for you.");
      else if (res.lostLock) stopEditing(res.message);
      else {
        setError(`Your changes couldn't be autosaved (${res.message}). They'll be tried again shortly.`);
        saving = false;
      }
    };
    const beat = setInterval(async () => {
      if (!(await renewLock(sessionId))) lost();
    }, LOCK_RENEW_MS);
    const onVisible = async () => {
      if (document.visibilityState === "visible" && !(await renewLock(sessionId))) lost();
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const onHide = () => {
      if (editingRef.current) navigator.sendBeacon(`/api/sessions/${sessionId}/release`);
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("pagehide", onHide);
    return () => {
      clearInterval(beat);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("pagehide", onHide);
    };
  }, [editing, sessionId, planToSave, stopEditing]);

  // Following a link while editing (e.g. "← Session"): save first, or leave anyway.
  useEffect(() => {
    if (!editing) return;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || (url.pathname === location.pathname && url.search === location.search)) return;
      e.preventDefault();
      e.stopPropagation();
      setLeaving({ href: url.pathname + url.search + url.hash });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [editing]);

  // While someone else is editing, check back now and then so Edit and Publish unlock when they're
  // done (as the session page does).
  useEffect(() => {
    if (editing || !lockedBy) return;
    const t = setInterval(() => router.refresh(), 20_000);
    return () => clearInterval(t);
  }, [editing, lockedBy, router]);

  // Left some other way (the back button): the edits are thrown away and the session unlocked.
  useEffect(() => {
    return () => {
      if (editingRef.current) void releaseLock(sessionId);
    };
  }, [sessionId]);

  if (!found) {
    return (
      <div className="space-y-4">
        <Link href={`/sessions/${sessionId}`} className="text-sm text-muted hover:text-foreground">
          ← Session
        </Link>
        <p className="rounded-xl border border-dashed border-border bg-surface p-6 text-sm text-muted">This song isn&apos;t in the session any more.</p>
      </div>
    );
  }
  const { item, second } = found;

  /**
   * A new section: lyrics go after the selected lyric section (which the new one then becomes, so
   * clicks keep going in order), else at the end; chords always at the end.
   */
  const put = (kind: Kind, part: SheetPart, select: boolean) => {
    const after = kind === "lyrics" ? sheet.lyrics.findIndex((p) => p.id === selected) : -1;
    change((sh) => {
      const list = [...sh[kind]];
      list.splice(after >= 0 ? after + 1 : list.length, 0, part);
      return { ...sh, [kind]: list };
    });
    if (select || after >= 0) setSelected(part.id);
  };
  const keyOf = (from: SheetPart["from"]) => majorKey((from === "secondary" ? second : item)?.key ?? null);
  const add = (kind: Kind, from: SheetPart["from"], s: { label: string; lines: string[] }) =>
    put(kind, { id: newId(), from, label: s.label, lines: s.lines, ...(kind === "chords" ? { key: keyOf(from) } : {}) }, false);
  const addOwn = (kind: Kind) => put(kind, { id: newId(), from: "song", label: "", lines: [], own: true, ...(kind === "chords" ? { key: keyOf("song") } : {}) }, true);
  const sheetApi: SheetApi = {
    selected,
    onSelect: setSelected,
    onPlace: (kind, id, index) =>
      change((sh) => {
        const list = sh[kind].filter((p) => p.id !== id);
        const part = sh[kind].find((p) => p.id === id);
        if (!part) return sh;
        list.splice(index, 0, part);
        return { ...sh, [kind]: list };
      }),
    onRemove: (kind, id) => {
      if (id === selected) setSelected(null);
      change((sh) => ({ ...sh, [kind]: sh[kind].filter((p) => p.id !== id) }));
    },
    onUpdate: (kind, id, patch) => change((sh) => ({ ...sh, [kind]: sh[kind].map((p) => (p.id === id ? { ...p, ...patch } : p)) })),
    onChordMenu: (id, at) => setChordMenu({ id, at }),
  };
  const menuPart = chordMenu ? sheet.chords.find((p) => p.id === chordMenu.id) : undefined;
  const transpose = (id: string, to: string) =>
    change((sh) => ({
      ...sh,
      chords: sh.chords.map((p) => {
        if (p.id !== id) return p;
        const from = majorKey(p.key ?? null) ?? keyOf(p.from);
        const { transposed: _t, ...rest } = p;
        void _t;
        // Back in the song's own key, it's no longer transposed on purpose.
        return { ...rest, lines: transposeChordLines(p.lines, from, to), key: to, ...(to !== keyOf(p.from) ? { transposed: true as const } : {}) };
      }),
    }));

  const originals = [item, second].filter((i): i is PlanItem => Boolean(i));
  const sheetsPanel = (
    <div className="space-y-4">
      {originals.map((i) => {
        // No heading: the songsheet has the song's title on it.
        const src = i.song_id
          ? `/api/sessions/${sessionId}/songsheets/${i.id}?original=1${i.key ? `&key=${encodeURIComponent(i.key)}` : ""}`
          : i.sheet
            ? uploadSrc(sessionId, i)
            : null;
        return src ? (
          <PdfSheetPreview key={i.id} src={src} title={i.title || "Songsheet"} fileName={i.sheet && !i.song_id ? i.sheet.file_name : undefined} />
        ) : (
          <p key={i.id} className="rounded-lg bg-background p-4 text-sm text-muted">
            {i.title || "This song"} has no songsheet yet.
          </p>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-4">
      {!editing ? (
        <div className="flex min-h-9 items-center justify-between gap-2">
          <Link href={`/sessions/${sessionId}`} className="text-sm text-muted hover:text-foreground">
            ← Session
          </Link>
          <div className="flex items-center gap-2">
            <IconButton label={lockedBy ? `${lockedBy} is editing` : "Edit"} onClick={() => void startEditing()} disabled={busy || Boolean(lockedBy)} primary bare>
              {/* Pencil */}
              <path d="M12 20h9" />
              <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
            </IconButton>
            {/* Publish, while the saved songsheet differs from the published one: the accent button
                from 1024px, the paper plane on phones and tablets. */}
            {unpublished && (
              <>
                <button
                  type="button"
                  onClick={() => void publish()}
                  disabled={busy || Boolean(lockedBy)}
                  className="inline-flex h-9 items-center rounded-lg bg-accent px-3 text-sm font-medium text-accent-foreground shadow-sm hover:bg-accent/90 disabled:opacity-60 max-lg:hidden"
                >
                  Publish
                </button>
                <button
                  type="button"
                  onClick={() => void publish()}
                  disabled={busy || Boolean(lockedBy)}
                  aria-label="Publish"
                  title="Publish"
                  className="inline-flex size-9 items-center justify-center rounded-lg bg-accent text-accent-foreground shadow-sm hover:bg-accent/90 disabled:opacity-50 lg:hidden"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <g transform="translate(12 12) rotate(30) scale(0.82) translate(-12 -12)" strokeWidth="2.4">
                      <path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z" />
                      <path d="m21.854 2.147-10.94 10.939" />
                    </g>
                  </svg>
                </button>
              </>
            )}
          </div>
        </div>
      ) : null}

      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
          <h1 className="min-w-0 font-display text-xl font-semibold sm:text-3xl">Customise songsheet</h1>
          {editing ? (
            <span className="rounded-full bg-accent/10 px-2.5 py-0.5 text-xs font-semibold text-accent">Editing</span>
          ) : unpublished ? (
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">{live ? "Unpublished changes" : "Not published"}</span>
          ) : live ? (
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">Published</span>
          ) : null}
        </div>
        {/* Editing: from 1024px Add lyrics / Add chords on the left, × / save at the right. Phones and tablets: a
            toolbar at the top of the screen above the title, as in the session editor, × / save on the
            left and the Add buttons (icons) at the right. */}
        {editing && (
          <div className="flex flex-wrap items-center gap-2 max-lg:order-first max-lg:-mx-4 max-lg:-mt-6 max-lg:border-b max-lg:border-border max-lg:bg-background max-lg:px-4 max-lg:py-1.5 sm:max-lg:-mx-6 sm:max-lg:px-6">
            <IconButton label="Stop editing" onClick={() => (dirty ? setLeaving({ href: null }) : void discardAndStop())} disabled={busy} bare className="max-lg:-ml-2.5 lg:order-1 lg:ml-auto">
              <path d="M18 6 6 18M6 6l12 12" />
            </IconButton>
            <IconButton label="Save changes" onClick={() => void saveAndStop()} disabled={busy} primary bare className="max-lg:-ml-3 max-lg:mr-auto lg:order-2">
              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z" />
              <path d="M17 21v-8H7v8M7 3v5h8" />
            </IconButton>
            <AddMenu
              kind="lyrics"
              open={menu === "lyrics"}
              onOpen={(o) => setMenu(o ? "lyrics" : null)}
              item={item}
              second={second}
              sections={sections}
              error={sectionsError}
              onAdd={add}
              onAddOwn={addOwn}
            />
            <AddMenu
              kind="chords"
              open={menu === "chords"}
              onOpen={(o) => setMenu(o ? "chords" : null)}
              item={item}
              second={second}
              sections={sections}
              error={sectionsError}
              onAdd={add}
              onAddOwn={addOwn}
            />
          </div>
        )}
      </header>

      {lockMessage && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">{lockMessage}</p>}
      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-danger dark:bg-red-950/40">{error}</p>}

      <div className="grid gap-4 lg:grid-cols-2">
        {/* The songs' own songsheets: a column on wide screens, a pull-up on phones. */}
        <aside className={`hidden min-w-0 lg:block ${PANE}`}>{sheetsPanel}</aside>
        <div className={`min-w-0 space-y-2 ${PANE}`}>
          <SheetPreview item={item} second={second} sheet={shown} editing={editing} api={sheetApi} />
          {!editing && (shown.lyrics.length > 0 || shown.chords.length > 0) && (
            <p className="text-xs text-muted">
              {unpublished
                ? `Publish it and the band sees it in place of the song's songsheet${second ? "s" : ""} for this session${live ? " (until then, the version published before)" : ""}.`
                : `The band sees this in place of the song's songsheet${second ? "s" : ""} for this session.`}
            </p>
          )}
        </div>
      </div>

      <div className="lg:hidden">
        {sheetsOpen ? (
          <BottomSheet label="Songsheets" height={pullHeight} onHeight={setPullHeight} collapsed={pullCollapsed} onCollapsed={setPullCollapsed}>
            <div className="flex h-full flex-col">
            <div className="flex shrink-0 items-center justify-between px-4 pb-2">
              <h2 className="text-sm font-semibold">Songsheets</h2>
              <button
                type="button"
                onClick={() => setSheetsOpen(false)}
                aria-label="Close songsheets"
                title="Close"
                className="rounded-full p-1.5 text-muted hover:bg-background hover:text-foreground"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden>
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
            {/* The songsheets edge to edge, as wide as the screen. */}
            <div className="min-h-0 flex-1 overflow-y-auto pb-4 [&_canvas]:rounded-none">{sheetsPanel}</div>
            </div>
          </BottomSheet>
        ) : (
          <button
            type="button"
            onClick={() => {
              setSheetsOpen(true);
              setPullCollapsed(false);
            }}
            className="fixed bottom-[calc(1rem+var(--bottom-nav))] right-4 z-30 rounded-full bg-ink px-4 py-3 text-sm font-medium text-ink-foreground shadow-lg"
          >
            Songsheets
          </button>
        )}
      </div>

      {leaving?.href && (
        <LeavePrompt
          busy={busy}
          dirty={dirty}
          personal={personal}
          onSave={async () => {
            const href = leaving.href!;
            if (dirty) {
              if (await saveAndStop()) router.push(href);
            } else {
              await discardAndStop();
              router.push(href);
            }
          }}
          onLeaveAnyway={async () => {
            const href = leaving.href!;
            await discardAndStop();
            router.push(href);
          }}
          onKeep={() => setLeaving(null)}
        />
      )}
      {editing && chordMenu && menuPart && (
        <ChordMenu
          at={chordMenu.at}
          current={majorKey(menuPart.key ?? null) ?? keyOf(menuPart.from)}
          onTranspose={(k) => {
            transpose(menuPart.id, k);
            setChordMenu(null);
          }}
          onClose={() => setChordMenu(null)}
        />
      )}
      {leaving && !leaving.href && (
        <SavePrompt busy={busy} onSave={() => void saveAndStop()} onDiscard={() => void discardAndStop()} onKeep={() => setLeaving(null)} />
      )}
    </div>
  );
}

/**
 * Add lyrics / Add chords: the sections scanned from the songsheets, under each song's name when
 * there's a secondary song, then "Add own lyrics" / "Add own chords" (a blank section to type in).
 * Stays open: each click adds that section (lyrics after the selected lyric section, if one is
 * selected; chords at the end). A section can go in more than once.
 */
function AddMenu({
  kind,
  open,
  onOpen,
  item,
  second,
  sections,
  error,
  onAdd,
  onAddOwn,
}: {
  kind: Kind;
  open: boolean;
  onOpen: (open: boolean) => void;
  item: PlanItem;
  second: PlanItem | null;
  sections: { song: SongSections; second: SongSections | null } | null;
  error: string | null;
  onAdd: (kind: Kind, from: SheetPart["from"], s: { label: string; lines: string[] }) => void;
  onAddOwn: (kind: Kind) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onOpen]);

  const label = kind === "lyrics" ? "Add lyrics" : "Add chords";
  const groups: { from: SheetPart["from"]; title: string; data: SongSections | null }[] = [
    { from: "song", title: item.title || "Song", data: sections?.song ?? null },
    ...(second ? [{ from: "secondary" as const, title: second.title || "Secondary song", data: sections?.second ?? null }] : []),
  ];

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => onOpen(!open)}
        aria-expanded={open}
        aria-haspopup="true"
        className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-medium ${
          open ? "border-accent bg-accent/5 text-foreground" : "border-border bg-surface text-muted hover:border-accent/50 hover:text-foreground"
        }`}
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          {kind === "lyrics" ? (
            // Lines of text with a plus
            <>
              <path d="M4 6h12M4 12h9M4 18h7" />
              <path d="M18 14v6M15 17h6" />
            </>
          ) : (
            // A music note
            <>
              <path d="M9 18V5l12-2v13" />
              <circle cx="6" cy="18" r="3" />
              <circle cx="18" cy="16" r="3" />
            </>
          )}
        </svg>
        <span className="max-lg:sr-only">{label}</span>
      </button>
      {open && (
        <div
          role="menu"
          aria-label={label}
          className="absolute left-0 top-full z-40 mt-1 max-h-[min(70vh,28rem)] w-72 overflow-y-auto rounded-xl border border-border bg-surface p-1.5 shadow-xl max-lg:fixed max-lg:inset-x-4 max-lg:top-auto max-lg:w-auto"
        >
          {!sections && !error && <p className="px-2.5 py-2 text-sm text-muted">Reading the songsheets…</p>}
          {error && <p className="px-2.5 py-2 text-sm text-danger">{error}</p>}
          {sections &&
            groups.map((g) => {
              const list = g.data ? (kind === "lyrics" ? g.data.lyrics : g.data.chords) : [];
              return (
                <div key={g.from} className="py-0.5">
                  {second && <p className="px-2.5 pb-1 pt-1.5 text-xs font-semibold uppercase tracking-wide text-muted">{g.title}</p>}
                  {list.length === 0 ? (
                    <p className="px-2.5 py-1.5 text-sm text-muted">
                      {g.data?.note ?? (kind === "lyrics" ? "No lyrics found on its songsheet." : "No chord box found on its songsheet.")}
                    </p>
                  ) : (
                    list.map((s, i) => (
                      <button
                        key={i}
                        type="button"
                        role="menuitem"
                        onClick={() => onAdd(kind, g.from, s)}
                        className="block w-full rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-background"
                      >
                        <span className="block font-medium">{s.label || (kind === "lyrics" ? "Lyrics" : "Chords")}</span>
                        {s.lines[0] && <span className="block truncate text-xs text-muted">{s.lines[0]}</span>}
                      </button>
                    ))
                  )}
                </div>
              );
            })}
          <div className="mt-0.5 border-t border-border pt-1">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onAddOwn(kind);
                onOpen(false);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm font-medium hover:bg-background"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0 text-muted">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
              {kind === "lyrics" ? "Add own lyrics" : "Add own chords"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

type SheetApi = {
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** Put a section at this place in its list (dragging). */
  onPlace: (kind: Kind, id: string, index: number) => void;
  onRemove: (kind: Kind, id: string) => void;
  onUpdate: (kind: Kind, id: string, patch: Partial<SheetPart>) => void;
  /** Right-click on a chord section: its Transpose menu, where the pointer was. */
  onChordMenu: (id: string, at: { x: number; y: number }) => void;
};

/**
 * Dragging a section up or down its list: with a mouse from anywhere on it, by touch from its grip
 * (so a finger elsewhere still scrolls the page). A press that doesn't move selects it instead.
 */
function useSectionDrag(kind: Kind, list: SheetPart[], api: SheetApi) {
  const box = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const latest = useRef({ list, api });
  useEffect(() => {
    latest.current = { list, api };
  });
  const onPointerDown = (id: string, e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest("input, textarea, button")) return;
    const grip = Boolean(target.closest("[data-grip]"));
    const startY = e.clientY;
    let moved = false;
    const move = (ev: PointerEvent) => {
      if (!moved) {
        if (Math.abs(ev.clientY - startY) < 5) return;
        // Touch scrolls the page unless it started on the grip.
        if (e.pointerType !== "mouse" && !grip) return cleanup();
        moved = true;
        setDragging(id);
      }
      ev.preventDefault();
      const els = [...(box.current?.querySelectorAll<HTMLElement>(":scope > [data-part]") ?? [])];
      const others = els.filter((el) => el.dataset.part !== id);
      let index = others.findIndex((el) => {
        const r = el.getBoundingClientRect();
        return ev.clientY < r.top + r.height / 2;
      });
      if (index < 0) index = others.length;
      const { list: now, api: a } = latest.current;
      if (now.findIndex((p) => p.id === id) !== index) a.onPlace(kind, id, index);
    };
    const up = () => {
      if (!moved) latest.current.api.onSelect(id);
      cleanup();
    };
    const cleanup = () => {
      setDragging(null);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cleanup);
    };
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cleanup);
  };
  return { box, dragging, onPointerDown };
}

/**
 * The new songsheet as the band will get it, roughly: the title, the lyric sections down the left
 * and the chord box at the top right (the PDF itself is laid out by the worker, in the songsheet
 * format's fonts; this preview keeps the app's font, see FONTS.md). Editing, each section has a
 * dashed border (orange while selected), drags up and down its list, and has an × to remove it.
 */
function SheetPreview({ item, second, sheet, editing, api }: { item: PlanItem; second: PlanItem | null; sheet: CustomSheet; editing: boolean; api: SheetApi }) {
  const mainKey = majorKey(item.key);
  const keyLines = chordKeyLines(item, second, sheet.chords);
  const { box: lyricsBox, dragging: lyricsDragging, onPointerDown: lyricsDown } = useSectionDrag("lyrics", sheet.lyrics, api);
  const { box: chordsBox, dragging: chordsDragging, onPointerDown: chordsDown } = useSectionDrag("chords", sheet.chords, api);
  return (
    <article
      aria-label="Customised songsheet"
      onPointerDown={(e) => {
        // A press on the page itself (not a section) clears the selection.
        if (editing && !(e.target as HTMLElement).closest("[data-part]")) api.onSelect(null);
      }}
      // Phones and tablets (below 1024px): edge to edge, out through the page's 16px / 24px gutter, square, lines above and below only.
      className="min-h-[24rem] rounded-lg border border-border bg-white p-5 text-black shadow-sm max-lg:-mx-4 max-lg:rounded-none max-lg:border-x-0 max-lg:shadow-none sm:max-lg:-mx-6 lg:min-h-[36rem] lg:p-8 [overflow-wrap:anywhere]"
    >
      <h2 className="text-base font-bold sm:text-lg">{customSheetTitle(item, second)}</h2>
      <div className="mt-3 flex gap-4 max-lg:flex-col-reverse">
        <div ref={lyricsBox} className="min-w-0 flex-1 space-y-3 text-[13px] leading-snug sm:text-sm">
          {sheet.lyrics.map((p) => (
            <Part key={p.id} kind="lyrics" part={p} heading={partHeading(p, second)} editing={editing} api={api} dragging={lyricsDragging === p.id} onPointerDown={lyricsDown} />
          ))}
          {editing && !sheet.lyrics.length && <p className="text-sm text-neutral-500">Add lyrics from the toolbar.</p>}
        </div>
        {(sheet.chords.length > 0 || editing) && (
          <div className="w-full shrink-0 self-start border border-black p-2 text-[11px] font-bold leading-snug lg:w-[38%]">
            {item.bpm && <p>Tempo: {item.bpm} bpm</p>}
            {mainKey && <p className="underline">{mainKey} Major</p>}
            <div ref={chordsBox}>
              {sheet.chords.map((p, i) => {
                const songKey = majorKey((p.from === "secondary" ? second : item)?.key ?? null);
                return (
                  <div key={p.id} data-part={p.id} className="mt-[1.4em]">
                    {keyLines[i] && <p className="mb-[1.4em] underline">{keyLines[i]}</p>}
                    <Part kind="chords" part={p} heading={partHeading(p, second)} editing={editing} api={api} dragging={chordsDragging === p.id} onPointerDown={chordsDown} bare />
                    {editing && !p.transposed && p.key && songKey && p.key !== songKey && (
                      <p className="mt-0.5 font-normal text-amber-700">Written in {p.key}: the song is in {songKey} now. Right-click to transpose it.</p>
                    )}
                  </div>
                );
              })}
            </div>
            {editing && !sheet.chords.length && <p className="mt-[1.4em] font-normal text-neutral-500">Add chords from the toolbar.</p>}
          </div>
        )}
      </div>
    </article>
  );
}

/** One section on the sheet. A typed-in one ("Add own …") is a heading box and a text box while editing. */
function Part({
  kind,
  part,
  heading,
  editing,
  api,
  dragging,
  onPointerDown,
  bare = false,
}: {
  kind: Kind;
  part: SheetPart;
  heading: string;
  editing: boolean;
  api: SheetApi;
  dragging: boolean;
  onPointerDown: (id: string, e: React.PointerEvent) => void;
  /** Already in a wrapper carrying data-part (chord sections, with their key line). */
  bare?: boolean;
}) {
  const selected = editing && api.selected === part.id;
  const area = useRef<HTMLTextAreaElement>(null);
  // A new own section: straight into its heading.
  const label = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (selected && part.own && !part.label && !part.lines.length) label.current?.focus();
  }, [selected, part.own, part.label, part.lines.length]);
  const own = editing && part.own;
  // A section from a songsheet becomes editable once it's selected: its heading and lines open as a
  // heading box and a text box. A tap or click on the heading or one of the lines selects it and puts
  // the cursor at the end of what was tapped.
  const editLines = own || selected;
  // What was pressed and when: a press that turned into a drag doesn't count later on.
  const tapped = useRef<{ on: "heading" | number; at: number } | null>(null);
  useEffect(() => {
    const tap = tapped.current;
    tapped.current = null;
    // Only right after a tap: adding or reselecting a section doesn't open the phone's keyboard.
    if (!selected || part.own || !tap || Date.now() - tap.at > 1500) return;
    const box = tap.on === "heading" ? label.current : area.current;
    if (!box) return;
    const at = tap.on === "heading" ? part.label.length : part.lines.slice(0, tap.on + 1).join("\n").length;
    box.focus();
    box.setSelectionRange(at, at);
    // Runs when the section becomes selected; its text changing while typing doesn't move the cursor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);
  const field = "w-full rounded border border-neutral-300 bg-white px-1.5 py-0.5 text-black outline-none placeholder:font-normal placeholder:text-neutral-400 focus:border-accent";
  return (
    <section
      {...(bare ? {} : { "data-part": part.id })}
      onPointerDown={editing ? (e) => onPointerDown(part.id, e) : undefined}
      onContextMenu={
        editing && kind === "chords"
          ? (e) => {
              e.preventDefault();
              api.onSelect(part.id);
              api.onChordMenu(part.id, { x: e.clientX, y: e.clientY });
            }
          : undefined
      }
      data-selected={selected || undefined}
      className={
        editing
          ? `-mx-1 cursor-grab select-none rounded px-1 py-0.5 outline-dashed -outline-offset-1 ${selected ? "outline-2 outline-accent" : "outline-1 outline-neutral-300"} ${dragging ? "cursor-grabbing bg-neutral-50 opacity-70 shadow" : ""}`
          : undefined
      }
    >
      <div className="flex items-start gap-1">
        {editing && (
          <span data-grip aria-hidden className="mt-0.5 shrink-0 cursor-grab touch-none text-neutral-400" title="Drag to move">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
              <circle cx="9" cy="6" r="1.8" />
              <circle cx="15" cy="6" r="1.8" />
              <circle cx="9" cy="12" r="1.8" />
              <circle cx="15" cy="12" r="1.8" />
              <circle cx="9" cy="18" r="1.8" />
              <circle cx="15" cy="18" r="1.8" />
            </svg>
          </span>
        )}
        {editLines ? (
          <>
            <input
              ref={label}
              value={part.label}
              onChange={(e) => api.onUpdate(kind, part.id, { label: e.target.value.slice(0, 80) })}
              onFocus={() => api.onSelect(part.id)}
              onKeyDown={(e) => {
                // Enter: on to the lines under it. Esc: done with this section.
                if (e.key === "Enter") {
                  e.preventDefault();
                  area.current?.focus();
                } else if (e.key === "Escape") {
                  e.currentTarget.blur();
                  api.onSelect(null);
                }
              }}
              placeholder="Heading, e.g. Tag"
              aria-label="Section heading"
              className={`${field} min-w-0 flex-1 select-text font-bold`}
            />
            {/* A secondary song's section keeps its song's name after the heading: "Chorus (Agnus Dei)". */}
            {part.from === "secondary" && part.label && (
              <span className="mt-0.5 shrink-0 font-normal text-neutral-500">{heading.slice(part.label.length).trim()}</span>
            )}
          </>
        ) : heading ? (
          <p className="min-w-0 flex-1 font-bold" onPointerDown={editing ? () => (tapped.current = { on: "heading", at: Date.now() }) : undefined}>
            {heading}:
          </p>
        ) : (
          <span className="flex-1" />
        )}
        {editing && (
          <button
            type="button"
            onClick={() => api.onRemove(kind, part.id)}
            aria-label={`Remove ${heading || "section"}`}
            title="Remove"
            className="shrink-0 rounded p-0.5 font-normal text-neutral-500 hover:bg-neutral-100 hover:text-black"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden>
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        )}
      </div>
      {editLines ? (
        <textarea
          ref={area}
          value={part.lines.join("\n")}
          onChange={(e) => api.onUpdate(kind, part.id, { lines: e.target.value.split("\n").slice(0, 80).map((l) => l.slice(0, 300)) })}
          onFocus={() => api.onSelect(part.id)}
          onKeyDown={(e) => {
            // Esc: done with this section.
            if (e.key === "Escape") {
              e.currentTarget.blur();
              api.onSelect(null);
            }
          }}
          rows={own ? Math.max(2, part.lines.length + 1) : Math.max(1, part.lines.length)}
          placeholder={kind === "lyrics" ? "Lyrics, one line each" : "Chords, e.g. | E | A | B |"}
          aria-label={`${kind === "lyrics" ? "Lyrics" : "Chords"}${heading ? ` for ${heading}` : ""}`}
          // Chords keep their spacing on one line each (so they line up); lyrics wrap. The box grows
          // with its text where the browser can ([field-sizing:content]); rows is the fallback.
          className={`${field} mt-1 resize-none select-text [field-sizing:content] ${kind === "chords" ? "whitespace-pre font-bold" : "whitespace-pre-wrap"}`}
        />
      ) : (
        part.lines.map((l, i) => (
          <p key={i} className="whitespace-pre-wrap" onPointerDown={editing ? () => (tapped.current = { on: i, at: Date.now() }) : undefined}>
            {l}
          </p>
        ))
      )}
    </section>
  );
}

/** Right-click on a chord section: "Transpose", which opens the 12 keys; picking one rewrites that section's chords in it. */
function ChordMenu({ at, current, onTranspose, onClose }: { at: { x: number; y: number }; current: string | null; onTranspose: (key: string) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [keys, setKeys] = useState(false);
  useEffect(() => {
    const close = (e: PointerEvent) => ref.current && !ref.current.contains(e.target as Node) && onClose();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    window.addEventListener("scroll", onClose, true);
    ref.current?.querySelector("button")?.focus();
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", esc);
      window.removeEventListener("scroll", onClose, true);
    };
  }, [onClose]);
  const width = 208;
  const left = Math.max(8, Math.min(at.x, window.innerWidth - width - 8));
  const top = Math.max(8, Math.min(at.y, window.innerHeight - (keys ? 220 : 60)));
  return (
    <div ref={ref} role="menu" style={{ left, top, width }} className="fixed z-50 overflow-hidden rounded-xl border border-border bg-surface py-1 shadow-lg">
      <button
        type="button"
        role="menuitem"
        aria-expanded={keys}
        onClick={() => setKeys((v) => !v)}
        className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-background"
      >
        {/* Two arrows, up and down */}
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
          <path d="M7 20V4M3 8l4-4 4 4M17 4v16M13 16l4 4 4-4" />
        </svg>
        <span className="flex-1">Transpose</span>
        <span aria-hidden className="text-muted">{keys ? "▾" : "▸"}</span>
      </button>
      {keys && (
        <div className="grid grid-cols-4 gap-1 px-3 pb-2 pt-1">
          {MAJOR_KEYS.map((k) => (
            <button
              key={k}
              type="button"
              role="menuitemradio"
              aria-checked={k === current}
              onClick={() => onTranspose(k)}
              className={`h-8 rounded-md text-sm font-medium ${k === current ? "bg-ink text-ink-foreground" : "border border-border hover:border-accent/50"}`}
            >
              {k}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
