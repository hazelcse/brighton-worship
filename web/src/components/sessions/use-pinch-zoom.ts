import { useLayoutEffect, useState, type RefObject } from "react";

const MAX_ZOOM = 4;
const TAP_ZOOM = 2;
const TAP_MS = 300;
const TAP_SLOP = 24; // px between two taps that still make a double tap

/** Read or set the zoom from outside (presentation mode's flips, which give each page its own). */
export type ZoomControl = {
  zoom: () => number;
  /** Zoom to `to`, with the content's point (x, y) (unzoomed px) at the scroller's top left corner. */
  set: (to: number, x: number, y: number) => void;
};

/**
 * While `on` (the phone style): pinching or double-tapping `content` zooms it inside `scroller`, and nothing
 * else on the page. It's a transform, so nothing in it is laid out again; the scroller pans it.
 * `content` has to be at the scroller's top left corner, with `touch-action: pan-x pan-y` (or the
 * browser zooms the page). Returns the zoom as of the last let go, to redraw sharply for.
 * `skipTap`: taps it says yes to (at this x, zoomed or not) aren't half of a double tap (presentation
 * mode's tap-to-flip thirds). `controlRef`: filled in while it's on, to read or set the zoom.
 */
export function usePinchZoom(
  scroller: RefObject<HTMLElement | null>,
  content: RefObject<HTMLElement | null>,
  on: boolean,
  skipTap?: RefObject<((x: number) => boolean) | null>,
  controlRef?: RefObject<ZoomControl | null>,
) {
  const [settled, setSettled] = useState(1);
  // Layout effect: turned off, the zoom is gone before anything measures the page.
  useLayoutEffect(() => {
    const box = scroller.current;
    const el = content.current;
    if (!on || !box || !el) return;
    let zoom = 1;
    let pinch: { spread: number; zoom: number; x: number; y: number } | null = null;
    let tap: { x: number; y: number; at: number; moved: boolean } | null = null;
    let last: { x: number; y: number; at: number } | null = null;

    // A transform takes no room: the margin makes what's below the content start under it.
    const room = () => {
      el.style.marginBottom = zoom === 1 ? "" : `${el.offsetHeight * (zoom - 1)}px`;
    };
    /** Zoom, with the content's point (x, y) (unzoomed px) at the screen's (atX, atY). */
    const apply = (to: number, x: number, y: number, atX: number, atY: number) => {
      zoom = Math.min(MAX_ZOOM, Math.max(1, to));
      el.style.transformOrigin = "0 0";
      el.style.transform = zoom === 1 ? "" : `scale(${zoom})`;
      room();
      const r = box.getBoundingClientRect();
      box.scrollLeft = x * zoom - (atX - r.left);
      box.scrollTop = y * zoom - (atY - r.top);
    };
    const pointAt = (atX: number, atY: number) => {
      const r = el.getBoundingClientRect();
      return { x: (atX - r.left) / zoom, y: (atY - r.top) / zoom };
    };
    const two = (t: TouchList) => {
      const [a, b] = [t[0]!, t[1]!];
      return { spread: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1, x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
    };
    // While pinching: one zoom per frame (touches come faster than the screen redraws), and the
    // browser told to keep the content on its own layer.
    let queued: [number, number, number, number, number] | null = null;
    let frame = 0;
    const applySoon = (...args: [number, number, number, number, number]) => {
      queued = args;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (queued) apply(...queued);
        queued = null;
      });
    };
    const flush = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      if (queued) apply(...queued);
      queued = null;
    };
    // Drawn finer for the new zoom only once they've stopped pinching for a moment.
    let settle: ReturnType<typeof setTimeout> | undefined;
    const settleSoon = () => {
      clearTimeout(settle);
      settle = setTimeout(() => setSettled(zoom), 250);
    };
    const endPinch = () => {
      if (!pinch) return;
      pinch = null;
      flush();
      el.style.willChange = "";
      if (zoom < 1.03 && zoom > 1) {
        const r = box.getBoundingClientRect();
        const p = pointAt(r.left, r.top);
        apply(1, p.x, p.y, r.left, r.top);
      }
      settleSoon();
    };

    const onStart = (e: TouchEvent) => {
      const t = e.touches;
      if (t.length === 1) {
        tap = { x: t[0]!.clientX, y: t[0]!.clientY, at: e.timeStamp, moved: false };
        return;
      }
      tap = last = null;
      if (t.length !== 2 || !Array.from(t).every((x) => el.contains(x.target as Node))) return endPinch();
      if (e.cancelable) e.preventDefault();
      const m = two(t);
      pinch = { spread: m.spread, zoom, ...pointAt(m.x, m.y) };
      el.style.willChange = "transform";
    };
    const onMove = (e: TouchEvent) => {
      if (tap && Math.hypot(e.touches[0]!.clientX - tap.x, e.touches[0]!.clientY - tap.y) > 10) tap.moved = true;
      if (!pinch || e.touches.length !== 2) return;
      if (e.cancelable) e.preventDefault();
      const m = two(e.touches);
      applySoon((pinch.zoom * m.spread) / pinch.spread, pinch.x, pinch.y, m.x, m.y);
    };
    const onEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) endPinch();
      const t = tap;
      tap = null;
      if (!t || t.moved || e.touches.length || e.timeStamp - t.at > TAP_MS) {
        if (t) last = null;
        return;
      }
      if (skipTap?.current?.(t.x)) {
        last = null;
        return;
      }
      if (last && t.at - last.at < TAP_MS && Math.hypot(t.x - last.x, t.y - last.y) < TAP_SLOP) {
        last = null;
        if (e.cancelable) e.preventDefault();
        const p = pointAt(t.x, t.y);
        apply(zoom > 1 ? 1 : TAP_ZOOM, p.x, p.y, t.x, t.y);
        setSettled(zoom);
      } else last = { x: t.x, y: t.y, at: e.timeStamp };
    };
    const onCancel = () => {
      tap = last = null;
      endPinch();
    };

    // Turning the phone starts over, fitted; pages loading in only change the room needed.
    let width = box.clientWidth;
    const resized = new ResizeObserver(() => {
      if (box.clientWidth !== width && zoom !== 1) {
        pinch = null;
        const r = box.getBoundingClientRect();
        const p = pointAt(r.left, r.top);
        apply(1, p.x, p.y, r.left, r.top);
        setSettled(1);
      } else room();
      width = box.clientWidth;
    });
    if (controlRef)
      controlRef.current = {
        zoom: () => zoom,
        set: (to, x, y) => {
          pinch = null;
          tap = last = null;
          const r = box.getBoundingClientRect();
          apply(to, x, y, r.left, r.top);
          clearTimeout(settle);
          setSettled(zoom);
        },
      };
    resized.observe(box);
    resized.observe(el);
    el.addEventListener("touchstart", onStart, { passive: false });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd, { passive: false });
    el.addEventListener("touchcancel", onCancel);
    return () => {
      if (controlRef) controlRef.current = null;
      cancelAnimationFrame(frame);
      clearTimeout(settle);
      resized.disconnect();
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onCancel);
      el.style.transform = el.style.marginBottom = el.style.willChange = "";
      setSettled(1);
    };
  }, [scroller, content, on, skipTap, controlRef]);
  return settled;
}
