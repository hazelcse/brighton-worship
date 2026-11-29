import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { extraSlotsFor } from "@/lib/team-config";
import { loadTeams, teamProfiles } from "@/lib/teams";
import { pickExtras, readSessionExtras, type ExtrasInput } from "@/lib/session-extras";

type Db = ReturnType<typeof createAdminClient>;

/**
 * Fill a roster's pre-service and ministry time slots (session-extras.ts) from each session's band.
 * `keep`: leave picks that still fit and only fill the rest (after a hand edit); otherwise pick
 * every one afresh (after generating). Does nothing for a team without extra slots.
 */
export async function refreshExtras(rosterId: string, keep: boolean, db: Db = createAdminClient()): Promise<void> {
  const { data: roster } = await db.from("rosters").select("team_id").eq("id", rosterId).maybeSingle();
  if (!roster) return;
  const team = (await loadTeams()).find((t) => t.id === roster.team_id);
  if (!team?.config.extras) return;
  const { data: sessions, error } = await db.from("roster_sessions").select("id, date, kind, cancelled, extras").eq("roster_id", rosterId);
  if (error) throw error;
  const withSlots = (sessions ?? []).filter((s) => !s.cancelled && Object.keys(extraSlotsFor(team.config, s.kind as string)).length);
  if (!withSlots.length) return;
  const { data: band, error: bErr } = await db
    .from("roster_assignments")
    .select("session_id, member_id, role")
    .in("session_id", withSlots.map((s) => s.id as string));
  if (bErr) throw bErr;
  const skills = await teamProfiles(team.id, [...new Set((band ?? []).map((b) => b.member_id as string))]);
  const input: ExtrasInput[] = withSlots.map((s) => ({
    id: s.id as string,
    date: s.date as string,
    slots: extraSlotsFor(team.config, s.kind as string),
    band: (band ?? [])
      .filter((b) => b.session_id === s.id)
      .map((b) => ({ member: b.member_id as string, role: b.role as string, skills: skills.get(b.member_id as string)?.instruments ?? [] })),
    current: readSessionExtras(s.extras),
  }));
  const picked = pickExtras(input, keep);
  for (const s of withSlots) {
    const next = picked.get(s.id as string) ?? {};
    if (JSON.stringify(next) === JSON.stringify(readSessionExtras(s.extras))) continue;
    const { error: e } = await db.from("roster_sessions").update({ extras: next }).eq("id", s.id);
    if (e) throw e;
  }
}

/**
 * Someone has taken over another person's place on a session (a cover or swap): they take over that
 * person's pre-service and ministry time slots too, since they're now the one in the band.
 */
export async function handOverExtras(db: Db, sessionId: string, fromId: string, toId: string): Promise<void> {
  const { data } = await db.from("roster_sessions").select("extras").eq("id", sessionId).maybeSingle();
  const extras = readSessionExtras(data?.extras);
  let changed = false;
  for (const picks of Object.values(extras)) {
    for (const p of picks ?? []) {
      if (p.member === fromId) {
        p.member = toId;
        changed = true;
      }
    }
  }
  if (changed) await db.from("roster_sessions").update({ extras }).eq("id", sessionId);
}
