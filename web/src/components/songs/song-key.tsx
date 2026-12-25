"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { InlineLoading, PdfBlobPreview, warmUpPdf } from "@/components/songs/pdf-viewer-dialog";
import { SheetTapPopup } from "@/components/songs/sheet-tap-popup";
import { MAJOR_KEYS, keyUp, majorKey } from "@/lib/session-plan";
import { useKeySheets } from "@/lib/use-key-sheets";
import { useMenu } from "@/lib/use-menu";

/**
 * Song page: the transpose button (toolbar; from 1024px, beside the title) opens a popup
 * with − key +, and the songsheet on the page follows the key. Nothing about the song is changed.
 */
type SongKey = {
  /** The key the songsheet is written in, as it's written. */
  original: string;
  /** Semitones up from it, 0-11. */
  shift: number;
  setShift: (n: number) => void;
  open: boolean;
  setOpen: (open: boolean) => void;
};
const Context = createContext<SongKey | null>(null);

/** original: null if the songsheet's key isn't known (nothing to transpose from). */
export function SongKeyProvider({ original, children }: { original: string | null; children: ReactNode }) {
  const [shift, setShift] = useState(0);
  const [open, setOpen] = useState(false);

  // A tap outside closes it, but a drag (scrolling the sheet) doesn't. Pointer events, not click:
  // iPhones don't send a click for a tap on plain page.
  useEffect(() => {
    if (!open) return;
    let from: { x: number; y: number } | null = null;
    const down = (e: PointerEvent) => {
      const inside = e.target instanceof Element && e.target.closest("[data-song-key]");
      from = e.isPrimary && !inside ? { x: e.clientX, y: e.clientY } : null;
    };
    const cancel = () => (from = null); // the browser took it over to scroll
    const up = (e: PointerEvent) => {
      const tap = from && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 10;
      from = null;
      if (!tap) return;
      setOpen(false);
      // Closing the popup by tapping the songsheet mustn't also open it full size.
      if (e.target instanceof Element && e.target.closest("[data-song-sheet]")) {
        const swallow = (c: MouseEvent) => {
          c.preventDefault();
          c.stopPropagation();
        };
        window.addEventListener("click", swallow, { capture: true, once: true });
        setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 400);
      }
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", down);
    document.addEventListener("pointercancel", cancel);
    document.addEventListener("pointerup", up);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("pointercancel", cancel);
      document.removeEventListener("pointerup", up);
      document.removeEventListener("keydown", esc);
      // Leaving the page closes it too.
      setOpen(false);
    };
  }, [open]);

  const value = original && majorKey(original) ? { original, shift, setShift: (n: number) => setShift(((n % 12) + 12) % 12), open, setOpen } : null;
  return <Context value={value}>{children}</Context>;
}

/** The key `n` semitones up, spelt as the songsheet has it when it's its own ("Bm" stays minor). */
function nameOf(original: string, n: number): string {
  if (n === 0) return original;
  return `${keyUp(original, n)}${/^[A-G][#b♯♭]?m(?!aj)/.test(original) ? "m" : ""}`;
}

const toolbarButton = "flex size-9 shrink-0 items-center justify-center rounded-lg text-foreground";

/**
 * The transpose button: opens and closes the popup (SongKeyPopup). It stays shaded while the
 * sheet is in another key. data-song-key: tapping it isn't "outside" the popup.
 */
export function SongKeyButton() {
  const song = useContext(Context);
  if (!song) return null;
  const { original, shift, open, setOpen } = song;
  const label = shift ? `Transpose (now in ${nameOf(original, shift)})` : "Transpose";
  return (
    <button
      type="button"
      data-song-key
      aria-label={label}
      title={label}
      aria-expanded={open}
      onClick={() => setOpen(!open)}
      className={`${toolbarButton} ${open || shift ? "bg-foreground/10" : "lg:text-muted lg:hover:text-foreground"}`}
    >
      <TransposeIcon />
    </button>
  );
}

/**
 * − key +, in a small popup under the transpose button: a zero-height strip that sticks to the top of
 * the screen, so the popup stays in view on scrolling. place "toolbar" (below 1024px): goes straight
 * after the toolbar. "title" (from 1024px): straight before the title's row.
 */
