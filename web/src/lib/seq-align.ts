import type { PlanSection, SeqStep } from "@/lib/session-plan";

/** Everything a step says (its id aside): two steps with the same are the same step to the reader. */
const sig = (s: SeqStep) =>
  JSON.stringify([s.before ?? "", s.name, s.free ?? false, s.repeat, s.tags, s.comment ?? "", s.parts ?? [], s.loose ?? null]);

/**
 * `after` with its steps' ids lined up with `before`'s, for comparing the two (Show changes, the
 * copied changes, the band's notice). Steps keep an id while they're edited, but one deleted and
 * typed back in gets a new one, so comparing ids alone shows "|| Intro | V ||" taken out and put back
 * in when nothing reads any differently. So: the longest run of steps that read exactly the same, in
 * order, are paired first; then what's left is paired by id (a step changed where it is). A step
 * paired takes its old one's id; one that isn't keeps its own, made unique if an old step has it.
 */
export function alignStepIds(before: SeqStep[], after: SeqStep[]): SeqStep[] {
  const n = before.length;
  const m = after.length;
  if (!n || !m) return after;
  const a = before.map(sig);
  const b = after.map(sig);
  // Longest common subsequence by what the steps say: lcs[i][j] for before[i..], after[j..].
  const lcs = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  const pair = new Array<number | undefined>(m);
  const used = new Set<number>();
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (a[i] === b[j]) {
      pair[j] = i;
      used.add(i);
      i++;
      j++;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) i++;
    else j++;
  }
  // The rest by id: the same step, changed.
  const leftover = new Map<string, number>();
  before.forEach((s, i) => !used.has(i) && leftover.set(s.id, i));
  after.forEach((s, j) => {
    if (pair[j] !== undefined) return;
    const i = leftover.get(s.id);
    if (i === undefined) return;
    pair[j] = i;
    leftover.delete(s.id);
  });
  const oldIds = new Set(before.map((s) => s.id));
  return after.map((s, j) => {
    const i = pair[j];
    if (i !== undefined) return before[i].id === s.id ? s : { ...s, id: before[i].id };
    return oldIds.has(s.id) ? { ...s, id: `${s.id}~new` } : s;
  });
}

/** `after` with each song's sequence lined up with the same song's in `before` (alignStepIds), to compare plans. */
export function alignPlanSteps(before: PlanSection[], after: PlanSection[]): PlanSection[] {
  const old = new Map(before.flatMap((s) => s.items).map((i) => [i.id, i]));
  return after.map((sec) => ({
    ...sec,
    items: sec.items.map((i) => {
      const was = old.get(i.id);
      return was?.sequence && i.sequence ? { ...i, sequence: alignStepIds(was.sequence, i.sequence) } : i;
    }),
  }));
}
