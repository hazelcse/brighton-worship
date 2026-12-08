"use client";

import { NotesText } from "@/components/sessions/notes-text";
import { NotesBox } from "@/components/sessions/notes-box";
import { useCallback, useEffect, useRef, useState } from "react";
import type { BankSongDetail } from "@/app/(app)/sessions/actions";
import { SequenceView } from "@/components/sessions/sequence-builder";
import { SequenceText } from "@/components/sessions/sequence-text";
import { SheetUploadDialog } from "@/components/sessions/sheet-upload-dialog";
import { PdfViewerDialog } from "@/components/songs/pdf-viewer-dialog";
import { MAJOR_KEYS, SONG_TYPE_LABEL, customSheetVersion, isSecondary, keyLabel, publishedSheet, leadKey, leadOf, majorKey, ownSheetKeys, ownSheetShownKey, sheetKeyMismatch, stepsFrom, type PlanItem, type PlanLink, type PlanSection, type SongType } from "@/lib/session-plan";
import { shapeKey } from "@/lib/capo";

const input =
  "h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/20";
const label = "mb-1 block text-xs font-medium text-muted";
const smallBtn = "rounded-md px-2 py-1 text-xs font-medium text-muted hover:bg-background hover:text-foreground disabled:opacity-30";

/** A song number: no circle, the number itself coloured by praise / worship (the type badges' colours). */
const NUMBER_TYPE_TEXT: Record<SongType, string> = {
  praise: "text-orange-600",
  worship: "text-sky-600",
  praise_worship: "text-violet-600",
};

/** The dustbin in the section and song menus. */
const TRASH = <path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6" />;

/** "Add secondary song": a song with a second one joined under it. */
const ADD_SECONDARY = <path d="M5 4v8a3 3 0 0 0 3 3h11M15 11l4 4-4 4" />;
/** "Remove secondary song": the joining arrow, struck through. */
const SEPARATE = <path d="M5 4v8a3 3 0 0 0 3 3h3M15 15h4M17 13l2 2-2 2M3 3l18 18" />;

/** "Customise songsheet": a page with a pencil. */
const CUSTOMISE = (
  <>
    <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5M14 3l5 5h-5V3Z" />
    <path d="M19.5 12.5a1.5 1.5 0 0 1 2 2L16 20l-3 1 1-3Z" />
  </>
);

/** A row of a song or transition menu: icon, then its name. */
function MenuItem({ icon, text, onClick, danger = false }: { icon: React.ReactNode; text: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={`flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-background ${danger ? "text-danger" : ""}`}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
        {icon}
      </svg>
      {text}
    </button>
  );
}

/**
 * From 640px, editing: a song's ⋮ at the right of its row (where the × was). "Add secondary song" (or
 * "Remove secondary song" once it has one), "Customise songsheet", then "Delete song". On phones the
 * same choices are in the long-press menu (ItemMenu).
 */
function SongRowMenu({
  title,
  onSecondary,
  onSeparate,
  onCustomise,
  onDelete,
}: {
  title: string;
  onSecondary?: () => void;
  onSeparate?: () => void;
  onCustomise: () => void;
  onDelete: () => void;
}) {
  // Fixed to the window under the button (right edges lined up), so the song's card can't clip it.
  const [at, setAt] = useState<{ top: number; right: number } | null>(null);
  const open = at !== null;
  const ref = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const place = useCallback(() => {
    const r = button.current?.getBoundingClientRect();
    if (r) setAt({ top: r.bottom + 4, right: Math.max(8, document.documentElement.clientWidth - r.right) });
  }, []);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => ref.current && !ref.current.contains(e.target as Node) && setAt(null);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAt(null);
    const shut = () => setAt(null);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    window.addEventListener("scroll", shut, true);
    window.addEventListener("resize", shut);
    ref.current?.querySelector<HTMLButtonElement>("[role=menuitem]")?.focus();
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", esc);
      window.removeEventListener("scroll", shut, true);
      window.removeEventListener("resize", shut);
    };
  }, [open]);
  const pick = (fn: () => void) => () => {
    setAt(null);
    fn();
  };
  return (
    <div ref={ref} className="max-sm:hidden">
      <button
        type="button"
        aria-label={`${title || "Song"}: more`}
        title="More"
        aria-haspopup="menu"
        aria-expanded={open}
        ref={button}
        onClick={() => (open ? setAt(null) : place())}
        className={`flex size-7 items-center justify-center rounded-md text-muted hover:bg-background hover:text-foreground ${open ? "bg-background text-foreground" : ""}`}
      >
        {/* Vertical three dots */}
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <circle cx="12" cy="5" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="12" cy="19" r="1.8" />
        </svg>
      </button>
      {at && (
        <div role="menu" style={{ top: at.top, right: at.right }} className="fixed z-50 w-52 overflow-hidden rounded-xl border border-border bg-surface py-1 shadow-lg">
          {onSecondary && <MenuItem icon={ADD_SECONDARY} text="Add secondary song" onClick={pick(onSecondary)} />}
          {onSeparate && <MenuItem icon={SEPARATE} text="Remove secondary song" onClick={pick(onSeparate)} />}
          <MenuItem icon={CUSTOMISE} text="Customise songsheet" onClick={pick(onCustomise)} />
          <div className="border-t border-border" />
          <MenuItem icon={TRASH} text="Delete song" onClick={pick(onDelete)} danger />
        </div>
      )}
    </div>
  );
}

/** How long a finger has to rest on a song or transition (editing) to open its menu. */
const LONG_PRESS_MS = 500;

/**
 * Touch, editing: the menu a long press on a song or transition opens, where the finger was (kept
 * on screen). A song's: "Change song" (opens the song bank), "Unlink from song bank" (a bank song
 * only), "Add secondary song" (or "Remove secondary song"), "Customise songsheet", then "Delete song";
 * a transition's just
 * "Delete transition". On phones the delete replaces the row's ×, and a hold on
 * the title itself picks the row up (let go without moving, it opens this menu).
 */
function ItemMenu({
  at,
  label,
  onDelete,
  onClose,
  onChange,
  onUnlink,
  onSecondary,
  onSeparate,
  onCustomise,
}: {
  at: { x: number; y: number };
  label: string;
  onDelete: () => void;
  onClose: () => void;
  /** Songs: "Change song" at the top. */
  onChange?: () => void;
  /** A song from the song bank: "Unlink from song bank" under it (keeps its details, drops the link). */
  onUnlink?: () => void;
  /** A song with no secondary song yet: "Add secondary song". */
  onSecondary?: () => void;
  /** A song with a secondary song: "Remove secondary song". */
  onSeparate?: () => void;
  /** Songs: "Customise songsheet". */
  onCustomise?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: Event) => ref.current && !ref.current.contains(e.target as Node) && onClose();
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
  const width = 192;
  const left = Math.max(8, Math.min(at.x - width / 2, window.innerWidth - width - 8));
  const rows = 1 + [onChange, onUnlink, onSecondary, onSeparate, onCustomise].filter(Boolean).length;
  const top = Math.min(at.y + 12, window.innerHeight - 20 - 44 * rows);
  return (
    <div ref={ref} role="menu" style={{ left, top, width }} className="fixed z-50 overflow-hidden rounded-xl border border-border bg-surface py-1 shadow-lg">
      {onChange && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            onChange();
          }}
          className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-background"
        >
          {/* Two arrows swapping */}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
            <path d="M4 8h14l-3-3M20 16H6l3 3" />
          </svg>
          Change song
        </button>
      )}
      {onUnlink && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            onUnlink();
          }}
          className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-background"
        >
          {/* A chain link, broken */}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
            <path d="M9 17H7a5 5 0 0 1 0-10h2M15 7h2a5 5 0 0 1 4 8M8 12h3M3 3l18 18" />
          </svg>
          Unlink from song bank
        </button>
      )}
      {onSecondary && (
        <MenuItem
          icon={ADD_SECONDARY}
          text="Add secondary song"
          onClick={() => {
            onClose();
            onSecondary();
          }}
        />
      )}
      {onSeparate && (
        <MenuItem
          icon={SEPARATE}
          text="Remove secondary song"
          onClick={() => {
            onClose();
            onSeparate();
          }}
        />
      )}
      {onCustomise && (
        <MenuItem
          icon={CUSTOMISE}
          text="Customise songsheet"
          onClick={() => {
            onClose();
            onCustomise();
          }}
        />
      )}
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onClose();
          onDelete();
        }}
        className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm text-danger hover:bg-background"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
          {TRASH}
        </svg>
        {label}
      </button>
    </div>
  );
}

