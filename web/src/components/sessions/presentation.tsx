"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { previewSession, type SessionPreview } from "@/app/(app)/sessions/actions";
import { BottomSheet } from "@/components/sessions/bottom-sheet";
import { sessionSheetSrc, sessionSheets } from "@/components/sessions/plan-editor";
import { SequenceLines } from "@/components/sessions/simple-plan";
import { usePinchZoom } from "@/components/sessions/use-pinch-zoom";
import { PdfSheet } from "@/components/songs/pdf-viewer-dialog";
import { keyLabel, type PlanItem } from "@/lib/session-plan";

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

// Whether the viewer's own set is shown where they've uploaded one, remembered in this browser's localStorage.
const SET_KEY = "presentation-set";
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
 * Where the viewer has uploaded their own set (own-set-dialog.tsx), a button in the bar switches between it and
 * the standard one. Its page n is taken to be the same song as the standard set's page n.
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
  const [ownChosen, setOwnChosen] = useState(readOwn);
  const own = ownChosen && Boolean(session?.ownSet);
  const switchSet = () => {
    setOwnChosen(!own);
    try {
      localStorage.setItem(SET_KEY, own ? "standard" : "own");
    } catch {
      // Not remembered, then.
    }
  };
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
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  useEffect(() => {
    let live = true;
    previewSession(planId).then(
      (p) => live && (p ? setSession(p) : setError("This session can't be opened any more.")),
      () => live && setError("Couldn't load the session. Try again."),
    );
    return () => {
      live = false;
    };
  }, [planId]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-label={`${name}: presentation mode`}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-background p-0 text-foreground"
    >
      <div className="flex h-full flex-col">
        <div className="flex h-12 shrink-0 items-center gap-3 border-b border-border bg-surface pl-4 pr-2">
          <h2 className="min-w-0 flex-1 truncate text-sm font-medium">{name}</h2>
          {session?.ownSet && (
            <button
              type="button"
              onClick={switchSet}
              aria-label={own ? "Showing your own set: switch to the standard set" : "Showing the standard set: switch to your own"}
              title={own ? "Switch to the standard set" : "Switch to your own set"}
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
          {phone && (
            <>
              <button type="button" aria-label="Smaller sequence text" title="Smaller sequence text" disabled={size <= SIZE_MIN} onClick={() => resize(-SIZE_STEP)} className="-mr-3 flex size-9 items-center justify-center rounded-full text-muted hover:text-foreground disabled:opacity-40">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                  <path d="M5 12h14" />
                </svg>
              </button>
              <button type="button" aria-label="Larger sequence text" title="Larger sequence text" disabled={size >= SIZE_MAX} onClick={() => resize(SIZE_STEP)} className="-mr-3 flex size-9 items-center justify-center rounded-full text-muted hover:text-foreground disabled:opacity-40">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                  <path d="M5 12h14M12 5v14" />
                </svg>
              </button>
            </>
          )}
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
          <button type="button" aria-label="Close" onClick={() => ref.current?.close()} className="flex size-9 items-center justify-center rounded-full text-muted hover:text-foreground">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        {session ? (
          <Slides planId={planId} session={session} phone={phone} size={size} own={own} />
        ) : (
          <p role={error ? "alert" : "status"} className="p-4 text-sm text-muted">
            {error ?? "Loading the session…"}
          </p>
        )}
      </div>
    </dialog>
  );
}

function Slides({ planId, session, phone, size, own }: { planId: string; session: SessionPreview; phone: boolean; size: number; own: boolean }) {
  const songs = session.plan.flatMap((s) => s.items).filter((i) => i.kind === "song");
  // One sheet is fetched at a time, in order (some have to be transposed first).
  const sheets = sessionSheets(songs, session.sheetKeys);
  const [settled, setSettled] = useState(0);
  const [height, setHeight] = useState<number | null>(220);
  const [collapsed, setCollapsed] = useState(false);
  const [at, setAt] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const pages = useRef<HTMLDivElement>(null);
  const zoom = usePinchZoom(scroller, pages, phone);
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
    const ids = session.plan.flatMap((s) => s.items).filter((i) => i.kind === "song").map((i) => i.id);
    let last = 0;
    return els.map((el, i) => {
      // A page past the standard set's last (or of a song since taken out) goes with the song before it.
      const song = own ? ids.indexOf(session.ownSet?.pages[i] ?? "") : i;
      if (song >= 0) last = song;
      return { el, song: last };
    });
  }, [own, session]);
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

  if (!songs.length) return <p className="p-4 text-sm text-muted">No songs planned yet.</p>;
  const song = songs[Math.min(at, songs.length - 1)]!;
  return (
    <div className="flex min-h-0 flex-1">
      <div ref={scroller} onScroll={locate} onWheel={keep} onPointerDown={keep} onTouchStart={keep} onKeyDown={keep} className={`min-w-0 overflow-y-auto overscroll-contain ${phone ? "flex-1" : "w-1/2 flex-none"}`}>
        <div>
          <div ref={pages} className={`space-y-3 ${phone ? "touch-pan-x touch-pan-y p-2" : "p-4"}`}>
            {own && session.ownSet && (
              <PdfSheet key={session.ownSet.id} src={`/api/sessions/${planId}/own-set?v=${session.ownSet.id}`} title="Your own set" zoom={zoom} onSettled={() => {}} />
            )}
            {!own && songs.map((item, i) => {
              const mine = sheets.filter((s) => s.item.id === item.id);
              return (
                <section
                  key={item.id}
                  data-song
                  aria-label={item.title || `Song ${i + 1}`}
                  className="space-y-3"
                >
                  {mine.map((s) => {
                    const order = sheets.indexOf(s);
                    return order <= settled ? (
                      <PdfSheet
                        key={s.to ? "to" : "from"}
                        src={sessionSheetSrc(planId, s)}
                        title={`${item.title || "Songsheet"}${s.label ? ` (${s.label})` : ""}`}
                        zoom={zoom}
                        onSettled={() => setSettled((v) => Math.max(v, order + 1))}
                      />
                    ) : (
                      <div key={s.to ? "to" : "from"} className="flex aspect-[8.5/11] w-full items-center justify-center rounded-lg bg-surface text-sm text-muted">
                        {item.title}
                      </div>
                    );
                  })}
                  {!mine.length && (
                    <div className="flex min-h-64 items-center justify-center rounded-lg border border-dashed border-border bg-surface p-4 text-center text-sm text-muted">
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
                <SongTitle song={song} n={songs.indexOf(song) + 1} names={session.names} />
                <div ref={sequence} className="mt-2">
                  <SongSequence song={song} highlight={session.myRole} flow />
                </div>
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
        className={`relative w-1/2 overflow-y-auto overscroll-contain px-6 [scrollbar-width:none] text-[clamp(15px,min(1.7vw,3vh),28px)] leading-[1.4] outline-none [overflow-wrap:anywhere] ${phone ? "hidden" : ""}`}
      >
        {/* Narrower than the half, so the enlarged song still fits. Half a screen of room at each end, so
            the first and last songs can be in the middle too. */}
        <div className="mx-auto w-fit max-w-[80%] py-[50vh] space-y-[1.8em]">
          {songs.map((item, i) => (
            <div
              key={item.id}
              aria-current={item === song ? "true" : undefined}
              className={`origin-left transition duration-200 motion-reduce:transition-none ${item === song ? "scale-115" : "opacity-35"}`}
            >
              <SongTitle song={item} n={i + 1} names={session.names} />
              <div className="mt-[0.5em]">
                <SongSequence song={item} highlight={session.myRole} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function SongTitle({ song, n, names }: { song: PlanItem; n: number; names: Record<string, string> }) {
  const key = keyLabel(song.key, song.transpose_to);
  const lead = song.lead_id ? names[song.lead_id] : null;
  return (
    <p className="font-bold">
      {n}. {song.title || "Song to be chosen"}
      {key && ` (${key})`}
      {song.bpm && ` - ${song.bpm}bpm`}
      {lead && ` [${lead}]`}
    </p>
  );
}

function SongSequence({ song, highlight, flow }: { song: PlanItem; highlight: string | null; flow?: boolean }) {
  if (!song.sequence?.length) return <p className="text-muted">No sequence yet.</p>;
  return <SequenceLines steps={song.sequence} highlight={highlight} flow={flow} pills />;
}
