import "server-only";
import type { DayRange } from "@/lib/absence";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Whether `actorId` may change `memberId`'s absences: their own, or as the lead of a team they're
 * both on (a lead edits their team's absences just as the person would). Root and developers don't
 * lead a team through this: they view others' absences, they don't change them.
 */
export async function canEditAbsencesOf(actorId: string, memberId: string): Promise<boolean> {
  if (actorId === memberId) return true;
  const db = createAdminClient();
  const { data: led } = await db.from("team_members").select("team_id").eq("user_id", actorId).eq("is_lead", true);
  const teamIds = (led ?? []).map((r) => r.team_id as string);
  if (!teamIds.length) return false;
  const { data } = await db.from("team_members").select("team_id").eq("user_id", memberId).in("team_id", teamIds).limit(1);
  return Boolean(data?.length);
}

/**
 * The other people on teams `actorId` leads, A–Z (for the calendar: whose absences they can add,
 * and open to edit).
 */
export async function membersLedBy(actorId: string): Promise<{ id: string; name: string }[]> {
  const db = createAdminClient();
  const { data: led } = await db.from("team_members").select("team_id").eq("user_id", actorId).eq("is_lead", true);
  const teamIds = (led ?? []).map((r) => r.team_id as string);
  if (!teamIds.length) return [];
  const { data } = await db.from("team_members").select("user_id").in("team_id", teamIds);
  const ids = [...new Set((data ?? []).map((r) => r.user_id as string))].filter((id) => id !== actorId);
  if (!ids.length) return [];
  const { data: people } = await db.from("profiles").select("id, full_name, email").in("id", ids);
  return (people ?? [])
    .map((p) => ({ id: p.id as string, name: (p.full_name as string | null) || (p.email as string) }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

/**
 * Save a new absence: one row, or for one that repeats one row per run of days, sharing a series.
 * Returns the first row's id.
 */
export async function insertAbsence(memberId: string, ranges: DayRange[], reason: string, label: string | null, actorId = memberId): Promise<string> {
  const seriesId = label ? crypto.randomUUID() : null;
  const rows = ranges.map((r) => ({ member_id: memberId, starts_on: r.startsOn, ends_on: r.endsOn, reason, series_id: seriesId, repeat_label: label }));
  const db = createAdminClient();
  const { data, error } = await db.from("absences").insert(rows).select("id, starts_on").order("starts_on");
  if (error) throw new Error(error.message);
  const id = data[0]!.id as string;
  await db.from("audit_log").insert({
    actor_id: actorId,
    action: "absence.create",
    target: id,
    details: {
      startsOn: ranges[0]!.startsOn,
      endsOn: ranges[0]!.endsOn,
      reason,
      ...(label ? { repeat: label, runs: ranges.length, seriesId } : {}),
      ...(actorId !== memberId ? { memberId } : {}),
    },
  });
  return id;
}