/**
 * Phones, editing: a section's move up / move down / delete in a ⋮ menu at the right of its name
 * (from 640px they're buttons in the row). A move that can't happen is greyed out.
 */
function SectionMenu({ name, first, last, onMove, onDelete }: { name: string; first: boolean; last: boolean; onMove: (dir: -1 | 1) => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  const item = (text: string, icon: React.ReactNode, onClick: () => void, disabled = false, danger = false) => (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={() => {
        setOpen(false);
        onClick();
      }}
      className={`flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm enabled:hover:bg-background disabled:opacity-35 ${danger ? "text-danger" : ""}`}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
        {icon}
      </svg>
      {text}
    </button>
  );
  return (
    <div ref={ref} className="relative sm:hidden">
      <button
        type="button"
        aria-label={`${name}: move or delete`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="-mr-1 flex size-8 items-center justify-center rounded-md text-muted hover:text-foreground"
      >
        {/* Vertical three dots */}
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <circle cx="12" cy="5" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="12" cy="19" r="1.8" />
        </svg>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-30 mt-1 w-48 overflow-hidden rounded-xl border border-border bg-surface py-1 shadow-lg">
          {item("Move up", <path d="M12 19V5M5 12l7-7 7 7" />, () => onMove(-1), first)}
          {item("Move down", <path d="M12 5v14M19 12l-7 7-7-7" />, () => onMove(1), last)}
          <div className="border-t border-border" />
          {item(
            "Delete section",
            TRASH,
            onDelete,
            false,
            true,
          )}
        </div>
      )}
    </div>
  );
}

/** How long a dragged song has to wait over another section before it moves there. */
const HOLD_MS = 700;
/** Phones: how long a finger rests on a title before it picks the song or transition up. */
const PICK_UP_MS = 350;
/** Phones: dragging this close to the top or bottom of the screen scrolls the page. */
const SCROLL_EDGE = 110;

export type Singer = { id: string; name: string; role: string };

export type EditorApi = {
  /** The session's id (for attaching and opening the worship leader's own songsheets). */
  sessionId: string;
  editing: boolean;
  selectedId: string | null;
  onSelect: (item: PlanItem | null) => void;
  isOpen: (id: string) => boolean;
  toggleOpen: (item: PlanItem) => void;
  updateItem: (id: string, patch: Partial<PlanItem>) => void;
  removeItem: (id: string) => void;
  /** Join a new blank secondary song to this song, straight after it. */
  addSecondary: (id: string) => void;
  /** Go to the song's Customise songsheet page (saving or leaving the edits first). */
  customiseSheet: (id: string) => void;
  /** One place up/down (keyboard on the drag handle). */
  moveItem: (id: string, dir: -1 | 1) => void;
  /** Put an item at this position in this section. */
  moveTo: (id: string, sectionId: string, index: number) => void;
  renameSection: (id: string, name: string) => void;
  removeSection: (id: string) => void;
  moveSection: (id: string, dir: -1 | 1) => void;
  addItem: (kind: PlanItem["kind"], sectionId: string) => void;
  /** Open the song bank to search for this slot. */
  pickFromBank: (item: PlanItem) => void;
  /** The song whose "Upload your own songsheet" dialog is open (picked from the song bank's top row). */
  uploadFor: string | null;
  setUploadFor: (id: string | null) => void;
  details: Record<string, BankSongDetail | null | undefined>;
  /** Number of each song across the whole session (transitions aren't numbered). */
  numbers: Record<string, number>;
  /** The session's worship leaders and vocalists, who can lead a song. */
  singers: Singer[];
  /** The viewer's part in the session, so their instrument stands out in sequences. */
  myRole: string | null;
  /** Once the plan's published: the session's id, for its songsheets (one button per song under each set). */
  sheetsFor: string | null;
  /** Songs that change key: item id -> the keys their songsheets come in (see Workbench.sheetKeys). */
  sheetKeys: Record<string, string[]>;
  /** Open a songsheet button's sheet in the right-hand panel (unset on Projection: a popup instead). */
  openSheet?: (sheet: SessionSheet) => void;
};

function GripIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden>
      <circle cx="4" cy="4" r="1.6" />
      <circle cx="10" cy="4" r="1.6" />
      <circle cx="4" cy="10" r="1.6" />
      <circle cx="10" cy="10" r="1.6" />
    </svg>
  );
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`transition ${open ? "rotate-180" : ""}`}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Dragging: reorder within a section; hold over another section to move into it
// ---------------------------------------------------------------------------

type DragState = { id: string; holdSection: string | null };

function useDrag(plan: PlanSection[], api: EditorApi) {
  const [drag, setDrag] = useState<DragState | null>(null);
  const items = useRef(new Map<string, HTMLElement>());
  const sections = useRef(new Map<string, HTMLElement>());
  const planRef = useRef(plan);
  const apiRef = useRef(api);
  useEffect(() => {
    planRef.current = plan;
    apiRef.current = api;
  });
  const hold = useRef<{ section: string; timer: ReturnType<typeof setTimeout> } | null>(null);
  const lastY = useRef(0);

  const clearHold = () => {
    if (hold.current) clearTimeout(hold.current.timer);
    hold.current = null;
  };

  /** Where the item would go in this section for the pointer at y (ignoring the item itself). */
  const indexAt = (sectionId: string, id: string, y: number) => {
    const sec = planRef.current.find((s) => s.id === sectionId);
    if (!sec) return 0;
    // A song's secondary song moves with it, so it isn't a place to drop it either.
    const moving = new Set([id]);
    for (const s of planRef.current) {
      const at = s.items.findIndex((i) => i.id === id);
      if (at >= 0 && isSecondary(s.items, at + 1)) moving.add(s.items[at + 1].id);
    }
    return sec.items.filter((i) => !moving.has(i.id)).filter((i) => {
      const r = items.current.get(i.id)?.getBoundingClientRect();
      return r ? r.top + r.height / 2 < y : false;
    }).length;
  };

  const sectionUnder = (x: number, y: number) => {
    for (const [id, el] of sections.current) {
      const r = el.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return id;
    }
    return null;
  };

  /** How this drag started (phones: from a held title), and whether it has gone anywhere yet. */
  const start = useRef<{ x: number; y: number; moved: boolean; onStill?: () => void } | null>(null);

  const onPointerDown = (e: React.PointerEvent, id: string) => {
    if (e.button !== 0) return;
    e.preventDefault();
    lastY.current = e.clientY;
    start.current = null;
    setDrag({ id, holdSection: null });
  };

  /** Pick an item up by its title. `onStill`: it was let go without being moved. */
  const pickUp = (id: string, x: number, y: number, onStill: () => void) => {
    lastY.current = y;
    start.current = { x, y, moved: false, onStill };
    setDrag({ id, holdSection: null });
  };

  // Follow the pointer on the window: the row moves in the page as it's reordered, which would
  // lose a pointer capture on the handle itself.
  const dragId = drag?.id ?? null;
  useEffect(() => {
    if (!dragId) return;
    const id = dragId;
    let holdShown: string | null = null;
    const showHold = (section: string | null) => {
      if (holdShown === section) return;
      holdShown = section;
      setDrag((d) => (d ? { ...d, holdSection: section } : d));
    };
    let at: { x: number; y: number } | null = null;
    const onMove = (e: PointerEvent) => {
      const st = start.current;
      if (st && !st.moved) {
        if (Math.hypot(e.clientX - st.x, e.clientY - st.y) < 8) return;
        st.moved = true;
      }
      at = { x: e.clientX, y: e.clientY };
      follow(e.clientX, e.clientY);
    };
    const follow = (x: number, y: number) => {
      lastY.current = y;
      const home = planRef.current.find((s) => s.items.some((i) => i.id === id));
      const over = sectionUnder(x, y);
      if (!home || !over) {
        clearHold();
        showHold(null);
        return;
      }
      if (over === home.id) {
        clearHold();
        showHold(null);
        const to = indexAt(home.id, id, y);
        if (to !== home.items.findIndex((i) => i.id === id)) apiRef.current.moveTo(id, home.id, to);
        return;
      }
      // Over another section: it only takes the song after a moment's hold.
      if (hold.current?.section === over) return;
      clearHold();
      hold.current = {
        section: over,
        timer: setTimeout(() => {
          hold.current = null;
          apiRef.current.moveTo(id, over, indexAt(over, id, lastY.current));
          showHold(null);
        }, HOLD_MS),
      };
      showHold(over);
    };
    const onUp = (e: PointerEvent) => {
      const st = start.current;
      start.current = null;
      clearHold();
      setDrag(null);
      if (st && !st.moved && e.type === "pointerup") st.onStill?.();
    };
    // Phones: the finger can't scroll while it's dragging, so the page scrolls at the screen's edges.
    let frame = 0;
    const scroll = () => {
      if (at && start.current?.moved && window.innerWidth < 640) {
        const up = SCROLL_EDGE - at.y;
        const down = at.y - (window.innerHeight - SCROLL_EDGE);
        const by = up > 0 ? -up : down > 0 ? down : 0;
        const before = window.scrollY;
        if (by) window.scrollBy(0, by / 8);
        if (window.scrollY !== before) follow(at.x, at.y);
      }
      frame = requestAnimationFrame(scroll);
    };
    frame = requestAnimationFrame(scroll);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      cancelAnimationFrame(frame);
      clearHold();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [dragId]);

  return { drag, items, sections, onPointerDown, pickUp };
}

type Drag = ReturnType<typeof useDrag>;

function Grip({ item, drag, api }: { item: PlanItem; drag: Drag; api: EditorApi }) {
  return (
    <button
      type="button"
      aria-label="Drag to move. Arrow keys move it up or down."
      title="Drag to move"
      onPointerDown={(e) => drag.onPointerDown(e, item.id)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          e.stopPropagation();
          api.moveItem(item.id, e.key === "ArrowUp" ? -1 : 1);
        }
      }}
      className={`flex h-8 w-6 shrink-0 max-sm:hidden touch-none items-center justify-center rounded text-muted hover:bg-background hover:text-foreground ${
        drag.drag?.id === item.id ? "cursor-grabbing" : "cursor-grab"
      }`}
    >
      <GripIcon />
    </button>
  );
}

