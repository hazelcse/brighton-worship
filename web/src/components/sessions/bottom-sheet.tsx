"use client";

import { useRef, useState } from "react";

/*
 * Phones: a sheet over the bottom of the page (the song bank; the sequence in presentation mode). No backdrop, so the plan behind it
 * still scrolls and takes taps. The two-dash handle drags it taller or shorter (up to just under the
 * nav); let go near the bottom and it shrinks to a bar of just the handle, which drags (or taps) back
 * up. Only its ✕ closes it.
 */
const SHEET_BAR = 24; // the handle row; all that shows of a shrunk sheet
const SHEET_SNAP = 140; // the song bank: let go below this and it shrinks to the bar
const NAV_ROOM = 64; // the sheet stops below the nav
const BAR_ROOM = 48; // in a full-screen popup: below its bar

export function BottomSheet({
  label,
  overNav = true,
  snap = () => SHEET_SNAP,
  height,
  onHeight,
  collapsed,
  onCollapsed,
  children,
}: {
  /** What's in it, e.g. "Song bank". */
  label: string;
  /** Above the phone's bottom bar; false: at the very bottom (in a full-screen popup, which covers the bar). */
  overNav?: boolean;
  /** Let go below this height (px) and it shrinks to the bar; anywhere above, it stays where it was let go. */
  snap?: () => number;
  /** Chosen height in px; null = as tall as it goes. */
  height: number | null;
  onHeight: (h: number) => void;
  collapsed: boolean;
  onCollapsed: (c: boolean) => void;
  children: React.ReactNode;
}) {
  const sheetMax = () => window.innerHeight - (overNav ? NAV_ROOM : BAR_ROOM);
  const [drag, setDrag] = useState<number | null>(null);
  const start = useRef<{ y: number; h: number; moved: boolean } | null>(null);
  const clamp = (h: number) => Math.round(Math.max(SHEET_BAR, Math.min(h, sheetMax())));
  const open = Math.min(height ?? sheetMax(), sheetMax());
  const shown = drag ?? (collapsed ? SHEET_BAR : open);

  const finish = () => {
    const s = start.current;
    start.current = null;
    if (!s) return;
    if (!s.moved) {
      // A tap on the bar opens it back up.
      if (collapsed) onCollapsed(false);
    } else if (drag != null) {
      if (drag < snap()) onCollapsed(true);
      else {
        onHeight(drag);
        onCollapsed(false);
      }
    }
    setDrag(null);
  };

  return (
    <>
      {/* Room under the plan, so its last items can scroll up above the sheet. */}
      <div aria-hidden style={{ height: shown }} />
      <div
        className={`fixed inset-x-0 z-40 flex flex-col overflow-hidden rounded-t-2xl border border-b-0 border-border bg-surface shadow-[0_-8px_24px_rgba(0,0,0,0.12)] ${overNav ? "bottom-[var(--bottom-nav)]" : "bottom-0"}`}
        style={{ height: shown }}
      >
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label={collapsed ? `${label}: drag up or tap to open` : `Resize ${label.toLowerCase()}`}
          tabIndex={0}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            start.current = { y: e.clientY, h: shown, moved: false };
          }}
          onPointerMove={(e) => {
            const s = start.current;
            if (!s) return;
            const dy = s.y - e.clientY;
            if (Math.abs(dy) > 4) s.moved = true;
            if (s.moved) setDrag(clamp(s.h + dy));
          }}
          onPointerUp={finish}
          onPointerCancel={finish}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onCollapsed(!collapsed);
              return;
            }
            const by = e.key === "ArrowUp" ? 48 : e.key === "ArrowDown" ? -48 : 0;
            if (!by) return;
            e.preventDefault();
            const next = clamp(shown + by);
            if (next < snap()) onCollapsed(true);
            else {
              onHeight(next);
              onCollapsed(false);
            }
          }}
          className="flex shrink-0 cursor-row-resize touch-none flex-col items-center justify-center gap-[3px] outline-none focus-visible:bg-background"
          style={{ height: SHEET_BAR }}
        >
          <span aria-hidden className="h-[3px] w-9 rounded-full bg-muted/50" />
          <span aria-hidden className="h-[3px] w-9 rounded-full bg-muted/50" />
        </div>
        {/* Kept mounted while shrunk, so the search and filters stay as they were. */}
        <div className={`min-h-0 flex-1 ${collapsed && drag == null ? "invisible" : ""}`}>{children}</div>
      </div>
    </>
  );
}
