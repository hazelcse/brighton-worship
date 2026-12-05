import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { sessionTime } from "@/lib/reminder";
import { SINGING_ROLES, teamNow } from "@/lib/roster";

type SundayService = {
  name: string;
  time: string;
  kind: string;
  /** Their part there ("vocalist", "bass"…, or a media crew role). */
  role: string;
  /** On a worship team's roster (the band), not a media crew's. */
  band: boolean;
};

/**
 * The EM / CM Sunday services on this date (on published rosters) that this person is serving at,
 * each with its start time ("" when it has none).
 */
async function sundayServicesOn(userId: string, ymd: string): Promise<SundayService[]> {
  const db = createAdminClient();
  // Only services they're on (any team: a media crew's Sunday counts too).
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
    .eq("cancelled", false)
    .in("kind", ["em_sunday", "cm_sunday"]);
  return (data ?? []).map((s) => ({
    name: s.name as string,
    kind: s.kind as string,
    role: roleAt.get(s.id as string) ?? "",
    band: (s.rosters as unknown as { teams: { kind: string } | null }).teams?.kind !== "media",
    time: sessionTime({ date: s.date, name: s.name, kind: s.kind, rehearsal: s.rehearsal_date, startTime: s.start_time, rehearsalTime: s.rehearsal_time }) ?? "",
  }));
}

/** Minutes since midnight. */
const at = (h: number, m = 0) => h * 60 + m;

/**
 * Who a late-night or rise-and-shine message is for, picking from the ones that suit them
 * (SundayMessage). seed (0-1): which one; cm: serving at a CM service (the Chinese ones too); singer:
 * a worship leader or vocalist there; band: on the worship team, not the media crew.
 */
export type GreetingFor = { name: string; time: string; seed: number; cm: boolean; singer: boolean; band: boolean };

export type SundayGreeting = { kind: "sleep" | "rise" | "thanks" } & GreetingFor;

const greetingFor = (s: SundayService): GreetingFor => ({
  name: s.name,
  time: s.time,
  seed: Math.random(),
  cm: s.kind === "cm_sunday",
  singer: SINGING_ROLES.includes(s.role),
  band: s.band,
});

const earliest = (services: SundayService[]) => [...services].sort((a, b) => (a.time || "99").localeCompare(b.time || "99"))[0];

/**
 * The home page's countdown card, replaced at these times (Singapore time) on the day of an EM / CM
 * Sunday service this person is serving at (worship team or media crew):
 * - 12am-5am, before a morning one: one of the "go to sleep" messages, naming the earliest.
 * - 6am-9am: one of the "rise and shine" messages, for the earliest.
 * - Afterwards, one of the "thank you" messages: 10:30am-12pm for CM, 1pm-2:30pm for EM.
 * Otherwise null.
 */
export async function sundayGreeting(userId: string, now: Date = new Date()): Promise<SundayGreeting | null> {
  const { ymd, hour, minute } = teamNow(now);
  const t = at(hour, minute);
  const sleep = t < at(5);
  const rise = t >= at(6) && t < at(9);
  const cmThanks = t >= at(10, 30) && t < at(12);
  const emThanks = t >= at(13) && t < at(14, 30);
  if (!sleep && !rise && !cmThanks && !emThanks) return null;
  const services = await sundayServicesOn(userId, ymd);
  if (!services.length) return null;
  if (rise) return { kind: "rise", ...greetingFor(earliest(services)!) };
  if (cmThanks || emThanks) {
    const served = services.find((s) => s.kind === (cmThanks ? "cm_sunday" : "em_sunday"));
    return served ? { kind: "thanks", ...greetingFor(served) } : null;
  }
  const first = services.filter((s) => s.time && s.time < "12:00").sort((a, b) => a.time.localeCompare(b.time))[0];
  return first ? { kind: "sleep", ...greetingFor(first) } : null;
}
