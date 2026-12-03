/**
 * A session's extra slots besides its band: Youth Worship's pre-service and ministry time.
 * Shared by the server and the browser.
 *
 * They're filled after the roster is generated, from the musicians already serving that session
 * (never anyone else), so they're not extra services: the generator never sees them and they add
 * nothing to anyone's load. Who gets them is balanced on its own: by how many pre-service and
 * ministry time slots each person has had in the roster, not by how often they serve.
 *
 * Which sessions have them, and how many of each part, is the team's config (team-config.ts
 * `extras`). The picks are stored on the session (roster_sessions.extras):
 *   { "pre_service": [{ "part": "vocals", "member": "<id>" }, …], "ministry_time": […] }
 * A slot nobody could fill has member null.
 */

export type ExtraKind = "pre_service" | "ministry_time";
/** "vocals": a worship leader or vocalist. */
export type ExtraPart = "vocals" | "acoustic guitar" | "keys";

export const EXTRA_KINDS: readonly { value: ExtraKind; label: string }[] = [
  { value: "pre_service", label: "Pre-service" },
  { value: "ministry_time", label: "Ministry time" },
];
export const EXTRA_PARTS: readonly { value: ExtraPart; label: string; short: string }[] = [
  { value: "vocals", label: "Vocals (WL or vocalist)", short: "Vox" },
  { value: "acoustic guitar", label: "Acoustic Guitar", short: "AG" },
  { value: "keys", label: "Keys", short: "Keys" },
];
export const EXTRA_KIND_LABEL = Object.fromEntries(EXTRA_KINDS.map((k) => [k.value, k.label])) as Record<ExtraKind, string>;
export const EXTRA_PART_LABEL = Object.fromEntries(EXTRA_PARTS.map((p) => [p.value, p.label])) as Record<ExtraPart, string>;
export const EXTRA_PART_SHORT = Object.fromEntries(EXTRA_PARTS.map((p) => [p.value, p.short])) as Record<ExtraPart, string>;

/** How many of each part each extra slot needs, e.g. { pre_service: { vocals: 1, "acoustic guitar": 1 } }. */
export type ExtraSlots = Partial<Record<ExtraKind, Partial<Record<ExtraPart, number>>>>;
export type ExtraPick = { part: ExtraPart; member: string | null };
/** What's stored on a session (roster_sessions.extras). */
export type SessionExtras = Partial<Record<ExtraKind, ExtraPick[]>>;

const isKind = (v: unknown): v is ExtraKind => EXTRA_KINDS.some((k) => k.value === v);
const isPart = (v: unknown): v is ExtraPart => EXTRA_PARTS.some((p) => p.value === v);

/** Stored slot counts, checked: known kinds and parts, whole numbers 1 to 4. */
export function readExtraSlots(raw: unknown): ExtraSlots {
  const out: ExtraSlots = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [kind, parts] of Object.entries(raw as Record<string, unknown>)) {
    if (!isKind(kind) || !parts || typeof parts !== "object") continue;
    const c: Partial<Record<ExtraPart, number>> = {};
    for (const [part, n] of Object.entries(parts as Record<string, unknown>)) {
      const k = Number(n);
      if (isPart(part) && Number.isInteger(k) && k > 0 && k <= 4) c[part] = k;
    }
    if (Object.keys(c).length) out[kind] = c;
  }
  return out;
}

/** A session's stored picks, checked (anything unknown dropped). */
export function readSessionExtras(raw: unknown): SessionExtras {
  const out: SessionExtras = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [kind, picks] of Object.entries(raw as Record<string, unknown>)) {
    if (!isKind(kind) || !Array.isArray(picks)) continue;
    out[kind] = picks
      .filter((p): p is { part: ExtraPart; member: unknown } => Boolean(p) && typeof p === "object" && isPart((p as { part?: unknown }).part))
      .map((p) => ({ part: p.part, member: typeof p.member === "string" && p.member ? p.member : null }));
  }
  return out;
}

/** Whether any session has extra slots (so the roster shows their columns). */
export const hasExtras = (sessions: readonly { extras?: unknown }[]) =>
  sessions.some((s) => Object.values(readSessionExtras(s.extras)).some((picks) => (picks?.length ?? 0) > 0));

