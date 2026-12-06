"use client";

import { getStroke } from "perfect-freehand";
import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { POINT, type Stroke } from "@/lib/annotations";

/*
 * Handwriting on songsheets in presentation mode: a see-through canvas over each page (InkLayer) and
 * the tool island at the left (ToolIsland). Only an Apple Pencil or other active pen draws; a mouse or a
 * finger never does: it scrolls and pinches, and a two-finger tap undoes the last
 * stroke (useTwoFingerTap). The canvas multiplies over the
 * page, so a highlighter tints the words under it without hiding them.
 */

/** Strokes are worked out in units of a thousandth of the page's width. */
const UNIT = 1000;
/** Larger ink canvases than this run iPads out of canvas memory (there's one per page near the screen). */
const MAX_PIXELS = 6_000_000;

export type InkSettings = {
  tool: "pen" | "hl" | "er";
  pen: { c: string; w: number };
  hl: { c: string; o: number };
  er: { w: number };
};

const PEN_COLOURS: [string, string][] = [
  ["#1a1a1a", "Black"],
  ["#d92d20", "Red"],
  ["#1f5fd1", "Blue"],
  ["#138a43", "Green"],
  ["#e8730c", "Orange"],
  ["#7a3fd1", "Purple"],
];
const HL_COLOURS: [string, string][] = [
  ["#ffe23d", "Yellow"],
  ["#7ce07c", "Green"],
  ["#ff8ad8", "Pink"],
  ["#6fc9ff", "Blue"],
  ["#ffb04d", "Orange"],
];
/** Slider ranges, in thousandths of the page's width. */
const PEN_SIZES = { min: 1, max: 12, step: 0.5 };
const ERASER_SIZES = { min: 6, max: 80, step: 2 };
const HL_SIZE = 22;

const SETTINGS_KEY = "presentation-ink";
export function readInkSettings(): InkSettings {
  const base: InkSettings = { tool: "pen", pen: { c: PEN_COLOURS[0]![0], w: 3 }, hl: { c: HL_COLOURS[0]![0], o: 0.4 }, er: { w: 24 } };
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "null") as Partial<InkSettings> | null;
    return saved ? { tool: saved.tool ?? base.tool, pen: { ...base.pen, ...saved.pen }, hl: { ...base.hl, ...saved.hl }, er: { ...base.er, ...saved.er } } : base;
  } catch {
    return base;
  }
}
export function writeInkSettings(s: InkSettings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // Not remembered, then.
  }
}

// ---- Drawing -------------------------------------------------------------------------------------

function outline(s: Stroke): number[][] {
  const pts: number[][] = [];
  for (let i = 0; i < s.p.length; i += POINT) pts.push([s.p[i]! * UNIT, s.p[i + 1]! * UNIT, s.p[i + 2]!]);
  const size = s.w * UNIT;
  // Every tool draws an even line: how hard the pen presses makes no difference (7 Dec 2026, at the owner's request).
  return getStroke(pts, { size, thinning: 0, smoothing: 0.5, streamline: 0.45, simulatePressure: false, last: true });
}

function toPath(pts: number[][]): Path2D {
  const path = new Path2D();
  if (!pts.length) return path;
  path.moveTo(pts[0]![0]!, pts[0]![1]!);
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i]!;
    const [x1, y1] = pts[(i + 1) % pts.length]!;
    path.quadraticCurveTo(x0!, y0!, (x0! + x1!) / 2, (y0! + y1!) / 2);
  }
  path.closePath();
  return path;
}

const paths = new WeakMap<Stroke, Path2D>();
const pathOf = (s: Stroke) => {
  let p = paths.get(s);
  if (!p) paths.set(s, (p = toPath(outline(s))));
  return p;
};

/** A canvas's 2D context, asking for low-latency drawing (straight to the screen where the browser can). */
const ctxOf = (c: HTMLCanvasElement | null) => c?.getContext("2d", { desynchronized: true }) ?? null;

function fillStroke(ctx: CanvasRenderingContext2D, s: Stroke, path: Path2D) {
  ctx.globalCompositeOperation = s.t === "er" ? "destination-out" : "source-over";
  ctx.globalAlpha = s.t === "hl" ? s.o : 1;
  ctx.fillStyle = s.t === "er" ? "#000" : s.c;
  ctx.fill(path);
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
}

