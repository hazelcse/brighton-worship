import { chordsIn, MAJOR_KEYS } from "@/lib/session-plan";

/** Chord quality expected on each degree of a major scale (semitones above the tonic). */
const DIATONIC: Record<number, "major" | "minor" | "dim"> = { 0: "major", 2: "minor", 4: "minor", 5: "major", 7: "major", 9: "minor", 11: "dim" };
/** How much each degree says "this is the key": I, IV and V count most. */
const WEIGHT: Record<number, number> = { 0: 1.5, 2: 1, 4: 0.8, 5: 1.3, 7: 1.3, 9: 1, 11: 0.5 };

/**
 * The most likely major key of a chord chart (one of MAJOR_KEYS), or null when no chords are found.
 * Each key is scored by how many chords fit its scale (with the right quality), plus a bonus when
 * the first or last chord is its tonic; worship songs' borrowed bVII is tolerated.
 */
export function detectChordKey(text: string): { key: string | null; confidence: number; chords: number } {
  const chords = chordsIn(text.split("\n"));
  if (chords.length === 0) return { key: null, confidence: 0, chords: 0 };
  const scores = MAJOR_KEYS.map((_, tonic) => {
    let score = 0;
    for (const c of chords) {
      const deg = (c.pc - tonic + 12) % 12;
      const want = DIATONIC[deg];
      if (want && (c.quality === want || c.quality === "other")) score += WEIGHT[deg];
      else if (want) score += 0.2;
      else if (deg === 10 && c.quality === "major") score += 0.2;
      else score -= 0.6;
    }
    const first = chords[0];
    const last = chords[chords.length - 1];
    if (first.pc === tonic && first.quality !== "minor") score += 1.5;
    if (last.pc === tonic && last.quality !== "minor") score += 1;
    return score;
  });
  const order = scores.map((s, i) => [s, i] as const).sort((a, b) => b[0] - a[0]);
  const [best, second] = order;
  const gap = best[0] - (second?.[0] ?? 0);
  return { key: MAJOR_KEYS[best[1]], confidence: Math.max(0, Math.min(1, gap / 3)), chords: chords.length };
}
