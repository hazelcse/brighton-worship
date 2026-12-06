import "server-only";
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { sessionTime } from "@/lib/reminder";
import { SINGING_ROLES, teamNow } from "@/lib/roster";

export type ServiceToday = {
  id: string;
  name: string;
  /** Its start time ("HH:MM"), or "" when it has none. */
  time: string;
  kind: string;
  /** Their part there ("vocalist", "bass"…, or a media crew role). */
  role: string;
  /** On a worship team's roster (the band), not a media crew's. */
  band: boolean;
};

/**
 * Every session on this date (on published rosters, any team: a media crew's counts too) that this
 * person is serving at. Cached per request: the home page's greeting and next session both use it.
 */
export const servicesOn = cache(async (userId: string, ymd: string): Promise<ServiceToday[]> => {
  const db = createAdminClient();
  const { data: mine } = await db.from("roster_assignments").select("session_id, role").eq("member_id", userId);
  const roleAt = new Map((mine ?? []).map((m) => [m.session_id as string, m.role as string]));
  const sessionIds = [...new Set((mine ?? []).map((m) => m.session_id as string))];
  if (!sessionIds.length) return [];
  const { data } = await db
    .from("roster_sessions")
    .select("id, date, name, kind, rehearsal_date, start_time, rehearsal_time, rosters!inner(status, teams(kind))")
    .in("id", sessionIds)
    .eq("rosters.status", "published")
    .eq("date", ymd)
    .eq("cancelled", false);
  return (data ?? []).map((s) => ({
    id: s.id as string,
    name: s.name as string,
    kind: (s.kind as string | null) ?? "custom",
    role: roleAt.get(s.id as string) ?? "",
    band: (s.rosters as unknown as { teams: { kind: string } | null }).teams?.kind !== "media",
    time:
      sessionTime({ date: s.date, name: s.name, kind: s.kind ?? "custom", rehearsal: s.rehearsal_date, startTime: s.start_time, rehearsalTime: s.rehearsal_time }) ??
      "",
  }));
});

const SUNDAY = new Set(["em_sunday", "cm_sunday"]);

/** Minutes since midnight. */
const at = (h: number, m = 0) => h * 60 + m;
const minutes = (hhmm: string) => at(Number(hhmm.slice(0, 2)), Number(hhmm.slice(3, 5)));

/**
 * When each kind of service usually ends (Singapore time). From then the home page thanks them for
 * THANKS_FOR minutes, then moves on to their next session; straight away, with a "jiayou", when
 * they've another session later that day. Other kinds (Saturday, ad hoc) stay until midnight.
 */
export const SERVICE_END: Partial<Record<string, string>> = {
  cm_sunday: "10:45",
  // Still 1pm, though it starts at 7:45am like CM since 7 Dec 2026.
  em_sunday: "13:00",
  cm_pnp: "22:30",
  em_pnp: "22:30",
};
const THANKS_FOR = 90;

/**
 * The order of someone's sessions on one day: an EM / CM Sunday service always comes first (nobody
 * serves both, and anything else that day, such as a baptism, is after it), then by start time.
 */
export const dayOrder = (s: { kind: string; time: string }) => `${SUNDAY.has(s.kind) ? 0 : 1}${s.time || "99"}`;

/** Another of their sessions that day that comes after this one. */
const laterThan = (s: ServiceToday, services: ServiceToday[]) =>
  services.filter((o) => o.id !== s.id && dayOrder(o) > dayOrder(s)).sort((a, b) => dayOrder(a).localeCompare(dayOrder(b)))[0];

export type AfterService = {
  /** Sessions today that are over: the home page moves past them. */
  done: Set<string>;
  /** Just finished, nothing else after it today: thank them (until THANKS_FOR minutes after it ends). */
  thanks: ServiceToday | null;
  /** Just finished, with another session later today: cheer them on until that one starts. */
  jiayou: { finished: ServiceToday; next: ServiceToday } | null;
};

/** Where this person's day has got to: which of today's sessions are over, and what to say about it. */
export async function afterService(userId: string, now: Date = new Date()): Promise<AfterService> {
  const { ymd, hour, minute } = teamNow(now);
  const t = at(hour, minute);
  const services = await servicesOn(userId, ymd);
  const out: AfterService = { done: new Set(), thanks: null, jiayou: null };
  for (const s of services) {
    const end = SERVICE_END[s.kind];
    if (!end || t < minutes(end)) continue;
    const next = laterThan(s, services);
    if (next) {
      out.done.add(s.id);
      // Until the next one starts; THANKS_FOR minutes when it has no start time or (odd times)
      // started before this one ended.
      const until = next.time && minutes(next.time) > minutes(end) ? minutes(next.time) : minutes(end) + THANKS_FOR;
      if (t < until && (!out.jiayou || s.time > out.jiayou.finished.time)) out.jiayou = { finished: s, next };
    } else if (t < minutes(end) + THANKS_FOR) {
      out.thanks = s;
    } else {
      out.done.add(s.id);
    }
  }
  return out;
}

/**
 * Who a message is for, picking from the ones that suit them (SundayMessage). seed (0-1): which one;
 * cm: serving at a CM service (the Chinese ones too); singer: a worship leader or vocalist there;
 * band: on the worship team, not the media crew; pnp: a Prayer & Praise (at night).
 */
export type GreetingFor = { name: string; time: string; seed: number; cm: boolean; singer: boolean; band: boolean; pnp: boolean };

export type SundayGreeting = { kind: "sleep" | "rise" | "thanks" } & GreetingFor;

const greetingFor = (s: ServiceToday): GreetingFor => ({
  name: s.name,
  time: s.time,
  seed: Math.random(),
  cm: s.kind.startsWith("cm_"),
  singer: SINGING_ROLES.includes(s.role),
  band: s.band,
  pnp: s.kind.endsWith("_pnp"),
});

const earliest = (services: ServiceToday[]) => [...services].sort((a, b) => (a.time || "99").localeCompare(b.time || "99"))[0];

/**
 * The home page's countdown card, replaced at these times (Singapore time) on the day of a session
 * this person is serving at (worship team or media crew):
 * - 12am-5am, before a morning EM / CM Sunday service: one of the "go to sleep" messages, naming the earliest.
 * - 6am-7:45am (when EM and CM Sunday services start), an EM / CM Sunday: one of the "rise and shine"
 *   messages, for the earliest.
 * - For 1.5 hours after an EM / CM Sunday service or a Prayer & Praise ends (SERVICE_END), when they've
 *   nothing else after it that day: one of the "thank you" messages.
 * Otherwise null.
 */
export async function sundayGreeting(userId: string, now: Date = new Date()): Promise<SundayGreeting | null> {
  const { ymd, hour, minute } = teamNow(now);
  const t = at(hour, minute);
  const sleep = t < at(5);
  const rise = t >= at(6) && t < at(7, 45);
  if (!sleep && !rise) {
    const { thanks } = await afterService(userId, now);
    return thanks ? { kind: "thanks", ...greetingFor(thanks) } : null;
  }
  const services = (await servicesOn(userId, ymd)).filter((s) => SUNDAY.has(s.kind));
  if (!services.length) return null;
  if (rise) return { kind: "rise", ...greetingFor(earliest(services)!) };
  const first = services.filter((s) => s.time && s.time < "12:00").sort((a, b) => a.time.localeCompare(b.time))[0];
  return first ? { kind: "sleep", ...greetingFor(first) } : null;
}