/** Draw every stroke afresh (opening a page, undo, a new size). */
function paint(ctx: CanvasRenderingContext2D, strokes: Stroke[]) {
  const { width, height } = ctx.canvas;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const k = width / UNIT;
  ctx.setTransform(k, 0, 0, k, 0, 0);
  for (const s of strokes) fillStroke(ctx, s, pathOf(s));
}

/** The outline's bounds, in canvas pixels, with a little room. */
function boundsOf(pts: number[][], k: number) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of pts) {
    if (x! < x0) x0 = x!;
    if (y! < y0) y0 = y!;
    if (x! > x1) x1 = x!;
    if (y! > y1) y1 = y!;
  }
  return { x: Math.floor(x0 * k) - 2, y: Math.floor(y0 * k) - 2, w: Math.ceil((x1 - x0) * k) + 4, h: Math.ceil((y1 - y0) * k) + 4 };
}

/** A stroke being drawn with the current settings. */
function newStroke(s: InkSettings): Stroke {
  if (s.tool === "pen") return { t: "pen", c: s.pen.c, w: s.pen.w / UNIT, p: [] };
  if (s.tool === "hl") return { t: "hl", c: s.hl.c, w: HL_SIZE / UNIT, o: s.hl.o, p: [] };
  return { t: "er", w: s.er.w / UNIT, p: [] };
}

// What last touched the screen (shared by every page).
let lastPointer = "";
/** Chrome and Edge send pen moves sooner as pointerrawupdate; elsewhere pointermove. */
const MOVE = typeof window !== "undefined" && "onpointerrawupdate" in window ? "pointerrawupdate" : "pointermove";

type InkProps = {
  /** Which page of which songsheet (and what it is now): a new one is a different layer. */
  id: string;
  strokes: Stroke[];
  settings: InkSettings;
  active: boolean;
  zoom?: number;
  onStroke: (s: Stroke) => void;
};

/**
 * The ink over one page. `active`: annotating, so it takes the pen (never a finger).
 * `zoom`: how far the page is magnified, so the ink is drawn finer to match.
 *
 * Kept quick: what's been drawn sits on one canvas, redrawn only when it has to be (a stroke
 * finished is added to it straight away, not redrawn with the rest); the stroke being drawn is on a
 * second canvas over it, where only the patch it covers is cleared each frame, and runs a little
 * ahead to where the pen is going (predicted points, not saved). An eraser rubs the first canvas out
 * as it goes. A page only re-renders when its own strokes, the tools or the zoom change.
 */
export const InkLayer = memo(
  InkLayerInner,
  (a, b) => a.id === b.id && a.strokes === b.strokes && a.settings === b.settings && a.active === b.active && a.zoom === b.zoom,
);

