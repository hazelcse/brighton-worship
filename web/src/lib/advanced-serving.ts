/**
 * Advanced config (Team › edit member): where someone can serve, per instrument and per service
 * type. Stored on team_members.advanced_serving (see 20261208100000_advanced_serving.sql):
 *
 *   { "worship leader": { "sunday": 70, "pnp": 100 }, "vocalist": {} }
 *
 * An instrument listed is rostered for; one left out is played but not rostered for. "sunday"
 * (Sunday services: every session that isn't a P&P) and "pnp" are present when they can serve
 * there; the number is their EM share there (100 = EM only, 0 = CM only), null = no EM/CM split.
 * The roster generator (worker roster_engine.py, role_ok) reads the same shape.
 */

export type ServiceType = "sunday" | "pnp";
export const SERVICE_TYPES: [ServiceType, string][] = [
  ["sunday", "Sunday services"],
  ["pnp", "P&P"],
];

export type ServingOptions = Partial<Record<ServiceType, number | null>>;
export type Serving = Record<string, ServingOptions>;

/** A saved or sent value, cleaned: only known instruments, numbers 0–100 (rounded) or null. */
export function readServing(raw: unknown, instruments?: string[]): Serving | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Serving = {};
  for (const [role, opts] of Object.entries(raw as Record<string, unknown>)) {
    if (instruments && !instruments.includes(role)) continue;
    const o: ServingOptions = {};
    if (opts && typeof opts === "object" && !Array.isArray(opts)) {
      for (const [t] of SERVICE_TYPES) {
        if (!(t in opts)) continue;
        const v = (opts as Record<string, unknown>)[t];
        const n = Number(v);
        o[t] = v === null || v === undefined || !Number.isFinite(n) ? null : Math.min(100, Math.max(0, Math.round(n)));
      }
    }
    out[role] = o;
  }
  return out;
}

/** The advanced layout's starting point from the simple settings (rostered instruments, serves at, EM share). */
export function servingFromSimple(rostered: string[], serves: "both" | "sunday" | "pnp", emPercent: number | null): Serving {
  const opts: ServingOptions = {};
  if (serves !== "pnp") opts.sunday = emPercent;
  if (serves !== "sunday") opts.pnp = emPercent;
  return Object.fromEntries(rostered.map((r) => [r, { ...opts }]));
}

/**
 * The simple settings that sum up advanced ones (saved alongside them, for everything that only
 * needs the person, not the instrument): not rostered = played but with no service type on;
 * serves at = every type turned on anywhere (null when none is); EM share = the average of the
 * sliders that are on (so 100 / 0 only when every one is EM / CM only), or `fallbackEm` if none.
 */
export function servingSummary(serving: Serving, instruments: string[], fallbackEm: number | null) {
  const rostered = instruments.filter((i) => Object.values(serving[i] ?? {}).length > 0);
  const on = (t: ServiceType) => rostered.some((i) => t in (serving[i] ?? {}));
  const serves = on("sunday") && on("pnp") ? ("both" as const) : on("sunday") ? ("sunday" as const) : on("pnp") ? ("pnp" as const) : null;
  const shares = rostered.flatMap((i) => Object.values(serving[i]!).filter((v): v is number => typeof v === "number"));
  const emPercent = shares.length ? Math.round(shares.reduce((a, b) => a + b, 0) / shares.length) : fallbackEm;
  return { noRosterRoles: instruments.filter((i) => !rostered.includes(i)), serves, emPercent };
}

/** Whether an EM share allows a session's ministry (null share: either). */
export function ministryAllows(emPercent: number | null | undefined, ministry: string): boolean {
  if (ministry === "em") return emPercent == null || emPercent > 0;
  if (ministry === "cm") return emPercent == null || emPercent < 100;
  return true;
}

/**
 * With advanced settings, whether they can be rostered for this part at this session: the
 * instrument is rostered, its service type is on, and its EM share allows the ministry.
 * Without (null), always true: the person-level checks decide.
 */
export function servingAllows(serving: Serving | null | undefined, role: string, session: { kind: string; ministry: string }): boolean {
  if (!serving) return true;
  const opts = serving[role];
  if (!opts) return false;
  const type: ServiceType = session.kind.endsWith("_pnp") ? "pnp" : "sunday";
  if (!(type in opts)) return false;
  return ministryAllows(opts[type], session.ministry);
}
