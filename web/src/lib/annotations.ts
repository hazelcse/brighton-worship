/**
 * Handwriting on songsheets in presentation mode (see supabase/migrations/…_session_annotations.sql).
 * Each person's own; one entry per songsheet, with one list of strokes per page.
 *
 * Positions are fractions of the page's width (y too, so a page's shape doesn't matter), so the ink
 * lines up at any size or zoom. `w` is also a fraction of the page's width.
 */

export type Stroke =
  /** Pen: a solid line, thicker the harder it's pressed. */
  | { t: "pen"; c: string; w: number; p: number[] }
  /** Highlighter: an even, see-through band (`o`: 0–1), multiplied over the page so text shows through. */
  | { t: "hl"; c: string; w: number; o: number; p: number[] }
  /** Eraser: rubs out what was drawn before it. */
  | { t: "er"; w: number; p: number[] };

/** `p`: x, y, pressure (0–1), x, y, pressure, … */
export const POINT = 3;

export type SheetInk = { fingerprint: string; pages: Stroke[][] };

/** What's kept for one songsheet, at most (JSON characters). */
export const INK_MAX_CHARS = 1_500_000;
const MAX_PAGES = 60;
const MAX_STROKES = 5000;
const MAX_POINTS = 20_000;
const COLOUR = /^#[0-9a-f]{6}$/i;
const num = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;

/** `pages` if it's well-formed ink, else null. */
export function cleanInk(pages: unknown): Stroke[][] | null {
  if (!Array.isArray(pages) || pages.length > MAX_PAGES) return null;
  const out: Stroke[][] = [];
  for (const page of pages) {
    if (!Array.isArray(page) || page.length > MAX_STROKES) return null;
    const strokes: Stroke[] = [];
    for (const s of page as Record<string, unknown>[]) {
      if (!s || typeof s !== "object") return null;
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