function InkLayerInner({ strokes, settings, active, zoom = 1, onStroke }: InkProps) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const liveCanvas = useRef<HTMLCanvasElement>(null);
  // Only pages near the screen get a canvas: one for every page would run iPads out of memory.
  const [near, setNear] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const live = useRef<{ id: number; stroke: Stroke } | null>(null);
  /** What the first canvas shows now, so a stroke just added there isn't drawn all over again. */
  const painted = useRef<Stroke[] | null>(null);
  const frame = useRef(0);
  const latest = useRef({ strokes, settings, active, onStroke });
  useLayoutEffect(() => {
    latest.current = { strokes, settings, active, onStroke };
  });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const seen = new IntersectionObserver((e) => setNear(e[e.length - 1]!.isIntersecting), { rootMargin: "100% 0px" });
    const sized = new ResizeObserver(([e]) => setSize({ w: e!.contentRect.width, h: e!.contentRect.height }));
    seen.observe(el);
    sized.observe(el);
    return () => {
      seen.disconnect();
      sized.disconnect();
    };
  }, []);

  const shown = near && (strokes.length > 0 || active);
  const scale = size.w ? Math.min(Math.min(window.devicePixelRatio || 1, 3) * Math.min(zoom, 2), Math.sqrt(MAX_PIXELS / (size.w * size.h || 1))) : 1;
  const pxW = Math.round(size.w * scale);
  const pxH = Math.round(size.h * scale);

  // A new canvas size (or a canvas just made): everything again.
  useLayoutEffect(() => {
    const ctx = ctxOf(canvas.current);
    if (!ctx) return;
    paint(ctx, strokes);
    painted.current = strokes;
    // Only for a new canvas; the strokes have their own effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, pxW, pxH]);
  // The strokes changed: nothing to do if they're what's already showing (the one just finished).
  useLayoutEffect(() => {
    const ctx = ctxOf(canvas.current);
    if (!ctx) return;
    const was = painted.current;
    if (was && was.length === strokes.length && strokes.every((s, i) => s === was[i])) return;
    paint(ctx, strokes);
    painted.current = strokes;
  }, [strokes]);

  // Only a pen draws; a finger scrolls. A pen's touch events are stopped here, so the page
  // neither scrolls nor pinch-zooms under it.
  useEffect(() => {
    const el = box.current;
    if (!el || !shown || !active) return;
    // Dragged off the page: kept just past its edge.
    const at = (v: number) => Math.round(Math.min(5, Math.max(-0.5, v)) * 1e4) / 1e4;
    // Pressure isn't used: every point is kept at the same 0.5.
    const point = (e: PointerEvent, rect: DOMRect, into: number[]) => into.push(at((e.clientX - rect.left) / rect.width), at((e.clientY - rect.top) / rect.width), 0.5);
    /** Where the pen's heading (not saved): drawn on the end of the live stroke so it keeps up with the pen. */
    let ahead: number[] = [];
    /** The patch of the live canvas drawn on last frame. */
    let dirty: { x: number; y: number; w: number; h: number } | null = null;

    const drawLive = () => {
      const l = live.current;
      const lc = ctxOf(liveCanvas.current);
      const cc = ctxOf(canvas.current);
      if (!lc || !cc) return;
      lc.setTransform(1, 0, 0, 1, 0, 0);
      if (dirty) lc.clearRect(dirty.x, dirty.y, dirty.w, dirty.h);
      dirty = null;
      if (!l) return;
      const k = lc.canvas.width / UNIT;
      const stroke = ahead.length ? { ...l.stroke, p: [...l.stroke.p, ...ahead] } : l.stroke;
      const pts = outline(stroke);
      if (!pts.length) return;
      const path = toPath(pts);
      if (l.stroke.t === "er") {
        // Rubbing out the same place twice does no harm: straight onto what's been drawn.
        cc.setTransform(k, 0, 0, k, 0, 0);
        fillStroke(cc, l.stroke, ahead.length ? toPath(outline(l.stroke)) : path);
        return;
      }
      lc.setTransform(k, 0, 0, k, 0, 0);
      fillStroke(lc, l.stroke, path);
      dirty = boundsOf(pts, k);
    };
    const redraw = () => {
      if (frame.current) return;
      frame.current = requestAnimationFrame(() => {
        frame.current = 0;
        drawLive();
      });
    };

    const down = (e: PointerEvent) => {
      lastPointer = e.pointerType;
      if (e.pointerType !== "pen" || e.button > 0 || live.current) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      const stroke = newStroke(latest.current.settings);
      point(e, el.getBoundingClientRect(), stroke.p);
      live.current = { id: e.pointerId, stroke };
      ahead = [];
      redraw();
    };
    const move = (e: PointerEvent) => {
      const l = live.current;
      if (!l || l.id !== e.pointerId) return;
      const rect = el.getBoundingClientRect();
      // Every point the pen passed through since the last event, for a smooth line.
      for (const c of e.getCoalescedEvents?.() ?? [e]) point(c, rect, l.stroke.p);
      ahead = [];
      for (const c of e.getPredictedEvents?.() ?? []) point(c, rect, ahead);
      redraw();
    };
    const up = (e: PointerEvent) => {
      const l = live.current;
      if (!l || l.id !== e.pointerId) return;
      live.current = null;
      ahead = [];
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      drawLive(); // clears the live canvas
      if (e.type === "pointercancel" && e.pointerType === "touch") return;
      // Onto the first canvas now, without waiting to redraw it all.
      const cc = ctxOf(canvas.current);
      if (cc) {
        const k = cc.canvas.width / UNIT;
        cc.setTransform(k, 0, 0, k, 0, 0);
        fillStroke(cc, l.stroke, pathOf(l.stroke));
        painted.current = [...(painted.current ?? latest.current.strokes), l.stroke];
      }
      latest.current.onStroke(l.stroke);
    };
    const touch = (e: TouchEvent) => {
      // iPadOS says which touches are a Pencil; elsewhere the pointer event just before says so.
      const kinds = Array.from(e.changedTouches).map((t) => (t as Touch & { touchType?: string }).touchType);
      if (kinds.includes("direct") || !(kinds.includes("stylus") || lastPointer === "pen")) return;
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener(MOVE, move as EventListener);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("touchstart", touch, { passive: false });
    el.addEventListener("touchmove", touch, { passive: false });
    el.addEventListener("touchend", touch, { passive: false });
    return () => {
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      live.current = null;
      el.removeEventListener("pointerdown", down);
      el.removeEventListener(MOVE, move as EventListener);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("touchstart", touch);
      el.removeEventListener("touchmove", touch);
      el.removeEventListener("touchend", touch);
    };
  }, [shown, active]);

  return (
    <div
      ref={box}
      aria-hidden
      style={{ touchAction: active ? "pan-x pan-y" : undefined }}
      className={`absolute inset-0 select-none [-webkit-touch-callout:none] ${active ? "" : "pointer-events-none"}`}
    >
      {shown && pxW > 0 && (
        <>
          <canvas ref={canvas} width={pxW} height={pxH} className="absolute inset-0 h-full w-full mix-blend-multiply" />
          {/* The stroke being drawn (only while writing). */}
          {active && <canvas ref={liveCanvas} width={pxW} height={pxH} className="absolute inset-0 h-full w-full mix-blend-multiply" />}
        </>
      )}
    </div>
  );
}

// ---- The tool island -----------------------------------------------------------------------------

const icon = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

/**
 * A floating column of tools at the left of the songsheets, like Procreate's: pen, highlighter and
 * eraser (tap the chosen one again for its size, colour or opacity), and undo and redo. `status`: how
 * the autosave is going.
 */
export function ToolIsland({
  settings,
  onSettings,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  status,
  phone,
}: {
  settings: InkSettings;
  onSettings: (s: InkSettings) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  status: "saved" | "saving" | "failed";
  phone: boolean;
}) {
  const [open, setOpen] = useState<InkSettings["tool"] | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(null);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Closes the options, not presentation mode.
      e.stopPropagation();
      e.preventDefault();
      setOpen(null);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc, true);
    };
  }, [open]);

  const pick = (tool: InkSettings["tool"]) => {
    if (settings.tool === tool) return setOpen(open === tool ? null : tool);
    onSettings({ ...settings, tool });
    setOpen(null);
  };
  const button = "flex size-10 items-center justify-center rounded-xl transition-colors disabled:opacity-30";
  const tools: { tool: InkSettings["tool"]; label: string; svg: React.ReactNode }[] = [
    {
      tool: "pen",
      label: "Pen",
      svg: (
        <svg {...icon}>
          <path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      ),
    },
    {
      tool: "hl",
      label: "Highlighter",
      svg: (
        <svg {...icon}>
          <path d="m9 11-6 6v3h9l3-3M22 12l-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" />
        </svg>
      ),
    },
    {
      tool: "er",
      label: "Eraser",
      svg: (
        <svg {...icon}>
          {/* One closed outline (rounded corners, no loose ends), the band across it, and the line it sits on. */}
          <path d="M21 21H8a2 2 0 0 1-1.42-.587l-3.994-3.999a2 2 0 0 1 0-2.828l10-10a2 2 0 0 1 2.829 0l5.999 6a2 2 0 0 1 0 2.828L12.834 21" />
          <path d="m5.082 11.09 8.828 8.828" />
        </svg>
      ),
    },
  ];

  return (
    <div
      ref={ref}
      className={`absolute left-3 z-40 flex flex-col items-start gap-2 ${phone ? "top-3" : "top-1/2 -translate-y-1/2"}`}
    >
      <div role="toolbar" aria-label="Annotation tools" aria-orientation="vertical" className="relative flex flex-col items-center gap-1 rounded-2xl border border-border bg-surface/95 p-1.5 shadow-lg backdrop-blur">
        {tools.map((t) => {
          const on = settings.tool === t.tool;
          return (
            <button
              key={t.tool}
              type="button"
              aria-pressed={on}
              aria-expanded={on ? open === t.tool : undefined}
              aria-label={on ? `${t.label}: options` : t.label}
              title={on ? `${t.label} (tap again for options)` : t.label}
              onClick={() => pick(t.tool)}
              className={`${button} relative ${on ? "bg-accent text-accent-foreground" : "text-muted hover:bg-background hover:text-foreground"}`}
            >
              {t.svg}
              {/* The pen's and highlighter's colour, in a dot at the corner. */}
              {t.tool !== "er" && (
                <span
                  aria-hidden
                  style={{ background: t.tool === "pen" ? settings.pen.c : settings.hl.c }}
                  className="absolute bottom-1 right-1 size-2 rounded-full"
                />
              )}
            </button>
          );
        })}
        <div aria-hidden className="my-0.5 h-px w-6 bg-border" />
        <button type="button" aria-label="Undo" title="Undo" disabled={!canUndo} onClick={onUndo} className={`${button} text-muted enabled:hover:bg-background enabled:hover:text-foreground`}>
          <svg {...icon}>
            <path d="M9 14 4 9l5-5" />
            <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
          </svg>
        </button>
        <button type="button" aria-label="Redo" title="Redo" disabled={!canRedo} onClick={onRedo} className={`${button} text-muted enabled:hover:bg-background enabled:hover:text-foreground`}>
          <svg {...icon}>
            <path d="m15 14 5-5-5-5" />
            <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
          </svg>
        </button>

        {open && <Options settings={settings} onSettings={onSettings} />}
      </div>
      {status !== "saved" && (
        <p role="status" className={`rounded-lg border border-border bg-surface/95 px-2 py-1 text-[11px] shadow-sm ${status === "failed" ? "text-danger" : "text-muted"}`}>
          {status === "failed" ? "Not saved, retrying" : "Saving…"}
        </p>
      )}
    </div>
  );
}

