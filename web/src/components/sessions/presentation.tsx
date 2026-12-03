"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { previewSession, type SessionPreview } from "@/app/(app)/sessions/actions";
import { BottomSheet } from "@/components/sessions/bottom-sheet";
import { sessionSheetSrc, sessionSheets } from "@/components/sessions/plan-editor";
import { SequenceLines } from "@/components/sessions/simple-plan";
import { usePinchZoom } from "@/components/sessions/use-pinch-zoom";
import { PdfSheet } from "@/components/songs/pdf-viewer-dialog";
import { keyLabel, type PlanItem } from "@/lib/session-plan";

/** How far down the part of the screen above the sequence a song has to reach to be the one you're on. */
const READING_LINE = 0.35;
/** A line of the sequence, in px (13px text). */
const LINE = 18;

/**
 * Presentation mode: every song's songsheet, in order, as one long scroll filling the screen. Phones:
 * the songsheets pinch-zoom on their own, and a sheet at the bottom (dragged like the song bank's) shows the sequence of the song on screen.
 * From 640px: the songsheets take the left half, and every song's sequence is in the middle of the
 * right half, greyed out but for the one on screen, which is a little bigger.
 */
export function Presentation({ planId, name, onClose }: { planId: string; name: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [session, setSession] = useState<SessionPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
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
          <button type="button" aria-label="Close" onClick={() => ref.current?.close()} className="flex size-9 items-center justify-center rounded-full text-muted hover:text-foreground">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        {session ? (
          <Slides planId={planId} session={session} />
        ) : (
          <p role={error ? "alert" : "status"} className="p-4 text-sm text-muted">
            {error ?? "Loading the session…"}
          </p>
        )}
      </div>
    </dialog>
  );
}

function Slides({ planId, session }: { planId: string; session: SessionPreview }) {
  const songs = session.plan.flatMap((s) => s.items).filter((i) => i.kind === "song");
  // One sheet is fetched at a time, in order (some have to be transposed first).
  const sheets = sessionSheets(songs, session.sheetKeys);
  const [settled, setSettled] = useState(0);
  const [height, setHeight] = useState<number | null>(220);
  const [collapsed, setCollapsed] = useState(false);
  const [at, setAt] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const pages = useRef<HTMLDivElement>(null);
  const zoom = usePinchZoom(scroller, pages);
  const sequence = useRef<HTMLDivElement>(null);
  // The sequence only closes when it's dragged down past its first line.
  const firstLine = () => {
    const first = sequence.current?.firstElementChild as HTMLElement | null | undefined;
    const content = sequence.current?.parentElement;
    if (!first || !content) return 70;
    const top = first.getBoundingClientRect().top - content.getBoundingClientRect().top + content.scrollTop;
    return 24 + top + Math.min(first.offsetHeight, LINE);
  };
  const list = useRef<HTMLDivElement>(null);
  const blocks = useRef<(HTMLElement | null)[]>([]);
  const covered = collapsed ? 24 : (height ?? 220);

  const locate = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    const under = window.matchMedia("(min-width: 640px)").matches ? 0 : Math.min(covered, box.height * 0.8);
    const line = box.top + (box.height - under) * READING_LINE;
    let now = 0;
    blocks.current.forEach((b, i) => {
      if (b && b.getBoundingClientRect().top <= line) now = i;
    });
    // The very top and the very end: short songs there may not be the ones on the line.
    if (el.scrollTop <= 0) now = 0;
    else if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) now = Math.max(0, blocks.current.length - 1);
    setAt(now);
  }, [covered]);

  // Pages loading in change where everything is.
  useEffect(() => {
    const inner = scroller.current?.firstElementChild;
    if (!inner) return;
    const observer = new ResizeObserver(locate);
    observer.observe(inner);
    return () => observer.disconnect();
  }, [locate]);

  // Keep the column's highlighted song in view.
  useEffect(() => {
    const box = list.current;
    const el = box?.firstElementChild?.children[at] as HTMLElement | undefined;
    if (!box || !el || !box.clientHeight) return;
    const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    if (top < box.scrollTop + 16 || top + el.offsetHeight > box.scrollTop + box.clientHeight - 16) box.scrollTo({ top: top - 16, behavior: "smooth" });
  }, [at]);

  if (!songs.length) return <p className="p-4 text-sm text-muted">No songs planned yet.</p>;
  const song = songs[Math.min(at, songs.length - 1)]!;
  return (
    <div className="flex min-h-0 flex-1">
      <div ref={scroller} onScroll={locate} className="min-w-0 flex-1 overflow-y-auto overscroll-contain sm:w-1/2 sm:flex-none">
        <div>
          <div ref={pages} className="space-y-3 p-2 max-sm:touch-pan-x max-sm:touch-pan-y sm:p-4">
            {songs.map((item, i) => {
              const own = sheets.filter((s) => s.item.id === item.id);
              return (
                <section
                  key={item.id}
                  ref={(el) => {
                    blocks.current[i] = el;
                  }}
                  aria-label={item.title || `Song ${i + 1}`}
                  className="space-y-3"
                >
                  {own.map((s) => {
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
                  {!own.length && (
                    <div className="flex min-h-64 items-center justify-center rounded-lg border border-dashed border-border bg-surface p-4 text-center text-sm text-muted">
                      {item.title || "Song to be chosen"}: no songsheet
                    </div>
                  )}
                </section>
              );
            })}
          </div>
          <div className="sm:hidden">
            <BottomSheet label="Sequence" overNav={false} snap={firstLine} height={height} onHeight={setHeight} collapsed={collapsed} onCollapsed={setCollapsed}>
              <div key={song.id} aria-live="polite" className={`h-full overflow-y-auto overscroll-contain px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] ${sequenceText}`}>
                <SongTitle song={song} n={songs.indexOf(song) + 1} names={session.names} />
                <div ref={sequence} className="mt-2">
                  <SongSequence song={song} highlight={session.myRole} />
                </div>
              </div>
            </BottomSheet>
          </div>
          {/* Room for a short last song to scroll up to where it counts as the one on screen. */}
          <div aria-hidden className="h-[40vh] max-sm:hidden" />
        </div>
      </div>
      <div
        ref={list}
        role="region"
        aria-label="Song sequences"
        tabIndex={0}
        className="flex w-1/2 overflow-y-auto overscroll-contain p-6 text-[clamp(15px,min(1.7vw,3vh),28px)] leading-[1.4] outline-none [overflow-wrap:anywhere] max-sm:hidden"
      >
        {/* Narrower than the half, so the enlarged song still fits. */}
        <div className="m-auto w-fit max-w-[86%] space-y-[1.8em]">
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

const sequenceText = "text-[13px] leading-[1.4] [overflow-wrap:anywhere]";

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

function SongSequence({ song, highlight }: { song: PlanItem; highlight: string | null }) {
  if (!song.sequence?.length) return <p className="text-muted">No sequence yet.</p>;
  return <SequenceLines steps={song.sequence} highlight={highlight} />;
}
