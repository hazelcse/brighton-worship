import { teamProfiles } from "@/lib/teams";
import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { teamPerson, type TeamConfig } from "@/lib/team-config";
import { type Composition, type Ministry, type People, type Rule, type RuleParams, type SessionKind } from "@/lib/roster";
import type { RosterCheck } from "@/lib/roster-check";

/** Where a rule was missed: these people on these dates (no people = everyone on those dates). */
export type Where = { members: string[]; dates: string[] };

export type RosterRow = {
  id: string;
  starts_on: string;
  ends_on: string;
  /** "revision": root's edit of a published roster (revision_of), not yet republished. */
  status: "draft" | "published" | "archived" | "revision";
  revision_of?: string | null;
  created_at: string;
  published_at: string | null;
  generated_at?: string | null;
};

export type SessionRow = {
  id: string;
  roster_id: string;
  date: string;
  kind: SessionKind;
  name: string;
  ministry: Ministry;
  weight: number;
  composition: Composition;
  cancelled: boolean;
  /** Why it isn't happening (e.g. "REKINDLE 2026"); empty while it's on. */
  cancel_reason: string;
  note: string;
  /** The band's rehearsal for this session, if it has one. */
  rehearsal_date: string | null;
  /** "HH:MM:SS"; null = the default for its kind (see defaultStartTime / defaultRehearsalTime). */
  start_time: string | null;
  rehearsal_time: string | null;
  /** Pre-service and ministry time picks (session-extras.ts SessionExtras); {} when it has none. */
  extras?: unknown;
};

/** One team's rosters. */
export async function listRosters(teamId: string): Promise<RosterRow[]> {
  const { data, error } = await createAdminClient()
    .from("rosters")
    .select("id, starts_on, ends_on, status, created_at, published_at, generated_at")
    .eq("team_id", teamId)
    .neq("status", "revision") // edits of published rosters aren't rosters of their own
    .order("starts_on", { ascending: false });
  if (error) throw error;
  return (data ?? []) as RosterRow[];
}

/** A team's published roster covering a date, if any. */
export async function publishedRosterFor(date: string, teamId: string): Promise<RosterRow | null> {
  const { data } = await createAdminClient()
    .from("rosters")
    .select("id, starts_on, ends_on, status, created_at, published_at")
    .eq("team_id", teamId)
    .eq("status", "published")
    .lte("starts_on", date)
    .gte("ends_on", date)
    .maybeSingle();
  return (data as RosterRow) ?? null;
}

/** One of the team's rosters (null for another team's). */
export async function loadRoster(id: string, teamId: string): Promise<{ roster: RosterRow; sessions: SessionRow[] } | null> {
  const db = createAdminClient();
  const [{ data: roster }, { data: sessions }] = await Promise.all([
    db.from("rosters").select("id, starts_on, ends_on, status, revision_of, created_at, published_at").eq("id", id).eq("team_id", teamId).maybeSingle(),
    db.from("roster_sessions").select("*").eq("roster_id", id).order("date").order("kind"),
  ]);
  if (!roster) return null;
  return {
    roster: roster as RosterRow,
    sessions: ((sessions ?? []) as SessionRow[]).map((s) => ({ ...s, weight: Number(s.weight) })),
  };
}

type RuleRow = { id: string; hard: boolean; weight: number | string; enabled: boolean; permanent: boolean; roster_id?: string | null; template: string; params: object };

function toRule(r: RuleRow, rosterId: string | null): Rule {
  return {
    id: r.id,
    hard: r.hard,
    weight: Number(r.weight),
    enabled: r.enabled,
    permanent: r.permanent,
    rosterId,
    params: { ...r.params, template: r.template } as RuleParams,
  };
}

/**
 * Rules that apply to this roster: the team's defaults plus its own. A generated roster keeps the
 * defaults as they were when it was generated (rosters.default_rules), so later changes to them
 * don't reach it. `liveDefaults` gives the team's current defaults instead: a draft's rules editor
 * edits those, and generating again uses them.
 */
