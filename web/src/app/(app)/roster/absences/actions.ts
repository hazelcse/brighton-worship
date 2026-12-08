"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { absenceRanges, type AbsenceInput, type DayRange } from "@/lib/absence";
import { absenceClashes, releaseCoverAfterAbsence, type AbsenceClash } from "@/lib/serving";
import { createAdminClient } from "@/lib/supabase/admin";
import { canEditAbsencesOf, insertAbsence } from "@/lib/absence-server";
import { loadSessionDetail, type SessionDetail } from "@/lib/sessions";

export type AbsenceResult = {
  ok: boolean;
  message: string | null;
  /** Not saved: it falls on sessions they're serving at, which need someone to cover them first. */
  clashes?: AbsenceClash[];
};

async function signedInUser() {
  const user = await getCurrentUser();
  if (!user) throw new Error("You are signed out. Please log in again.");
  // Observers only look: they're on no team or roster, so have no absences to add.
  if (user.isObserver) throw new Error("Observer accounts can't add absences.");
  return user;
}

function fail(e: unknown): AbsenceResult {
  return { ok: false, message: e instanceof Error ? e.message : "Something went wrong." };
}

/**
 * Who may change an absence: the person it's for, or the lead of a team they're on (root only
 * views). Returns the viewer, whose absence it is, its current dates and its series (if it repeats).
 */
async function requireEditor(id: string) {
  const user = await getCurrentUser();
  if (!user) throw new Error("You are signed out. Please log in again.");
  const { data } = await createAdminClient().from("absences").select("member_id, starts_on, ends_on, series_id").eq("id", id).maybeSingle();
  if (!data) throw new Error("That absence no longer exists.");
  const memberId = data.member_id as string;
  if (!(await canEditAbsencesOf(user.id, memberId))) throw new Error("You can only change your own absences, or your team's as its lead.");
  return { user, memberId, old: { startsOn: data.starts_on as string, endsOn: data.ends_on as string }, seriesId: (data.series_id as string | null) ?? null };
}


/**
 * Add or change an absence. If it falls on a session the person is serving at, confirmed or not
 * answered yet (the service or its rehearsal), nothing is saved and the clashes come back: the absence is then added together with
 * the cover requests (saveAbsenceWithCover).
 */
export async function saveAbsence(input: AbsenceInput): Promise<AbsenceResult> {
  try {
    const plan = absenceRanges(input);
    if ("error" in plan) return { ok: false, message: plan.error };
    const { ranges, label } = plan;
    const { startsOn, endsOn } = ranges[0]!;
    const reason = String(input.reason ?? "").trim().replace(/\s+/g, " ") || "Absence";

    const db = createAdminClient();
    const owner = input.id ? await requireEditor(input.id) : null;
    // Absences are personal: anyone signed in can add their own, whatever their permissions. A lead
    // can change their team's too, just as the person would (same clash checks, on the person's sessions).
    const user = owner ? owner.user : await signedInUser();
    // A new one: the viewer's own, or (a lead adding one) someone on their team's.
    const memberId = owner ? owner.memberId : input.memberId || user.id;
    if (!owner && !(await canEditAbsencesOf(user.id, memberId))) throw new Error("You can only add absences for yourself, or your team as its lead.");
    const clashes = await absenceClashes(memberId, ranges);
    if (clashes.length) return { ok: false, message: null, clashes };

    if (input.id && owner) {
      const { error } = await db
        .from("absences")
        .update({ starts_on: startsOn, ends_on: endsOn, reason, updated_at: new Date().toISOString() })
        .eq("id", input.id);
      if (error) return { ok: false, message: error.message };
      await db.from("audit_log").insert({
        actor_id: user.id,
        action: "absence.update",
        target: input.id,
        details: { startsOn, endsOn, reason, ...(memberId !== user.id ? { memberId } : {}) },
      });
      // Days it no longer covers: their cover requests come down.
      await releaseCoverAfterAbsence(memberId, owner.old);
    } else {
      await insertAbsence(memberId, ranges, reason, label, user.id);
    }
  } catch (e) {
    return fail(e);
  }
  revalidatePath("/roster", "layout"); // the schedule, and the roster's red names for anyone away
  return { ok: true, message: null };
}

/**
 * Delete an absence. One from a repeating series can go alone ("one"), with every later one in it
 * ("following": the ones left then say they stop before it), or with the whole series ("all").
 */
export async function deleteAbsence(id: string, scope: "one" | "following" | "all" = "one"): Promise<AbsenceResult> {
  try {
    const { user, memberId, old, seriesId } = await requireEditor(id);
    const db = createAdminClient();
    let gone: DayRange[] = [old];
    if (scope !== "one" && seriesId) {
      let q = db.from("absences").delete().eq("series_id", seriesId).eq("member_id", memberId);
      if (scope === "following") q = q.gte("starts_on", old.startsOn);
      const { data, error } = await q.select("starts_on, ends_on");
      if (error) return { ok: false, message: error.message };
      gone = (data ?? []).map((r) => ({ startsOn: r.starts_on as string, endsOn: r.ends_on as string }));
      // The ones left now stop at the last of them: their "until" says so.
      if (scope === "following") {
        const { data: left } = await db.from("absences").select("starts_on, repeat_label").eq("series_id", seriesId).order("starts_on", { ascending: false }).limit(1);
        const last = left?.[0];
        if (last?.repeat_label) {
          const [y, m, d] = (last.starts_on as string).split("-").map(Number);
          const month = new Date(Date.UTC(y!, m! - 1, 1)).toLocaleString("en-GB", { month: "short", timeZone: "UTC" });
          const label = `${(last.repeat_label as string).split(", until ")[0]}, until ${d} ${month} ${y}`;
          await db.from("absences").update({ repeat_label: label }).eq("series_id", seriesId);
        }
      }
    } else {
      const { error } = await db.from("absences").delete().eq("id", id);
      if (error) return { ok: false, message: error.message };
    }
    await db.from("audit_log").insert({ actor_id: user.id, action: "absence.delete", target: id, details: { ...(seriesId ? { seriesId, scope, runs: gone.length } : {}), ...(memberId !== user.id ? { memberId } : {}) } });
    // They can make those days now: take down the cover requests nobody has taken yet.
    await releaseCoverAfterAbsence(memberId, gone);
  } catch (e) {
    return fail(e);
  }
  revalidatePath("/roster", "layout"); // the schedule, and the roster's red names for anyone away
  return { ok: true, message: null };
}

/**
 * A session's details for the calendar's session panel (a rehearsal opens the session it's for).
 * null if it doesn't exist or isn't one the viewer can see.
 */
export async function getSessionDetail(sessionId: string): Promise<SessionDetail | null> {
  const user = await getCurrentUser();
  // Leads see any of their team's sessions; everyone else only ones they serve at (loadSessionDetail checks).
  if (!user) return null;
  const id = sessionId.split(":")[0]; // "<id>:rehearsal" -> the session
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return loadSessionDetail(user, id);
}