// ---------------------------------------------------------------------------
// Song details
// ---------------------------------------------------------------------------

/** "Link 1: Live version", the name linking to the address; the address itself if it has no name. */
export function LinkList({ links, onEdit, onRemove }: { links: PlanLink[]; onEdit?: (i: number) => void; onRemove?: (i: number) => void }) {
  return (
    <ul className="space-y-1">
      {links.map((l, i) => (
        <li key={i} className="flex items-center gap-2 text-xs">
          <span className="shrink-0 text-muted">Link {i + 1}:</span>
          <a href={l.url} target="_blank" rel="noopener noreferrer" title={l.url} className="min-w-0 flex-1 truncate underline underline-offset-2 hover:text-accent">
            {l.label || l.url}
          </a>
          {onEdit && (
            <button type="button" onClick={() => onEdit(i)} aria-label={`Edit link ${i + 1}`} title="Edit" className="rounded p-1 text-muted hover:bg-background hover:text-foreground">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
            </button>
          )}
          {onRemove && (
            <button type="button" onClick={() => onRemove(i)} aria-label={`Delete link ${i + 1}`} title="Delete" className="rounded p-1 text-muted hover:bg-background hover:text-danger">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Add or edit one link in a popup: Cancel leaves things as they were, Save puts it in. */
export function LinkDialog({ initial, onSave, onClose }: { initial: PlanLink | null; onSave: (link: PlanLink) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(initial?.label ?? "");
  const [url, setUrl] = useState(initial?.url ?? "");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);

  function save() {
    let address = url.trim();
    if (!address) return setError("Enter the link's address.");
    if (!/^https?:\/\//i.test(address)) address = `https://${address}`;
    try {
      new URL(address);
    } catch {
      return setError("That doesn't look like a web address.");
    }
    onSave({ label: name.trim().slice(0, 120), url: address.slice(0, 500) });
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby="link-dialog-title"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-surface p-0 text-foreground shadow-2xl"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        className="space-y-4 p-5"
      >
        <h2 id="link-dialog-title" className="font-display text-xl font-semibold">
          {initial ? "Edit link" : "New link"}
        </h2>
        <div>
          <label className={label} htmlFor="link-name">
            Name
          </label>
          <input id="link-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Live version" className={input} />
        </div>
        <div>
          <label className={label} htmlFor="link-url">
            Link
          </label>
          <input
            id="link-url"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setError(null);
            }}
            placeholder="https://…"
            inputMode="url"
            autoFocus
            className={input}
          />
          {error && <p className="mt-1 text-xs text-danger">{error}</p>}
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => ref.current?.close()} className="h-9 rounded-lg border border-border px-4 text-sm font-medium hover:border-accent/50">
            Cancel
          </button>
          <button type="submit" disabled={!url.trim()} className="h-9 rounded-lg bg-ink px-4 text-sm font-medium text-ink-foreground hover:bg-ink/90 disabled:opacity-40">
            Save
          </button>
        </div>
      </form>
    </dialog>
  );
}

function LinksField({ item, detail, api }: { item: PlanItem; detail: BankSongDetail | null | undefined; api: EditorApi }) {
  /** The link being edited in the popup: its index, or "new". */
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const fromSheet = detail?.links ?? [];
  const links = item.links ?? [];
  // No links left goes back to "not set", so the song's own links can be used again.
  const set = (next: PlanLink[]) => api.updateItem(item.id, { links: next.length ? next : null });
  return (
    <div className="space-y-2">
      {links.length > 0 && (
        <LinkList links={links} onEdit={(i) => setEditing(i)} onRemove={(i) => set(links.filter((_, j) => j !== i))} />
      )}
      {/* One row of small pills, like the sequence's: "Use song's links" (amber, like an element),
          then a dashed "+" for a new link. */}
      <div className="flex flex-wrap items-center gap-1.5">
        {!links.length && (
          <button
            type="button"
            disabled={!fromSheet.length}
            title={fromSheet.length ? undefined : item.song_id ? "This song has no links" : "Pick a song from the song bank first"}
            onClick={() => set(fromSheet.map((l) => ({ ...l })))}
            className="rounded-full border border-orange-300/80 bg-amber-50 px-2.5 py-0.5 text-xs text-amber-900 enabled:hover:border-orange-400 enabled:hover:bg-amber-100 disabled:opacity-40"
          >
            Use song&apos;s links{fromSheet.length ? ` (${fromSheet.length})` : ""}
          </button>
        )}
        <button
          type="button"
          onClick={() => setEditing("new")}
          aria-label="New link"
          title="New link"
          className="rounded-full border border-dashed border-border px-2.5 py-0.5 text-xs font-medium text-muted hover:border-accent hover:text-accent"
        >
          +
        </button>
      </div>
      {editing !== null && (
        <LinkDialog
          initial={editing === "new" ? null : (links[editing] ?? null)}
          onClose={() => setEditing(null)}
          onSave={(link) => {
            set(editing === "new" ? [...links, link] : links.map((l, j) => (j === editing ? link : l)));
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function KeySelect({ id, value, onChange, className, label }: { id?: string; value: string | null; onChange: (key: string | null) => void; className: string; label?: string }) {
  const key = majorKey(value);
  return (
    <select id={id} aria-label={label} value={key ?? ""} onChange={(e) => onChange(e.target.value || null)} className={className}>
      <option value="">—</option>
      {MAJOR_KEYS.map((k) => (
        <option key={k} value={k}>
          {k}
        </option>
      ))}
    </select>
  );
}

/**
 * The song's key, and a Transpose button for a song that changes key partway (e.g. E -> G): it
 * adds a second key, and the song shows as "E→G" with songsheets in both keys.
 */
function KeyField({ item, api, className }: { item: PlanItem; api: EditorApi; className: string }) {
  // Open while choosing the second key, before one is picked.
  const [adding, setAdding] = useState(false);
  const transposing = adding || item.transpose_to !== null;
  // In the song details menu: the key box(es), then an orange + (no background) at the right edge that
  // adds the key change, or − to take it off. The boxes share the row with no gaps.
  return (
    <div className="flex h-full items-stretch">
      {transposing ? (
        <>
          <KeySelect
            id={`key-${item.id}`}
            label="From key"
            value={item.key}
            onChange={(key) => api.updateItem(item.id, { key, ...(key && majorKey(key) === majorKey(item.transpose_to) ? { transpose_to: null } : {}) })}
            className={`${className} flex-1 rounded-none`}
          />
          <span aria-hidden className="flex items-center border-l border-border px-1 text-muted">
            →
          </span>
          <KeySelect
            label="To key"
            value={item.transpose_to}
            onChange={(to) => api.updateItem(item.id, { transpose_to: to && majorKey(to) !== majorKey(item.key) ? to : null })}
            className={`${className} flex-1 rounded-none`}
          />
        </>
      ) : (
        <KeySelect id={`key-${item.id}`} value={item.key} onChange={(key) => api.updateItem(item.id, { key })} className={`${className} flex-1 rounded-none`} />
      )}
      <button
        type="button"
        disabled={!item.key && !transposing}
        aria-label={transposing ? "Remove the key change" : "Add a key change (transpose partway)"}
        title={transposing ? "Remove the key change" : item.key ? "Add a key change" : "Choose the key first"}
        onClick={() => {
          if (transposing) {
            setAdding(false);
            api.updateItem(item.id, { transpose_to: null });
          } else setAdding(true);
        }}
        className="flex w-10 shrink-0 items-center justify-center border-l border-border text-xl font-semibold leading-none text-accent hover:bg-accent/10 disabled:text-muted disabled:opacity-50"
      >
        {transposing ? "−" : "+"}
      </button>
    </div>
  );
}

function LeadSelect({ item, api, id, className = input }: { item: PlanItem; api: EditorApi; id: string; className?: string }) {
  const value = leadKey(item);
  const known = !value || api.singers.some((s) => s.id === value);
  return (
    <select
      id={id}
      value={value ?? ""}
      // A personal session's singers are names ("name:Anna"), a rostered one's team members.
      onChange={(e) => {
        const v = e.target.value;
        api.updateItem(item.id, v.startsWith("name:") ? { lead_id: null, lead_name: v.slice(5) } : { lead_id: v || null, lead_name: null });
      }}
      className={className}
    >
      <option value="">—</option>
      {api.singers.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
          {s.role === "vocalist" ? " (vocalist)" : ""}
        </option>
      ))}
      {!known && <option value={value!}>{item.lead_name ? `${item.lead_name} (not in the band any more)` : "Not on this session any more"}</option>}
    </select>
  );
}

/** Icons for the song details menu's rows (24 grid, stroked). */
const DETAIL_ICONS = {
  // Microphone
  lead: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </>
  ),
  // Raised hand (praise / worship)
  type: <path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12M11 11.5v-7a1.5 1.5 0 0 1 3 0V12M14 10.5a1.5 1.5 0 0 1 3 0V12M17 11.5a1.5 1.5 0 0 1 3 0V16a6 6 0 0 1-6 6h-2a6 6 0 0 1-5-2.7L4.3 15a1.6 1.6 0 0 1 2.6-1.9L8 14.5" />,
  // Music note
  key: (
    <>
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
    </>
  ),
  // Metronome
  bpm: <path d="M9 3h6l4 18H5L9 3ZM6.5 15h11M12 15l5-9" />,
  // Person
  artist: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </>
  ),
};

/**
 * Editing: a small ⋯ pill beside a song's title and key. It opens the song's lead, type, key and BPM,
 * one row each (icon and name left, its box right), filled in from the song bank or songsheet like
 * the rest of the song. Fixed to the window, so the song's card can't clip it.
 */
function SongDetailsMenu({ item, api, part = false }: { item: PlanItem; api: EditorApi; part?: boolean }) {
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const pill = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const width = 288;
  const place = useCallback(() => {
    const r = pill.current?.getBoundingClientRect();
    if (r) setAt({ top: r.bottom + 6, left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)) });
  }, []);
  const open = at !== null;
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menu.current?.contains(t) && !pill.current?.contains(t)) setAt(null);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAt(null);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    // Follows the pill as the page scrolls or the phone's keyboard opens.
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", esc);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open, place]);
  // Each box fills its row to the card's right edge, top to bottom: square on the left (a line between it and
  // the name), the card's own rounding at the outer right corners.
  const box = "h-11 w-full min-w-0 rounded-none border-0 border-l border-border bg-surface px-2 text-sm outline-none focus:bg-accent/5 focus:ring-2 focus:ring-inset focus:ring-accent/30";
  // Dropdowns: our own ▾ (globals.css .select-arrow), 12px in from the right, not the browser's at the edge.
  const pick = `${box} select-arrow`;
  const row = (icon: React.ReactNode, name: string, htmlFor: string, field: React.ReactNode) => (
    <div className="flex items-stretch gap-3 pl-3">
      <label htmlFor={htmlFor} className="flex w-20 shrink-0 items-center gap-2 text-sm text-muted">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
          {icon}
        </svg>
        {name}
      </label>
      <div className="min-w-0 flex-1">{field}</div>
    </div>
  );
  return (
    <>
      <button
        ref={pill}
        type="button"
        aria-label={part ? `${item.title || "Secondary song"}: key and artist` : `${item.title || "Song"}: lead, type, key, BPM and artist`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => (open ? setAt(null) : place())}
        className={`ml-1 inline-flex h-5 shrink-0 items-center rounded-full px-1.5 text-muted hover:text-foreground ${open ? "bg-foreground/15 text-foreground" : "bg-foreground/[0.07]"}`}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <circle cx="5" cy="12" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="19" cy="12" r="2" />
        </svg>
      </button>
      {at && (
        <div
          ref={menu}
          role="dialog"
          aria-label={`${item.title || "Song"} details`}
          style={{ top: at.top, left: at.left, width }}
          className="fixed z-50 divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface shadow-lg"
        >
          {/* A secondary song shares its song's lead, type and BPM: just its key and artist. */}
          {!part && row(DETAIL_ICONS.lead, "Lead", `lead-${item.id}`, <LeadSelect item={item} api={api} id={`lead-${item.id}`} className={pick} />)}
          {!part && row(
            DETAIL_ICONS.type,
            "Type",
            `type-${item.id}`,
            <select id={`type-${item.id}`} value={item.type ?? ""} onChange={(e) => api.updateItem(item.id, { type: (e.target.value || null) as SongType | null })} className={pick}>
              <option value="">—</option>
              {(Object.keys(SONG_TYPE_LABEL) as SongType[]).map((t) => (
                <option key={t} value={t}>
                  {SONG_TYPE_LABEL[t]}
                </option>
              ))}
            </select>,
          )}
          {row(DETAIL_ICONS.key, "Key", `key-${item.id}`, <KeyField item={item} api={api} className={pick} />)}
          {!part && row(
            DETAIL_ICONS.bpm,
            "BPM",
            `bpm-${item.id}`,
            <input
              id={`bpm-${item.id}`}
              type="number"
              inputMode="decimal"
              min={1}
              max={399}
              value={item.bpm ?? ""}
              onChange={(e) => api.updateItem(item.id, { bpm: e.target.value === "" ? null : Number(e.target.value) })}
              className={box}
            />,
          )}
          {row(
            DETAIL_ICONS.artist,
            "Artist",
            `artist-${item.id}`,
            <input id={`artist-${item.id}`} value={item.artist ?? ""} onChange={(e) => api.updateItem(item.id, { artist: e.target.value || null })} className={box} />,
          )}
        </div>
      )}
    </>
  );
}

/**
 * Where an attached songsheet opens. A Word sheet comes transposed to the song's key (or `key`, the
 * key a song that changes key goes to), so that key (as on the page, maybe not saved yet) and the key
 * it's written in go in the address.
 */
export function uploadSrc(sessionId: string, item: PlanItem, key: string | null = item.key): string {
  const sheet = item.sheet!;
  const base = `/api/sessions/${sessionId}/uploads/${sheet.id}`;
  if (!sheet.transposable || !sheet.key || !key) return base;
  return `${base}?key=${encodeURIComponent(key)}&from=${encodeURIComponent(sheet.key)}`;
}


/**
 * The key a worship leader's own songsheet shows as (a Word sheet: the song's key, as it's
 * transposed), or for a sheet uploaded before sheets had their own key, the song's key.
 */
export const ownSheetKey = (item: PlanItem) =>
  // A Word sheet covering the song's key change in one copy (written E→F#, sung F→G) shows as "F→G".
  ownSheetKeys(item).length === 1 ? keyLabel(item.key, item.transpose_to) : (ownSheetShownKey(item) ?? keyLabel(item.key, item.transpose_to));

/** A worship leader's own songsheet in another key than the song (e.g. a sheet in E, sung in F). */
function SheetKeyNote({ item }: { item: PlanItem }) {
  const sheetKey = sheetKeyMismatch(item);
  if (!sheetKey) return null;
  return (
    <p role="note" className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-1.5 text-xs text-amber-900">
      The songsheet is in {sheetKey}, but the song is in {keyLabel(item.key, item.transpose_to)}.
    </p>
  );
}

/** The worship leader's own songsheet on a song: its file and key, to open, replace or take off. */
function AttachedSheet({ item, api, onReplace }: { item: PlanItem; api: EditorApi; onReplace?: () => void }) {
  /** The key being viewed in ("" for the one key a PDF comes in), while the viewer's open. */
  const [viewing, setViewing] = useState<string | null>(null);
  if (!item.sheet) return null;
  const sheet = item.sheet;
  const shownKey = ownSheetKey(item);
  // A Word sheet for a song that changes key (C→E) comes in both keys.
  const keys = ownSheetKeys(item);
  const views = keys.length > 1 ? keys : [""];
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-surface px-3 py-2 text-sm">
      <span className="inline-flex min-w-0 flex-1 items-center gap-1.5">
        <SheetIcon />
        <span className="truncate" title={sheet.file_name}>
          {sheet.file_name}
        </span>
        {!onReplace && shownKey && keys.length < 2 && <span className="shrink-0 rounded bg-background px-1.5 text-xs font-medium">{shownKey}</span>}
      </span>
      {onReplace && (
        // The key the sheet is written in (a Word sheet is transposed from it to the song's key; a PDF
        // is shown in it). Changeable in case it was read or typed wrong.
        <label className="inline-flex items-center gap-1 text-xs text-muted">
          Written in
          <select
            aria-label="Key the songsheet is written in"
            value={sheet.key ?? ""}
            onChange={(e) => api.updateItem(item.id, { sheet: { ...sheet, key: e.target.value || null } })}
            className="h-7 rounded-md border border-border bg-surface px-1 text-xs text-foreground outline-none focus:border-accent"
          >
            <option value="">—</option>
            {MAJOR_KEYS.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </label>
      )}
      {views.map((k) => (
        <button key={k} type="button" onClick={() => setViewing(k)} className="text-xs font-medium text-accent hover:underline">
          {k ? `View in ${k}` : "View"}
        </button>
      ))}
      {onReplace && (
        <>
          <button type="button" onClick={onReplace} className="text-xs font-medium text-accent hover:underline">
            Replace
          </button>
          <button type="button" onClick={() => api.updateItem(item.id, { sheet: null })} className="text-xs font-medium text-muted hover:text-danger">
            Remove
          </button>
        </>
      )}
      {viewing !== null && (
        <PdfViewerDialog
          src={uploadSrc(api.sessionId, item, viewing || item.key)}
          title={`${item.title || "Songsheet"}${(viewing || shownKey) ? ` (${viewing || shownKey})` : ""}`}
          onClose={() => setViewing(null)}
        />
      )}
    </div>
  );
}

function SongEditor({ item, api, second = null }: { item: PlanItem; api: EditorApi; second?: PlanItem | null }) {
  const detail = item.song_id ? api.details[item.song_id] : null;
  const secondDetail = second?.song_id ? api.details[second.song_id] : null;
  // The sequence covers both songs: the secondary song's elements are offered too.
  const scanned = [...new Set([...(detail?.elements ?? item.sheet?.sections ?? []), ...(secondDetail?.elements ?? second?.sheet?.sections ?? [])])];
  const uploading = api.uploadFor === item.id;
  const setUploading = (on: boolean) => api.setUploadFor(on ? item.id : null);
  /** What the last .docx filled in, to say so under the song. */
  const [filled, setFilled] = useState<string[]>([]);
  const sheetSteps = item.sheet?.sequence?.length ? stepsFrom(item.sheet.sequence) : [];
  return (
    // The title is typed in the song's row, and "Change song" (hold the row) opens the song bank; lead,
    // type, key, BPM and artist are in the row's ⋯ menu (SongDetailsMenu). None of them are here.
    <div className="space-y-4 border-t border-border bg-background/60 p-4 max-sm:border-t-0 max-sm:bg-transparent max-sm:px-1.5 max-sm:pt-1">
      {uploading && (
        <SheetUploadDialog
          sessionId={api.sessionId}
          item={item}
          onClose={() => setUploading(false)}
          onAttached={(patch, names) => {
            api.updateItem(item.id, patch);
            setFilled(names);
          }}
        />
      )}
      {item.sheet && (
        <div className="space-y-1">
          <AttachedSheet item={item} api={api} onReplace={() => setUploading(true)} />
          <SheetKeyNote item={item} />
          {filled.length > 0 && <p className="text-xs text-muted">Filled in from the songsheet: {filled.join(", ")}. Check them in the song&apos;s ⋯ menu and below.</p>}
        </div>
      )}
      {/* The secondary song's own songsheet (its upload dialog opens from the song bank, as the song's). */}
      {second && api.uploadFor === second.id && (
        <SheetUploadDialog
          sessionId={api.sessionId}
          item={second}
          onClose={() => api.setUploadFor(null)}
          // Its sequence, links and notes are the song's: only its own details are filled in.
          onAttached={(patch) => api.updateItem(second.id, { ...patch, sequence: null, links: null, notes: "" })}
        />
      )}
      {second?.sheet && (
        <div className="space-y-1">
          <AttachedSheet item={second} api={api} onReplace={() => api.setUploadFor(second.id)} />
          <SheetKeyNote item={second} />
        </div>
      )}
      {/* Only your own songsheet gets a note here. */}
      {(item.sheet || second?.sheet) && <p className="-mt-2 text-xs text-muted">Your own songsheet: the band sees this file, as it is, once the session is published.</p>}
      <div>
        <span className={label}>Sequence</span>
        {/* Plain text for now; the step builder (instrument links, tags) is kept for later. */}
        <SequenceText
          key={item.id}
          steps={item.sequence ?? []}
          onChange={(sequence) => api.updateItem(item.id, { sequence })}
          scanned={scanned}
          presets={[{ label: item.sheet ? "Use songsheet's sequence" : "Use song's sequence", steps: detail?.steps ?? sheetSteps }]}
          custom={item.custom_elements}
          onCustom={(custom_elements) => api.updateItem(item.id, { custom_elements })}
        />
      </div>
      {/* More room above Links (24px): the sequence builder ends in its own row of buttons. */}
      <div className="pt-3">
        <span className={label}>Links</span>
        <LinksField item={item} detail={detail} api={api} />
      </div>
      <div>
        <label className={label} htmlFor={`notes-${item.id}`}>
          Notes
        </label>
        <NotesBox id={`notes-${item.id}`} value={item.notes} onChange={(notes) => api.updateItem(item.id, { notes })} />
      </div>
    </div>
  );
}

/** An open song in view mode: everything apart from what the closed row already shows. */
function SongDetails({ item, api }: { item: PlanItem; api: EditorApi }) {
  const myRole = api.myRole;
  const facts = [
    item.artist && ["Artist", item.artist],
    item.bpm && ["BPM", String(item.bpm)],
  ].filter(Boolean) as [string, string][];
  return (
    <div className="space-y-3 border-t border-border bg-background/60 px-4 py-3 text-sm">
      {facts.length > 0 && (
        <dl className="flex flex-wrap gap-x-5 gap-y-1">
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt className="inline text-muted">{k}: </dt>
              <dd className="inline font-medium">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      <div>
        <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">Sequence</p>
        <SequenceView steps={item.sequence ?? []} highlight={myRole} />
      </div>
      {item.links && item.links.length > 0 && <LinkList links={item.links} />}
      {item.notes.trim() && <NotesText notes={item.notes} />}
      {/* Once published it's with the set's songsheets; before then, the worship leaders can open it here. */}
      {item.sheet && !api.sheetsFor && <AttachedSheet item={item} api={api} />}
      <SheetKeyNote item={item} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

/**
 * An open song while editing. On phones it unfolds and folds away like a long sheet of paper
 * (globals.css .fold); wider, it just appears. It stays mounted until it has folded.
 */
function Fold({ open, children }: { open: boolean; children: React.ReactNode }) {
  const [gone, setGone] = useState(!open);
  if (open && gone) setGone(false);
  if (!open && gone) return null;
  return (
    <div
      inert={!open}
      className={`fold ${open ? "fold-open" : "fold-close"}`}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget && !open) setGone(true);
      }}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

/** Phones, editing: a row is a thin line across the page instead of a box. */
const PHONE_LINE = "max-sm:rounded-none max-sm:border-x-0 max-sm:border-t-0 max-sm:border-solid max-sm:border-border";

function ItemRow({
  item,
  api,
  drag,
  second = null,
}: {
  item: PlanItem;
  api: EditorApi;
  drag: Drag;
  /** Its secondary song, shown in this row after the title: "Hosanna (E) + Worthy of It All (G)". */
  second?: PlanItem | null;
}) {
  const open = api.isOpen(item.id);
  const dragging = drag.drag?.id === item.id;
  const ref = (el: HTMLLIElement | null) => {
    if (el) drag.items.current.set(item.id, el);
    else drag.items.current.delete(item.id);
  };
  const lift = dragging ? "relative z-10 shadow-lg ring-2 ring-accent/40" : "";

  // Touch, editing: holding a finger on a song opens its menu (Delete song) instead of opening the song.
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const press = useRef<{ timer: number; x: number; y: number } | null>(null);
  const pressed = useRef(false);
  /** Nothing in this song yet: no title, bank song or songsheet. */
  const isEmpty = item.kind === "song" && !item.title.trim() && !item.song_id && !item.sheet;
  /** The song bank has already been opened for this empty song from its title (once is enough). */
  const bankOffered = useRef(false);
  const endPress = () => {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
  };
  useEffect(() => endPress, []);
  const closeMenu = useCallback(() => setMenuAt(null), []);
  const holdProps = api.editing
    ? {
        onPointerDown: (e: React.PointerEvent) => {
          if (e.pointerType === "mouse") return;
          pressed.current = false;
          endPress();
          const { clientX: x, clientY: y } = e;
          press.current = {
            x,
            y,
            timer: window.setTimeout(() => {
              press.current = null;
              pressed.current = true;
              navigator.vibrate?.(10);
              setMenuAt({ x, y });
            }, LONG_PRESS_MS),
          };
        },
        onPointerMove: (e: React.PointerEvent) => {
          // A scroll or a slide isn't a hold.
          if (press.current && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 10) endPress();
        },
        onPointerUp: endPress,
        onPointerCancel: endPress,
        onContextMenu: (e: React.MouseEvent) => {
          const type = (e.nativeEvent as PointerEvent).pointerType;
          if (type === "touch" || type === "pen") return e.preventDefault();
          // A mouse's right-click opens the same menu (touch opens it by holding, above), except in a
          // text box (the transition's), which keeps the browser's own menu for copy and paste.
          if (e.target instanceof HTMLInputElement) return;
          e.preventDefault();
          setMenuAt({ x: e.clientX, y: e.clientY });
        },
      }
    : {};

  // Phones, editing: holding the title (or the transition's text) and dragging moves it; held and let
  // go without moving, it opens the menu. The box itself ignores the finger until it's being typed in
  // (.title-box below), so while typing, and from 640px, presses land on the box and none of this runs.
  const titleInput = useRef<HTMLInputElement>(null);
  const secondInput = useRef<HTMLInputElement>(null);
  /** The song bank has already been opened for an empty secondary song from its title. */
  const secondOffered = useRef(false);
  const titleProps = api.editing
    ? {
        onPointerDown: (e: React.PointerEvent) => {
          if (e.target instanceof HTMLInputElement || e.button !== 0) return;
          pressed.current = false;
          endPress();
          const { clientX: x, clientY: y, pointerType } = e;
          const el = e.target as HTMLElement;
          const pickUp = () => {
            endPress();
            pressed.current = true;
            titleInput.current?.blur();
            drag.pickUp(item.id, x, y, () => setMenuAt({ x, y }));
          };
          if (pointerType === "mouse") {
            const move = (m: PointerEvent) => {
              if (Math.hypot(m.clientX - x, m.clientY - y) < 6) return;
              stop();
              pickUp();
            };
            const stop = () => {
              window.removeEventListener("pointermove", move);
              window.removeEventListener("pointerup", stop);
            };
            window.addEventListener("pointermove", move);
            window.addEventListener("pointerup", stop);
            return;
          }
          press.current = {
            x,
            y,
            timer: window.setTimeout(() => {
              navigator.vibrate?.(10);
              pickUp();
            }, PICK_UP_MS),
          };
          // Once it's picked up the page mustn't scroll under the finger. On the touched element itself,
          // which keeps getting the touch even when the row moves to another section.
          // (A moved row is a new element, so from then on the touch is passed on to the drag from here.)
          const passOn = (type: string, t: TouchEvent) => {
            const p = t.changedTouches[0];
            if (!el.isConnected && p) window.dispatchEvent(new PointerEvent(type, { clientX: p.clientX, clientY: p.clientY }));
          };
          const block = (t: TouchEvent) => {
            if (!pressed.current) return;
            if (t.cancelable) t.preventDefault();
            passOn("pointermove", t);
          };
          const done = (t: TouchEvent) => {
            passOn(t.type === "touchend" ? "pointerup" : "pointercancel", t);
            el.removeEventListener("touchmove", block);
            el.removeEventListener("touchend", done);
            el.removeEventListener("touchcancel", done);
          };
          el.addEventListener("touchmove", block, { passive: false });
          el.addEventListener("touchend", done);
          el.addEventListener("touchcancel", done);
        },
        onPointerMove: holdProps.onPointerMove,
        onPointerUp: endPress,
        onPointerCancel: endPress,
        onContextMenu: (e: React.MouseEvent) => {
          if (!(e.target instanceof HTMLInputElement)) holdProps.onContextMenu?.(e);
        },
      }
    : {};

  if (item.kind === "transition") {
    return (
      <li ref={ref} className={`rounded-lg border border-dashed border-border bg-surface ${api.editing ? PHONE_LINE : ""} ${lift}`}>
        <div className="flex items-center gap-2 px-2 py-1.5">
          {api.editing ? <Grip item={item} drag={drag} api={api} /> : <span aria-hidden className="w-6 text-center text-muted">↓</span>}
          {api.editing ? (
            <>
              <span
                {...titleProps}
                onClick={(e) => {
                  if (e.target instanceof HTMLInputElement) return;
                  if (pressed.current) pressed.current = false;
                  else titleInput.current?.focus();
                }}
                className="flex min-w-0 flex-1 select-none [-webkit-touch-callout:none]"
              >
              <input
                ref={titleInput}
                value={item.notes}
                onChange={(e) => api.updateItem(item.id, { notes: e.target.value })}
                onFocus={() => api.onSelect(item)}
                placeholder="Transition, e.g. Pad holds in D while WL prays"
                aria-label="Transition"
                className="title-box h-8 min-w-0 flex-1 select-text bg-transparent text-sm italic outline-none"
              />
              </span>
              {/* From 640px; on phones a long press on the transition opens Delete transition instead. */}
              <button type="button" aria-label="Remove transition" onClick={() => api.removeItem(item.id)} className={`${smallBtn} hover:text-danger max-sm:hidden`}>
                ✕
              </button>
            </>
          ) : (
            <p className="min-w-0 flex-1 py-1 text-sm italic text-muted">
              Transition{item.notes ? `: ${item.notes}` : ""}
            </p>
          )}
        </div>
        {menuAt && api.editing && <ItemMenu at={menuAt} label="Delete transition" onDelete={() => api.removeItem(item.id)} onClose={closeMenu} />}
      </li>
    );
  }

  const lead = leadOf(item, (id) => api.singers.find((s) => s.id === id)?.name);
  const toggle = () => {
    // The finger lifting after a hold isn't a tap.
    if (pressed.current) {
      pressed.current = false;
      return;
    }
    const opening = !open;
    api.toggleOpen(item);
    // Editing, opening a song with nothing in it yet: straight to the song bank (whose first row
    // uploads your own songsheet).
    if (api.editing && opening && isEmpty) {
      bankOffered.current = true;
      api.pickFromBank(item);
    }
  };
  const sheetOff = sheetKeyMismatch(item);
  // The secondary song's title being typed in (or its song in the song bank) counts too.
  const selected = api.selectedId === item.id || (second !== null && api.selectedId === second.id);
  const n = api.numbers[item.id];
  // Just the number, no circle, coloured by praise / worship (there's no type badge, at any width).
  const number = (
    <span
      title={item.type ? SONG_TYPE_LABEL[item.type] : undefined}
      className={`flex h-7 w-4 shrink-0 items-center justify-center text-sm font-bold sm:w-5 sm:text-base ${item.type ? NUMBER_TYPE_TEXT[item.type] : "text-foreground"}`}
    >
      {n}
      {item.type && <span className="sr-only"> ({SONG_TYPE_LABEL[item.type]})</span>}
    </span>
  );
  const onSecondary = !second ? () => api.addSecondary(item.id) : undefined;
  const onSeparate = second ? () => api.removeItem(second.id) : undefined;
  const secondKey = second?.key ? `(${keyLabel(second.key, second.transpose_to)})` : null;
  const sheetOffBadge = sheetOff && (
    <span title={`The songsheet is in ${sheetOff}`} className="ml-1.5 shrink-0 rounded bg-amber-100 px-1 text-xs font-medium text-amber-900">
      sheet in {sheetOff}
    </span>
  );
  const keyText = item.key && ` (${keyLabel(item.key, item.transpose_to)})`;
  return (
    <li
      ref={ref}
      className={`overflow-hidden rounded-lg border bg-surface transition-shadow ${selected && api.editing ? "border-accent" : "border-border"} ${api.editing ? PHONE_LINE : ""} ${lift}`}
    >
      <div className={`flex items-center gap-2 px-2 py-1.5 max-sm:gap-0.5 max-sm:pl-1.5 ${api.editing ? "max-sm:py-2" : ""}`}>
        {api.editing && <Grip item={item} drag={drag} api={api} />}
        {api.editing ? (
          // Editing: the number opens the song; the title is a box to type in, as wide as what's in it
          // (cut off only when the row runs out of room), and the key follows it; then the ⋯ pill; the
          // blank rest of the row opens and closes the song.
          <>
            <button
              type="button"
              aria-expanded={open}
              aria-label={`Song ${n ?? ""}: ${open ? "close" : "open"}`}
              {...holdProps}
              onClick={toggle}
              className="shrink-0 select-none rounded-md py-1 [-webkit-touch-callout:none]"
            >
              {number}
            </button>
            {/* The box lies over a hidden copy of the title, so it's exactly the title's width (Chinese
                letters are wider than 1ch) plus room for the cursor, and the key sits right after it. */}
            <span
              {...titleProps}
              // Phones: a tap on a closed song's title opens it, like the rest of its line; on an open
              // song's, it types in it.
              onClick={(e) => {
                if (e.target instanceof HTMLInputElement) return;
                if (!open || pressed.current) toggle();
                else titleInput.current?.focus();
              }}
              className="relative ml-1.5 min-w-0 shrink select-none overflow-hidden [-webkit-touch-callout:none] sm:ml-1"
            >
              <span aria-hidden className="invisible block whitespace-pre py-1 pr-0.5 font-medium max-sm:text-sm">
                {item.title || "Song title"}
              </span>
              <input
                ref={titleInput}
                id={`row-title-${item.id}`}
                value={item.title}
                onChange={(e) => api.updateItem(item.id, { title: e.target.value })}
                onFocus={() => {
                  // The first tap on an empty song's title opens the song bank (upload your own songsheet
                  // first) instead; tapping the title again after that types in it.
                  if (isEmpty && !bankOffered.current) {
                    bankOffered.current = true;
                    api.pickFromBank(item);
                  } else api.onSelect(item);
                }}
                placeholder="Song title"
                aria-label={`Song ${n ?? ""} title`}
                className="title-box absolute inset-0 w-full select-text rounded px-0 py-1 font-medium outline-none placeholder:font-normal placeholder:text-muted max-sm:text-sm"
              />
            </span>
            {(keyText || sheetOffBadge) && (
              <span onClick={toggle} className="ml-1 flex shrink-0 select-none items-center font-medium max-sm:text-sm">
                {/* 4px after the title (a flex item drops a leading space). */}
                {keyText?.trim()}
                {sheetOffBadge}
              </span>
            )}
          </>
        ) : (
          <button type="button" aria-expanded={open} onClick={toggle} className="flex min-w-0 items-center gap-3 rounded-md py-1 pl-1 text-left max-sm:gap-1.5">
            {number}
            <span className="min-w-0 truncate max-sm:text-sm">
              <span className={`font-medium ${item.title ? "" : "text-muted"}`}>{item.title || "Song to be chosen"}</span>
              {keyText && <span className="font-medium">{keyText}</span>}
              {second && (
                <span className="font-medium">
                  {" + "}
                  {second.title || "Song to be chosen"}
                  {secondKey && ` ${secondKey}`}
                </span>
              )}
              {sheetOffBadge}
            </span>
          </button>
        )}
        {api.editing && <SongDetailsMenu item={item} api={api} />}
        {/* The secondary song: "+", its title (typed in place, like the song's), key and its own ⋯ (key and artist). */}
        {api.editing && second && (
          <>
            <span aria-hidden className="ml-1.5 shrink-0 select-none font-medium text-muted max-sm:ml-1 max-sm:text-sm">
              +
            </span>
            <span
              onClick={(e) => {
                if (!(e.target instanceof HTMLInputElement)) secondInput.current?.focus();
              }}
              className="relative ml-1.5 min-w-0 shrink select-none overflow-hidden [-webkit-touch-callout:none] max-sm:ml-1"
            >
              <span aria-hidden className="invisible block whitespace-pre py-1 pr-0.5 font-medium max-sm:text-sm">
                {second.title || "Secondary song"}
              </span>
              <input
                ref={secondInput}
                value={second.title}
                onChange={(e) => api.updateItem(second.id, { title: e.target.value })}
                onFocus={() => {
                  // Like the song's own title: the first tap on an empty one opens the song bank for it.
                  const empty = !second.title.trim() && !second.song_id && !second.sheet;
                  if (empty && !secondOffered.current) {
                    secondOffered.current = true;
                    api.pickFromBank(second);
                  } else api.onSelect(second);
                }}
                placeholder="Secondary song"
                aria-label={`Song ${n ?? ""} secondary song title`}
                className="title-box absolute inset-0 w-full select-text rounded px-0 py-1 font-medium outline-none placeholder:font-normal placeholder:text-muted max-sm:text-sm"
              />
            </span>
            {secondKey && (
              <span onClick={toggle} className="ml-1 shrink-0 select-none font-medium max-sm:text-sm">
                {secondKey}
              </span>
            )}
            <SongDetailsMenu item={second} api={api} part />
          </>
        )}
        {/* The rest of the row, never narrower than the lead and chevron (the title gives way): opens and closes the song (announced by the number's button). */}
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          {...holdProps}
          onClick={toggle}
          className={`flex shrink-0 grow items-center justify-end gap-3 self-stretch rounded-md text-left max-sm:gap-1.5 ${api.editing ? "select-none max-sm:min-w-6 [-webkit-touch-callout:none]" : ""}`}
        >
          {lead && <span className="max-w-40 truncate text-xs text-muted max-sm:max-w-24 sm:text-sm">{lead}</span>}
          <span className={`shrink-0 text-muted ${api.editing ? "max-sm:hidden" : ""}`}>
            <ChevronIcon open={open} />
          </span>
        </button>
        {/* From 640px; on phones a long press on the song opens the same choices. */}
        {api.editing && <SongRowMenu title={item.title} onSecondary={onSecondary} onSeparate={onSeparate} onCustomise={() => api.customiseSheet(item.id)} onDelete={() => api.removeItem(item.id)} />}
      </div>
      {menuAt && api.editing && (
        <ItemMenu
          at={menuAt}
          label="Delete song"
          onChange={() => api.pickFromBank(item)}
          onUnlink={item.song_id ? () => api.updateItem(item.id, { song_id: null }) : undefined}
          onSecondary={onSecondary}
          onSeparate={onSeparate}
          onCustomise={() => api.customiseSheet(item.id)}
          onDelete={() => api.removeItem(item.id)}
          onClose={closeMenu}
        />
      )}
      {api.editing ? (
        <Fold open={open}>
          <SongEditor item={item} api={api} second={second} />
        </Fold>
      ) : (
        open && <SongDetails item={item} api={api} />
      )}
    </li>
  );
}

function SheetIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" />
      <path d="M14 3v5h5M9 13h6M9 17h6" />
    </svg>
  );
}

/**
 * A button per song with a songsheet, opening it in the session's key: under each set in the full
 * view, and every song's at the bottom of the simplified view (with its own `className`).
 */
/** A session songsheet button's sheet: a song that changes key gets a second one (`to`) unless its songsheet already covers the change. */
export type SessionSheet = {
  item: PlanItem;
  key: string | null;
  label: string | null;
  to: boolean;
  /** A customised songsheet: a version of what it shows, for its address (see customSheetVersion). */
  custom?: string;
  /** Its name on its button: a customised one with a secondary song names both. */
  name?: string;
};

/** Where a session songsheet opens: the song's own upload, or the bank song's sheet in the session's key. */
export function sessionSheetSrc(sessionId: string, { item, key, to, custom }: SessionSheet, capo = 0): string {
  // Presentation mode, the viewer's own capo (lib/capo.ts): the sheet that many semitones lower.
  const c = capo ? `&capo=${capo}` : "";
  if (custom) return `/api/sessions/${sessionId}/songsheets/${item.id}?v=${custom}${c}`;
  // A Word sheet is asked for in the lower key; a PDF can't be transposed, so it stays as it is.
  if (item.sheet && !item.song_id) return uploadSrc(sessionId, item, capo ? (shapeKey(key ?? item.sheet.key, capo) ?? key) : key);
  // The key is in the address so a changed key never shows the old sheet.
  return `/api/sessions/${sessionId}/songsheets/${item.id}?key=${encodeURIComponent(key ?? "")}${to ? "&to=1" : ""}${c}`;
}

/** The songsheets of these items, in order: one per song with a sheet, or two for one that changes key (unless one covers both). */
export function sessionSheets(items: PlanItem[], sheetKeys: Record<string, string[]>): SessionSheet[] {
  // A published customised songsheet replaces its song's sheets, and its secondary song's.
  const replaced = new Set<string>();
  const customs = new Map<string, SessionSheet>();
  items.forEach((i, n) => {
    const live = publishedSheet(i);
    if (i.kind !== "song" || !live || isSecondary(items, n)) return;
    const second = isSecondary(items, n + 1) ? items[n + 1] : null;
    if (second) replaced.add(second.id);
    const keys = [...new Set([keyLabel(i.key, i.transpose_to), second ? keyLabel(second.key, second.transpose_to) : null].filter(Boolean))];
    customs.set(i.id, {
      item: i,
      key: i.key,
      label: keys.join("/") || null,
      to: false,
      custom: customSheetVersion(i, second, live),
      name: second ? `${i.title || "Song"} + ${second.title || "Song"}` : undefined,
    });
  });
  const songs = items.filter((i) => i.kind === "song" && !replaced.has(i.id) && (customs.has(i.id) || i.song_id || i.sheet));
  return songs.flatMap((i) => {
    const custom = customs.get(i.id);
    if (custom) return [custom];
    // The worship leader's own songsheet: a PDF as it is, labelled with the key it's written in; a
    // Word sheet in the song's key, plus a second copy in the key it changes to (C→E), like a bank song's.
    if (!i.song_id) {
      const own = ownSheetKeys(i);
      if (own.length > 1) return own.map((k, n) => ({ item: i, key: k, label: k, to: n > 0 }));
      return [{ item: i, key: i.key, label: ownSheetKey(i), to: false }];
    }
    const keys = sheetKeys[i.id];
    if (!keys) return [{ item: i, key: i.key, label: i.key, to: false }];
    // One sheet covering both keys is labelled "E→G"; otherwise one in E and one in G.
    if (keys.length === 1) return [{ item: i, key: i.key, label: keyLabel(i.key, i.transpose_to), to: false }];
    return [
      { item: i, key: i.key, label: i.key, to: false },
      { item: i, key: i.transpose_to, label: i.transpose_to, to: true },
    ];
  });
}

export function SectionSongsheets({
  sessionId,
  items,
  sheetKeys,
  onOpen,
  className = "mt-3 border-t border-border pt-3",
}: {
  sessionId: string;
  items: PlanItem[];
  sheetKeys: Record<string, string[]>;
  /** Open the sheet somewhere else (the workbench's right-hand panel) instead of in a popup. */
  onOpen?: (sheet: SessionSheet) => void;
  className?: string;
}) {
  const [open, setOpen] = useState<SessionSheet | null>(null);
  const sheets = sessionSheets(items, sheetKeys);
  if (!sheets.length) return null;
  return (
    <div className={className}>
      <p className="mb-1.5 px-1 text-xs font-semibold uppercase tracking-wider text-muted">Songsheets</p>
      <div className="flex flex-wrap gap-2">
        {sheets.map((sh) => (
          <button
            key={`${sh.item.id}${sh.to ? "-to" : ""}`}
            type="button"
            onClick={() => (onOpen ? onOpen(sh) : setOpen(sh))}
            className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-sm hover:border-accent hover:text-accent"
          >
            <SheetIcon />
            <span className="truncate">{sh.name ?? sh.item.title}</span>
            {sh.label && <span className="shrink-0 rounded bg-background px-1.5 text-xs font-medium">{sh.label}</span>}
          </button>
        ))}
      </div>
      {open && (
        <PdfViewerDialog
          src={sessionSheetSrc(sessionId, open)}
          title={`${open.name ?? open.item.title}${open.label ? ` (${open.label})` : ""}`}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

export function PlanEditor({ plan, api }: { plan: PlanSection[]; api: EditorApi }) {
  const drag = useDrag(plan, api);
  const deleteSection = (s: PlanSection) => {
    if (!s.items.length || confirm(`Delete "${s.name}" and everything in it?`)) api.removeSection(s.id);
  };
  if (!plan.length) {
    return (
      <p className="rounded-xl border border-dashed border-border bg-surface p-6 text-sm text-muted">
        {api.editing ? "No sections yet. Use + to add a section." : "Nothing planned yet."}
      </p>
    );
  }
  return (
    <div className={`${drag.drag ? "select-none" : ""}`}>
      {plan.map((s, si) => {
        const holding = drag.drag?.holdSection === s.id;
        return (
          <section
            key={s.id}
            ref={(el) => {
              if (el) drag.sections.current.set(s.id, el);
              else drag.sections.current.delete(s.id);
            }}
            aria-label={s.name}
            // No box (no border, background or side padding), so a section runs the column's full width.
            className={`relative py-3 transition-colors first:pt-0 ${holding ? "bg-accent/5" : ""}`}
          >
            {holding && <span aria-hidden className="absolute inset-x-0 top-0 h-1 origin-left animate-[hold_700ms_linear_forwards] bg-accent" />}
            <div className="mb-2 flex items-center gap-2">
              {api.editing ? (
                <>
                  <input
                    value={s.name}
                    onChange={(e) => api.renameSection(s.id, e.target.value)}
                    aria-label="Section name"
                    data-section-name={s.id}
                    className="h-8 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1 text-sm font-semibold uppercase tracking-wider outline-none hover:border-border focus:border-transparent"
                  />
                  {/* From 640px: ↑ ↓ Delete in the row; on phones they're in the ⋮ menu. */}
                  <button type="button" aria-label="Move section up" disabled={si === 0} onClick={() => api.moveSection(s.id, -1)} className={`${smallBtn} max-sm:hidden`}>
                    ↑
                  </button>
                  <button type="button" aria-label="Move section down" disabled={si === plan.length - 1} onClick={() => api.moveSection(s.id, 1)} className={`${smallBtn} max-sm:hidden`}>
                    ↓
                  </button>
                  <button type="button" onClick={() => deleteSection(s)} className={`${smallBtn} hover:text-danger max-sm:hidden`}>
                    Delete
                  </button>
                  <SectionMenu
                    name={s.name}
                    first={si === 0}
                    last={si === plan.length - 1}
                    onMove={(dir) => api.moveSection(s.id, dir)}
                    onDelete={() => deleteSection(s)}
                  />
                </>
              ) : (
                <h2 className="px-1 text-sm font-semibold uppercase tracking-wider text-muted">{s.name}</h2>
              )}
            </div>
            {s.items.length ? (
              <ol className={`space-y-2 ${api.editing ? "max-sm:space-y-0 max-sm:border-t max-sm:border-border" : ""}`}>
                {/* A secondary song has no row of its own: it's in its song's (see ItemRow). */}
                {s.items.map((item, i) =>
                  isSecondary(s.items, i) ? null : (
                    <ItemRow key={item.id} item={item} api={api} drag={drag} second={isSecondary(s.items, i + 1) ? s.items[i + 1] : null} />
                  ),
                )}
              </ol>
            ) : (
              <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-sm text-muted">
                {api.editing ? "Drag a song here, or add one below." : "Nothing in this section yet."}
              </p>
            )}
            {api.sheetsFor && <SectionSongsheets sessionId={api.sheetsFor} items={s.items} sheetKeys={api.sheetKeys} onOpen={api.openSheet} />}
            {api.editing && (
              <div className="mt-2 flex gap-3 px-1">
                <button type="button" onClick={() => api.addItem("song", s.id)} className="text-xs font-medium text-accent hover:underline">
                  + Song
                </button>
                <button type="button" onClick={() => api.addItem("transition", s.id)} className="text-xs font-medium text-accent hover:underline">
                  + Transition
                </button>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