/** One person on the session's band: their part there, and everything they play on this team. */
export type BandMember = { member: string; role: string; skills: readonly string[] };

const SINGERS = ["worship leader", "vocalist"];
/** Parts that never take an extra slot: not musicians (adult mentor). */
const NOT_MUSICIANS = ["adult mentor"];

/**
 * Who in the band can take a part: first those on that part today (a singer for vocals, the AG
 * player for acoustic guitar); if nobody is, any other musician in the band who has the skill.
 */
export function candidatesFor(part: ExtraPart, band: readonly BandMember[]): string[] {
  const musicians = band.filter((b) => !NOT_MUSICIANS.includes(b.role));
  const onPart = (r: string) => (part === "vocals" ? SINGERS.includes(r) : r === part);
  const today = musicians.filter((b) => onPart(b.role)).map((b) => b.member);
  if (today.length) return today;
  const can = (b: BandMember) => (part === "vocals" ? b.skills.some((s) => SINGERS.includes(s)) : b.skills.includes(part));
  return musicians.filter(can).map((b) => b.member);
}

/** A stable shuffle for ties: the same session and person always come out in the same order. */
function tieBreak(sessionId: string, member: string): number {
  let h = 2166136261;
  for (const c of `${sessionId}|${member}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** A kind's slots in order, one entry per place, e.g. ["vocals", "acoustic guitar"]. */
const slotParts = (need: Partial<Record<ExtraPart, number>>): ExtraPart[] =>
  EXTRA_PARTS.flatMap(({ value }) => Array<ExtraPart>(need[value] ?? 0).fill(value));

export type ExtrasInput = {
  id: string;
  date: string;
  /** What this session needs (from the team's config for its kind); empty: no extra slots. */
  slots: ExtraSlots;
  band: readonly BandMember[];
  /** What's stored now. */
  current: SessionExtras;
};

/**
 * Fill every session's extra slots from its band.
 *
 * `keep`: picks still valid (the person is still in that band and can still take the part) stay,
 * and only the rest are picked again (after a hand edit, cover or swap). Otherwise every slot is
 * picked afresh (after generating).
 *
 * The vocals: one singer does both pre-service and ministry time that day where they can, so a
 * kind's vocals go to whoever has the other kind's vocals (kept or just picked). The lead can
 * still make them different by hand, and keep mode leaves that alone.
 *
 * Balancing: sessions are gone through in date order. For each slot, of the people who can take
 * it, the one with the fewest pre-service + ministry time slots so far in the roster wins
 * (someone already on the other extra slot that day counts as one more); then whoever had one
 * longest ago.
 */
export function pickExtras(sessions: readonly ExtrasInput[], keep: boolean): Map<string, SessionExtras> {
  const ordered = [...sessions].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const count = new Map<string, number>();
  const last = new Map<string, string>();
  const tally = (member: string, date: string) => {
    count.set(member, (count.get(member) ?? 0) + 1);
    if ((last.get(member) ?? "") < date) last.set(member, date);
  };

  // Kept picks, worked out first so the balancing counts them wherever they fall.
  const kept = new Map<string, Map<ExtraKind, (string | null)[]>>();
  for (const s of ordered) {
    const byKind = new Map<ExtraKind, (string | null)[]>();
    for (const { value: kind } of EXTRA_KINDS) {
      const need = s.slots[kind];
      if (!need) continue;
      const used = new Set<string>();
      const stored = s.current[kind] ?? [];
      const row: (string | null)[] = [];
      for (const { value: part } of EXTRA_PARTS) {
        const was = stored.filter((p) => p.part === part).map((p) => p.member);
        for (let i = 0; i < (need[part] ?? 0); i++) {
          const m = keep ? (was[i] ?? null) : null;
          const ok = m !== null && !used.has(m) && candidatesFor(part, s.band).includes(m);
          row.push(ok ? m : null);
          if (ok) {
            used.add(m);
            tally(m, s.date);
          }
        }
      }
      byKind.set(kind, row);
    }
    kept.set(s.id, byKind);
  }

  // One kind's vocals picks at a session so far: what's been filled, else what's kept.
  const vocalsOf = (s: ExtrasInput, kind: ExtraKind, filled: SessionExtras): (string | null)[] => {
    const done = filled[kind];
    if (done) return done.filter((p) => p.part === "vocals").map((p) => p.member);
    const row = kept.get(s.id)!.get(kind) ?? [];
    return slotParts(s.slots[kind] ?? {})
      .map((part, i) => (part === "vocals" ? row[i] : undefined))
      .filter((m): m is string | null => m !== undefined);
  };

  const out = new Map<string, SessionExtras>();
  for (const s of ordered) {
    const extras: SessionExtras = {};
    const today = new Set<string>(); // on some extra slot of this session already
    for (const row of kept.get(s.id)!.values()) for (const m of row) if (m) today.add(m);
    for (const { value: kind } of EXTRA_KINDS) {
      const need = s.slots[kind];
      if (!need) continue;
      const row = kept.get(s.id)!.get(kind)!;
      const used = new Set(row.filter((m): m is string => m !== null));
      const picks: ExtraPick[] = [];
      let i = 0;
      for (const { value: part } of EXTRA_PARTS) {
        for (let k = 0; k < (need[part] ?? 0); k++, i++) {
          let m = row[i];
          if (m === null && part === "vocals") {
            // The same singer on pre-service and ministry time where they can (the lead can still
            // pick someone else for one of them): whoever already has the other one's vocals.
            const pool = candidatesFor(part, s.band);
            const partner = EXTRA_KINDS.filter((x) => x.value !== kind && s.slots[x.value])
              .map((x) => vocalsOf(s, x.value, extras)[k] ?? null)
              .find((p): p is string => p !== null && !used.has(p) && pool.includes(p));
            if (partner) {
              m = partner;
              tally(m, s.date);
            }
          }
          if (m === null) {
            const pool = candidatesFor(part, s.band).filter((c) => !used.has(c));
            pool.sort(
              (a, b) =>
                (count.get(a) ?? 0) + (today.has(a) ? 1 : 0) - ((count.get(b) ?? 0) + (today.has(b) ? 1 : 0)) ||
                (last.get(a) ?? "").localeCompare(last.get(b) ?? "") ||
                tieBreak(s.id, a) - tieBreak(s.id, b),
            );
            m = pool[0] ?? null;
            if (m) {
              tally(m, s.date);
              today.add(m);
            }
          }
          if (m) used.add(m);
          picks.push({ part, member: m });
        }
      }
      extras[kind] = picks;
    }
    out.set(s.id, extras);
  }
  return out;
}

/** Everyone's pre-service + ministry time count across these sessions (member id -> count). */
export function extraCounts(sessions: readonly { extras?: unknown; cancelled?: boolean }[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of sessions) {
    if (s.cancelled) continue;
    for (const picks of Object.values(readSessionExtras(s.extras))) {
      for (const p of picks ?? []) if (p.member) out.set(p.member, (out.get(p.member) ?? 0) + 1);
    }
  }
  return out;
}

/** One pre-service / ministry time place on a card: the part, and who (null: nobody could). */
export type ExtraSeat<M> = { part: ExtraPart; member: M | null };
/** A session's pre-service or ministry time, for the cards: who's on each place. */
export type ExtraSection<M> = { kind: ExtraKind; label: string; seats: ExtraSeat<M>[] };

/**
 * A session's stored picks laid out for its cards, in order (pre-service, then ministry time),
 * each place matched to its person in the band. Empty when the session has none.
 */
export function extraSections<M extends { id: string }>(raw: unknown, band: readonly M[]): ExtraSection<M>[] {
  const stored = readSessionExtras(raw);
  const byId = new Map(band.map((m) => [m.id, m]));
  return EXTRA_KINDS.filter(({ value }) => stored[value]?.length).map(({ value, label }) => ({
    kind: value,
    label,
    seats: stored[value]!.map((p) => ({ part: p.part, member: (p.member && byId.get(p.member)) || null })),
  }));
}

/** A place's name on a card: "Vocals" (WL or vocalist), "Acoustic Guitar", "Keys"; and short, for small cards. */
export const EXTRA_SEAT_LABEL: Record<ExtraPart, string> = { vocals: "Vocals", "acoustic guitar": "Acoustic Guitar", keys: "Keys" };
export { EXTRA_PART_SHORT as EXTRA_SEAT_SHORT };