/** The chosen tool's options, to the right of the island. */
function Options({ settings, onSettings }: { settings: InkSettings; onSettings: (s: InkSettings) => void }) {
  const { tool } = settings;
  const title = tool === "pen" ? "Pen" : tool === "hl" ? "Highlighter" : "Eraser";
  const colours = tool === "pen" ? PEN_COLOURS : tool === "hl" ? HL_COLOURS : [];
  const colour = tool === "pen" ? settings.pen.c : settings.hl.c;
  const setColour = (c: string) => onSettings(tool === "pen" ? { ...settings, pen: { ...settings.pen, c } } : { ...settings, hl: { ...settings.hl, c } });
  const range = "h-1.5 w-full cursor-pointer accent-accent";
  // What a stroke looks like, at the page's size on a ~400px-wide screen.
  const preview = tool === "pen" ? settings.pen.w * 0.6 + 1 : tool === "er" ? settings.er.w * 0.4 : HL_SIZE * 0.4;
  return (
    <div role="group" aria-label={`${title} options`} className="absolute left-full top-0 ml-2 w-56 space-y-3 rounded-2xl border border-border bg-surface p-3 shadow-lg">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium">{title}</p>
        <span aria-hidden className="flex size-10 items-center justify-center rounded-lg bg-white">
          <span
            style={{
              width: Math.max(2, preview),
              height: Math.max(2, preview),
              background: tool === "er" ? "transparent" : colour,
              opacity: tool === "hl" ? settings.hl.o : 1,
            }}
            className={`block rounded-full ${tool === "er" ? "border border-dashed border-muted" : ""}`}
          />
        </span>
      </div>
      {tool === "pen" && (
        <label className="block space-y-1 text-xs text-muted">
          Thickness
          <input
            type="range"
            min={PEN_SIZES.min}
            max={PEN_SIZES.max}
            step={PEN_SIZES.step}
            value={settings.pen.w}
            onChange={(e) => onSettings({ ...settings, pen: { ...settings.pen, w: Number(e.target.value) } })}
            className={range}
          />
        </label>
      )}
      {tool === "hl" && (
        <label className="block space-y-1 text-xs text-muted">
          Opacity ({Math.round(settings.hl.o * 100)}%)
          <input
            type="range"
            min={0.1}
            max={0.8}
            step={0.05}
            value={settings.hl.o}
            onChange={(e) => onSettings({ ...settings, hl: { ...settings.hl, o: Number(e.target.value) } })}
            className={range}
          />
        </label>
      )}
      {tool === "er" && (
        <label className="block space-y-1 text-xs text-muted">
          Thickness
          <input
            type="range"
            min={ERASER_SIZES.min}
            max={ERASER_SIZES.max}
            step={ERASER_SIZES.step}
            value={settings.er.w}
            onChange={(e) => onSettings({ ...settings, er: { w: Number(e.target.value) } })}
            className={range}
          />
        </label>
      )}
      {colours.length > 0 && (
        <div role="radiogroup" aria-label="Colour" className="flex flex-wrap gap-2">
          {colours.map(([c, name]) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={c === colour}
              aria-label={name}
              title={name}
              onClick={() => setColour(c)}
              style={{ background: c }}
              className={`size-7 rounded-full ring-offset-2 ring-offset-surface ${c === colour ? "ring-2 ring-foreground" : "ring-1 ring-border"}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * A quick tap with two fingers at once on `el` (not a pinch, not a pen) calls `onTap`: presentation
 * mode's undo while writing on the songsheets.
 */
export function useTwoFingerTap(el: React.RefObject<HTMLElement | null>, on: boolean, onTap: () => void) {
  const tap = useRef(onTap);
  useLayoutEffect(() => {
    tap.current = onTap;
  });
  useEffect(() => {
    const box = el.current;
    if (!on || !box) return;
    /** Both fingers down within this of each other, and up again within TAP_MS of the first. */
    const TOGETHER_MS = 200;
    const TAP_MS = 400;
    const SLOP = 15;
    let gesture: { at: number; most: number; ok: boolean; from: Map<number, { x: number; y: number }> } | null = null;
    const isPen = (t: Touch) => (t as Touch & { touchType?: string }).touchType === "stylus";
    const start = (e: TouchEvent) => {
      if (!gesture) gesture = { at: e.timeStamp, most: 0, ok: true, from: new Map() };
      const g = gesture;
      for (const t of Array.from(e.changedTouches)) {
        if (isPen(t)) g.ok = false;
        g.from.set(t.identifier, { x: t.clientX, y: t.clientY });
      }
      g.most = Math.max(g.most, e.touches.length);
      if (g.most > 2 || e.timeStamp - g.at > TOGETHER_MS) g.ok = false;
    };
    const move = (e: TouchEvent) => {
      const g = gesture;
      if (!g) return;
      for (const t of Array.from(e.changedTouches)) {
        const from = g.from.get(t.identifier);
        if (from && Math.hypot(t.clientX - from.x, t.clientY - from.y) > SLOP) g.ok = false;
      }
    };
    const end = (e: TouchEvent) => {
      const g = gesture;
      if (!g || e.touches.length) return;
      gesture = null;
      if (g.ok && g.most === 2 && e.timeStamp - g.at < TAP_MS) tap.current();
    };
    const cancel = () => {
      gesture = null;
    };
    box.addEventListener("touchstart", start, { passive: true });
    box.addEventListener("touchmove", move, { passive: true });
    box.addEventListener("touchend", end, { passive: true });
    box.addEventListener("touchcancel", cancel);
    return () => {
      box.removeEventListener("touchstart", start);
      box.removeEventListener("touchmove", move);
      box.removeEventListener("touchend", end);
      box.removeEventListener("touchcancel", cancel);
    };
  }, [el, on]);
}