export async function loadRules(rosterId: string, teamId: string, { liveDefaults = false } = {}): Promise<Rule[]> {
  const db = createAdminClient();
  const [{ data: roster }, { data, error }] = await Promise.all([
    liveDefaults ? Promise.resolve({ data: null }) : db.from("rosters").select("default_rules").eq("id", rosterId).eq("team_id", teamId).maybeSingle(),
    db
      .from("roster_rules")
      .select("id, hard, weight, enabled, permanent, roster_id, template, params")
      .eq("team_id", teamId)
      .or(`roster_id.is.null,roster_id.eq.${rosterId}`)
      .order("permanent", { ascending: false })
      .order("created_at"),
  ]);
  if (error) throw error;
  const rows = (data ?? []) as RuleRow[];
  const own = rows.filter((r) => r.roster_id).map((r) => toRule(r, rosterId));
  const kept = (roster?.default_rules as RuleRow[] | null | undefined) ?? null;
  const defaults = (kept ?? rows.filter((r) => !r.roster_id)).map((r) => toRule(r, null));
  // Permanent first, then oldest first (own rules are always newer than the defaults they join).
  return [...defaults.filter((r) => r.permanent), ...defaults.filter((r) => !r.permanent), ...own];
}

/** Whether the team's default rules have changed since this roster was generated (false if it never was). */
export async function defaultRulesChanged(rosterId: string, teamId: string): Promise<boolean> {
  const db = createAdminClient();
  const [{ data: roster }, { data }] = await Promise.all([
    db.from("rosters").select("default_rules").eq("id", rosterId).eq("team_id", teamId).maybeSingle(),
    db.from("roster_rules").select("id, hard, weight, enabled, template, params").eq("team_id", teamId).is("roster_id", null),
  ]);
  const kept = roster?.default_rules as RuleRow[] | null | undefined;
  if (!kept) return false;
  const key = (r: Pick<RuleRow, "id" | "hard" | "weight" | "enabled" | "template" | "params">) =>
    JSON.stringify([r.id, r.hard, Number(r.weight), r.enabled, r.template, sortKeys(r.params)]);
  const a = kept.map(key).sort();
  const b = ((data ?? []) as RuleRow[]).map(key).sort();
  return a.length !== b.length || a.some((k, i) => k !== b[i]);
}

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).sort(([x], [y]) => x.localeCompare(y)).map(([k, x]) => [k, sortKeys(x)]));
  return v;
}

/** Every rule of a team (defaults and each roster's own), with the roster a roster-only rule belongs to. */
export async function loadAllRules(teamId: string): Promise<(Rule & { roster: { id: string; starts_on: string; status: string } | null })[]> {
  const { data, error } = await createAdminClient()
    .from("roster_rules")
    .select("id, hard, weight, enabled, permanent, roster_id, template, params, rosters(id, starts_on, status)")
    .eq("team_id", teamId)
    .order("permanent", { ascending: false })
    .order("created_at");
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id as string,
    hard: r.hard as boolean,
    weight: Number(r.weight),
    enabled: r.enabled as boolean,
    permanent: r.permanent as boolean,
    rosterId: (r.roster_id as string | null) ?? null,
    params: { ...(r.params as object), template: r.template } as RuleParams,
    roster: (r.rosters as unknown as { id: string; starts_on: string; status: string } | null) ?? null,
  }));
}

/**
 * A team's active members, for rule pickers and capacity checks. withInactive: inactive members too,
 * marked `inactive`, so a roster they're already on still names them (they're never picked again).
 */
export async function loadPeople(team: { id: string; config: TeamConfig }, { withInactive = false }: { withInactive?: boolean } = {}): Promise<People> {
  // What each member plays, their EM/CM share and "serves at" come from their profile on this team.
  const profiles = await teamProfiles(team.id);
  let q = createAdminClient()
    .from("profiles")
    .select("id, full_name, email, is_active")
    .in("id", [...profiles.keys()])
    .eq("is_developer", false) // developer accounts are never rostered
    .order("full_name");
  if (!withInactive) q = q.eq("is_active", true);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map((p) => {
    const t = profiles.get(p.id as string)!;
    return teamPerson(
      {
        id: p.id as string,
        name: (p.full_name as string) || (p.email as string),
        instruments: t.instruments,
        emPercent: t.emPercent,
        serves: t.serves,
        // Advanced config only counts on teams with EM/CM or "serves at" (as in the generator).
        serving: team.config.memberFields.ministry || team.config.memberFields.serves ? t.serving : null,
        ...(p.is_active ? {} : { inactive: true }),
      },
      team.config,
    );
  });
}