export function SongKeyPopup({ place }: { place: "toolbar" | "title" }) {
  const song = useContext(Context);
  const open = song?.open ?? false;
  const { open: listOpen, setOpen: setListOpen, ref: listRef } = useMenu();

  if (!song || !open) return null;
  const { original, shift, setShift } = song;
  const key = nameOf(original, shift);

  return (
    // Stuck, the popup is 8px from the top of the screen, or from 768px below the 56px nav bar.
    // mb-0: no gap of its own (space-y-6).
    <div className={`sticky z-20 mb-0 h-0 ${place === "toolbar" ? "top-4 md:top-18 lg:hidden" : "top-6 max-lg:hidden"}`}>
      {/* right-[90px]: the middle of the transpose button, third from the right. */}
      <div
        data-song-key
        role="group"
        aria-label="Songsheet key"
        className={`absolute right-[90px] ${place === "toolbar" ? "-top-2" : "top-10"} flex translate-x-1/2 items-center rounded-xl border border-border bg-surface p-1 shadow-lg`}
      >
        <button type="button" aria-label="Down a semitone" title="Down a semitone" onClick={() => setShift(shift - 1)} className={toolbarButton}>
          <StepIcon />
        </button>
        <div ref={listRef} className="relative">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={listOpen}
            aria-label={`Key ${key}. Choose another key`}
            onClick={() => setListOpen((o) => !o)}
            className="flex h-9 min-w-12 items-center justify-center rounded-lg px-2 text-sm font-medium hover:bg-background aria-expanded:bg-background"
          >
            {key}
          </button>
          {listOpen && (
            <div
              role="menu"
              aria-label="Key"
              className="absolute left-1/2 top-full mt-2 max-h-[60dvh] w-36 -translate-x-1/2 overflow-y-auto overscroll-contain rounded-xl border border-border bg-surface py-1 shadow-lg"
            >
              {MAJOR_KEYS.map((_, n) => (
                <button
                  key={n}
                  type="button"
                  role="menuitemradio"
                  aria-checked={n === shift}
                  onClick={() => {
                    setListOpen(false);
                    setShift(n);
                  }}
                  className="flex w-full items-center justify-between px-4 py-2 text-left text-sm hover:bg-background aria-checked:bg-background aria-checked:font-medium"
                >
                  {nameOf(original, n)}
                  {n === 0 && <span className="text-xs font-normal text-muted">Original</span>}
                </button>
              ))}
            </div>
          )}
        </div>
        <button type="button" aria-label="Up a semitone" title="Up a semitone" onClick={() => setShift(shift + 1)} className={toolbarButton}>
          <StepIcon up />
        </button>
      </div>
    </div>
  );
}

/** The page's songsheet: its own (children), or in the key picked with the transpose button. */
export function SongKeySheet({ songId, versionId, title, children }: { songId: string; versionId: string; title: string; children: ReactNode }) {
  const song = useContext(Context);
  const shift = song?.shift ?? 0;
  // A key that isn't here yet may have to be made, so quick taps on − and + only ask for the one they stop at.
  const [settled, setSettled] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setSettled(shift), 400);
    return () => clearTimeout(t);
  }, [shift]);

  const open = song?.open ?? false;
  useEffect(() => {
    if (open) warmUpPdf();
  }, [open]);

  // The original's shape: a sheet still being made keeps its height, so the page doesn't jump.
  const own = useRef<HTMLDivElement>(null);
  const [shape, setShape] = useState<string>();
  useEffect(() => {
    if (!own.current) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) setShape(`${width} / ${height}`);
    });
    observer.observe(own.current);
    return () => observer.disconnect();
  }, []);

  const key = song && shift ? nameOf(song.original, shift) : null;
  // The original key and version too: a corrected key or replaced sheet is fetched afresh.
  const srcOf = (n: number) => `/api/songs/${songId}/songsheet?${new URLSearchParams({ key: keyUp(song?.original, n) ?? "", from: song?.original ?? "", v: versionId })}`;
  const { sheet, error } = useKeySheets(srcOf, shift, settled === shift, open);
  return (
    <SheetTapPopup
      title={key ? `${title} (${key})` : title}
      pdfHref={key ? `${srcOf(shift)}&download` : `/api/songsheets/${versionId}/preview/pdf?download`}
      docxHref={key ? `${srcOf(shift)}&format=docx` : `/api/songsheets/${versionId}`}
    >
      {/* Kept, only hidden, so going back to its own key is instant. */}
      <div ref={own} data-song-sheet className={key ? "hidden" : undefined}>{children}</div>
      {key && song && (
        <section aria-label={`${title} songsheet in ${key}`} data-song-sheet style={{ aspectRatio: shape }} className="border-y border-border bg-surface lg:overflow-clip lg:rounded-xl lg:border-x">
          {sheet ? (
            <PdfBlobPreview blob={sheet.blob} title={`${title} (${key})`} fileName={sheet.name} flush />
          ) : error ? (
            <p className="p-4 text-sm text-muted">{error}</p>
          ) : (
            <InlineLoading flush />
          )}
        </section>
      )}
    </SheetTapPopup>
  );
}

function StepIcon({ up = false }: { up?: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <path d={up ? "M12 5v14M5 12h14" : "M5 12h14"} />
    </svg>
  );
}

/**
 * Transpose: a key letter (C) with a sharp above and a flat below (8 Dec 2026, owner's choice).
 * Drawn as lines, not text, so it doesn't depend on a font having ♯ and ♭.
 */
function TransposeIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 7.2A5.6 5.6 0 1 0 12 16.8" strokeWidth={2.2} />
      <path d="M17 2.5v7.5M20 2v7.5M15.5 5l6-1.2M15.5 8.2l6-1.2" strokeWidth={1.5} />
      <path d="M16.5 13v8.5c1.8-.6 4.2-1.8 4.2-3.4 0-1.6-2.4-1.6-4.2-.2" strokeWidth={1.5} />
    </svg>
  );
}
