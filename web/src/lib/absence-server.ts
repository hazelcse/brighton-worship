import "server-only";
import type { DayRange } from "@/lib/absence";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Save a new absence: one row, or for one that repeats one row per run of days, sharing a series.
 * Returns the first row's id.
 */
export async function insertAbsence(memberId: string, ranges: DayRange[], reason: string, label: string | null): Promise<string> {
  const seriesId = label ? crypto.randomUUID() : null;
  const rows = ranges.map((r) => ({ member_id: memberId, starts_on: r.startsOn, ends_on: r.endsOn, reason, series_id: seriesId, repeat_label: label }));
  const db = createAdminClient();
  const { data, error } = await db.from("absences").insert(rows).select("id, starts_on").order("starts_on");
  if (error) throw new Error(error.message);
  const id = data[0]!.id as string;
  await db.from("audit_log").insert({
    actor_id: memberId,
    action: "absence.create",
    target: id,
    details: { startsOn: ranges[0]!.startsOn, endsOn: ranges[0]!.endsOn, reason, ...(label ? { repeat: label, runs: ranges.length, seriesId } : {}) },
  });
  return id;
}