export type AwayRow = { memberId: string; startsOn: string; endsOn: string; reason: string };

/** Absences that overlap the given dates (inclusive). The roster generator never uses people on these days. */
export async function loadAbsences(startsOn: string, endsOn: string): Promise<AwayRow[]> {
  const { data, error } = await createAdminClient()
    .from("absences")
    .select("member_id, starts_on, ends_on, reason")
    .lte("starts_on", endsOn)
    .gte("ends_on", startsOn);
  if (error) throw error;
  return (data ?? []).map((a) => ({ memberId: a.member_id, startsOn: a.starts_on, endsOn: a.ends_on, reason: a.reason }));
}

export type AssignmentRow = { session_id: string; member_id: string; name: string; role: string; also_roles: string[] };

export async function loadAssignments(sessionIds: string[]): Promise<AssignmentRow[]> {
  if (!sessionIds.length) return [];
  const { data, error } = await createAdminClient()
    .from("roster_assignments")
    .select("session_id, member_id, role, also_roles, profiles(full_name)")
    .in("session_id", sessionIds);
  if (error) throw error;
  return (data ?? []).map((r) => ({
    session_id: r.session_id as string,
    member_id: r.member_id as string,
    name: ((r.profiles as unknown as { full_name: string } | null)?.full_name ?? "?") as string,
    role: r.role as string,
    also_roles: (r.also_roles as string[]) ?? [],
  }));
}

export type GenerationResult = {
  status: "optimal" | "feasible" | "impossible";
  unfilled: { session: string; date: string; name: string; role: string; missing: number }[];
  hard_broken: { rule: string; violations: number; checks: number; where?: Where[] }[];
  soft: { rule: string; violations: number; checks: number; penalty: number; where?: Where[] }[];
  loads: {
    member: string;
    name: string;
    services: number;
    /** Main services vs Prayer & Praise (older results don't have these). */
    main?: number;
    pnp?: number;
    /** Below 1 = serves less, above 1 = serves more (from the fairness rule). */
    factor?: number;
    weighted: number;
    em: number;
    cm: number;
    em_target: number | null;
    em_actual: number | null;
  }[];
  weights: { fairness: number; em_cm_split: number; rules: Record<string, { hard: boolean; weight: number }>; sessions: Record<string, number> };
  objective: Record<string, number>;
  /** Pairs of one person's services within 1 / 2 / 3 weeks of each other (newer results only). */
  spacing?: { within_1_week: number; within_2_weeks: number; within_3_weeks: number };
  /** How mixed the teams are (newer results only). */
  variety?: { pairs: number; repeats: number; max_together: number };
  solve_seconds: number;
};

export async function loadResult(
  rosterId: string,
): Promise<{
  result: GenerationResult | null;
  generatedAt: string | null;
  check: RosterCheck | null;
  hasSnapshot: boolean;
  /** "sessionId|role|memberId" of everyone the optimiser put in (to spot names changed by hand). */
  generatedKeys: string[];
}> {
  const { data } = await createAdminClient()
    .from("rosters")
    .select("result, generated_at, check, generated_assignments")
    .eq("id", rosterId)
    .maybeSingle();
  return {
    result: (data?.result as GenerationResult) ?? null,
    generatedAt: (data?.generated_at as string) ?? null,
    check: (data?.check as RosterCheck) ?? null,
    hasSnapshot: Boolean(data?.generated_assignments),
    generatedKeys: ((data?.generated_assignments as { session_id: string; role: string; member_id: string }[] | null) ?? []).map(
      (a) => `${a.session_id}|${a.role}|${a.member_id}`,
    ),
  };
}
