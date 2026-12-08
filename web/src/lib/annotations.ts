/**
 * Handwriting on songsheets in presentation mode (see supabase/migrations/…_session_annotations.sql).
 * Each person's own; one entry per songsheet, with one list of marks (strokes and text boxes) per page.
 *
 * Positions are fractions of the page's width (y too, so a page's shape doesn't matter), so the ink
 * lines up at any size or zoom. `w` is also a fraction of the page's width.
 */

export type Stroke =
  /** Pen: a solid, even line (pressure is not used). */
  | { t: "pen"; c: string; w: number; p: number[] }
  /** Highlighter: an even, see-through band (`o`: 0–1), multiplied over the page so text shows through. */
  | { t: "hl"; c: string; w: number; o: number; p: number[] }
  /** Eraser: rubs out what was drawn before it. */
  | { t: "er"; w: number; p: number[] };

/** `p`: x, y, pressure (0–1), x, y, pressure, … */
export const POINT = 3;

/**
 * A text box: kept as its own object (never drawn into the ink), so it can be moved, edited or deleted
 * any time later. `x`, `y`: its top left corner; `s`: the text's size, as a fraction of the page's
 * width; `w`: the box's width, once resized (the text wraps inside it; until then it fits the text);
 * `v`: the text. The eraser doesn't touch it.
 */
export type TextBox = { t: "tx"; id: string; x: number; y: number; s: number; c: string; v: string; w?: number };

/** What's on a page: strokes in the order drawn, and text boxes. */
export type Mark = Stroke | TextBox;
export const isText = (m: Mark): m is TextBox => m.t === "tx";

export type SheetInk = { fingerprint: string; pages: Mark[][] };

/** What's kept for one songsheet, at most (JSON characters). */
export const INK_MAX_CHARS = 1_500_000;
const MAX_PAGES = 60;
const MAX_STROKES = 5000;
const MAX_POINTS = 20_000;
const MAX_TEXT = 2000;
const TEXT_ID = /^[a-z0-9-]{1,40}$/i;
const COLOUR = /^#[0-9a-f]{6}$/i;
const num = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;

/** `pages` if it's well-formed ink, else null. */
export function cleanInk(pages: unknown): Mark[][] | null {
  if (!Array.isArray(pages) || pages.length > MAX_PAGES) return null;
  const out: Mark[][] = [];
  for (const page of pages) {
    if (!Array.isArray(page) || page.length > MAX_STROKES) return null;
    const strokes: Mark[] = [];
    for (const s of page as Record<string, unknown>[]) {
      if (!s || typeof s !== "object") return null;
      if (s.t === "tx") {
        const { id, x, y, s: size, c, v, w } = s;
        if (typeof id !== "string" || !TEXT_ID.test(id) || !num(x, 0, 1) || !num(y, 0, 10) || !num(size, 0.005, 0.2)) return null;
        if (typeof c !== "string" || !COLOUR.test(c) || typeof v !== "string" || v.length > MAX_TEXT) return null;
        if (w !== undefined && !num(w, 0.01, 1)) return null;
        strokes.push({ t: "tx", id, x: x as number, y: y as number, s: size as number, c, v, ...(w === undefined ? {} : { w: w as number }) });
        continue;
      }
      const p = s.p;
      if (!Array.isArray(p) || p.length % POINT || p.length > MAX_POINTS * POINT || !p.every((v) => num(v, -1, 10))) return null;
      if (!num(s.w, 0, 0.5)) return null;
      const w = s.w as number;
      if (s.t === "er") strokes.push({ t: "er", w, p: p as number[] });
      else if ((s.t === "pen" || s.t === "hl") && typeof s.c === "string" && COLOUR.test(s.c)) {
        if (s.t === "pen") strokes.push({ t: "pen", c: s.c, w, p: p as number[] });
        else if (num(s.o, 0.05, 1)) strokes.push({ t: "hl", c: s.c, w, o: s.o as number, p: p as number[] });
        else return null;
      } else return null;
    }
    out.push(strokes);
  }
  return out;
}
