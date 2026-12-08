import { isSecondary, keyUp, majorKey, transposeChordLines, type PlanItem, type PlanSection, type SheetContent } from "@/lib/session-plan";

/**
 * A person's own capo on a session's songs ("Add capo" in a session's ⋮; table session_capos). Only
 * presentation mode uses it, and only for them: a capo of +3 shows the song's songsheets 3 semitones
 * lower (the shapes played with a capo on the 3rd fret); -2 shows them 2 semitones higher.
 *
 * Keyed by the song's item id; a secondary song goes with its main song's.
 */
export type Capos = Record<string, number>;

export const CAPO_MAX = 11;

/** Whole numbers from -11 to 11, never 0 (no entry: no capo). Anything else is dropped. */
export function cleanCapos(raw: unknown): Capos {
  const out: Capos = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [id, n] of Object.entries(raw as Record<string, unknown>)) {
    if (id.length > 64 || typeof n !== "number" || !Number.isInteger(n) || n === 0 || Math.abs(n) > CAPO_MAX) continue;
    out[id] = n;
  }
  return out;
}

/** "+3", "-6"; null for none. */
export const capoLabel = (n: number | null | undefined) => (n ? `${n > 0 ? "+" : "−"}${Math.abs(n)}` : null);

/** Every song item's capo, a secondary song taking its main song's. */
export function capoBySong(plan: PlanSection[], capos: Capos): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of plan) {
    let main = 0;
    s.items.forEach((item, i) => {
      if (item.kind !== "song") return;
      if (!isSecondary(s.items, i)) main = capos[item.id] ?? 0;
      if (main) out.set(item.id, main);
    });
  }
  return out;
}

/** The key a capo of `n` shows a song in `key` as: n semitones down. */
export const shapeKey = (key: string | null | undefined, n: number) => (n ? keyUp(key, -n) : majorKey(key));

/**
 * A customised songsheet with a capo of `n`: its keys and chords n semitones down (its lyrics as they
 * are). Chords whose key isn't known are moved from C, which spells them as well as anything.
 */
export function capoCustomSheet(item: PlanItem, second: PlanItem | null, sheet: SheetContent, n: number) {
  if (!n) return { item, second, sheet };
  const down = (key: string | null) => (key ? (shapeKey(key, n) ?? key) : key);
  return {
    item: { ...item, key: down(item.key), transpose_to: down(item.transpose_to) },
    second: second && { ...second, key: down(second.key), transpose_to: down(second.transpose_to) },
    sheet: {
      ...sheet,
      chords: sheet.chords.map((p) => {
        const from = majorKey(p.key ?? null) ?? majorKey((p.from === "secondary" ? second : item)?.key ?? null) ?? "C";
        const to = shapeKey(from, n)!;
        return { ...p, key: p.key ? to : p.key, lines: transposeChordLines(p.lines, from, to) };
      }),
    },
  };
}
