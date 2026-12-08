"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { getCurrentUser, type CurrentUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { MAX_PERSONAL_SESSIONS, UNTITLED_SESSION, cleanPersonalBand, type PersonalBandMember } from "@/lib/personal-session";
import { loadWorkbench, sessionAccess } from "@/lib/sessions";
import { defaultPlan, newId } from "@/lib/session-plan";
import { copySessionUploads, sweepSessionUploads } from "@/lib/session-uploads";
import { copyOwnSet } from "@/lib/session-sets";
import { copyCapos } from "@/lib/session-capos";
import { groupTeams } from "@/lib/teams";

/*
 * Personal sessions: ones people make for themselves. Only their owner, and the people they share
 * them with, see or change them; only the owner deletes them or chooses who they're shared with.
 * Their plan is edited like any session's (actions.ts).
 */

type Result = { ok: true } | { ok: false; message: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GONE = { ok: false, message: "This session doesn't exist any more." } satisfies Result;

async function signedIn(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new Error("You are signed out. Please log in again.");
  return user;
}

const ownerId = async () => (await signedIn()).id;

/** A new blank one (a Main Set with two empty songs), opened. Only returns (why not) when they have the most they can. */
export async function createPersonalSession(): Promise<{ message: string }> {
  const owner = await ownerId();
  const db = createAdminClient();
  const { data, error } = await db
    .from("worship_sessions")
    .insert({ owner_id: owner, date: null, service: "personal", service_name: UNTITLED_SESSION, created_by: owner, updated_by: owner })
    .select("id")
    .single();
  if (error?.message.includes("personal_session_limit")) {
    return { message: `You can have up to ${MAX_PERSONAL_SESSIONS} personal sessions. Delete one to make another.` };
  }
  if (error) throw error;
  const { error: planErr } = await db.rpc("save_worship_session_plan", { p_session_id: data.id, p_user_id: owner, p_plan: defaultPlan("personal") });
  if (planErr) {
    await db.from("worship_sessions").delete().eq("id", data.id).eq("owner_id", owner);
    throw planErr;
  }
  revalidatePath("/sessions");
  redirect(`/sessions/${data.id}`);
}

/**
 * A copy of a session the viewer can open (rostered or personal), as a new personal session of
 * their own, opened. It isn't linked to the one it came from: its plan, links, band, attached
 * songsheets, and the viewer's own uploaded set and notes on the songsheets are copied, not shared, and it isn't on a roster or shared with anyone. Only returns
 * (why not) when it can't be made.
 */
export async function duplicateSession(id: string): Promise<{ message: string }> {
  const user = await signedIn();
  if (!UUID.test(id)) return { message: GONE.message };
  const loaded = await loadWorkbench(id, user.id, { withRevision: true });
  if (!loaded) return { message: GONE.message };
  const w = loaded.workbench;
  const access = await sessionAccess(user, { id, roster_session_id: loaded.rosterSessionId, owner_id: loaded.ownerId, status: w.status });
  if (!access.canView) return { message: GONE.message };

  // What they see: an editor's saved unpublished changes, otherwise the plan.
  const source = access.canEdit && w.revision ? w.revision : { plan: w.plan, links: w.links };
  // A rostered session's band becomes typed-in names, so its songs keep who leads them.
  const band = w.personal
    ? w.personal.band
    : cleanPersonalBand(w.band.flatMap((m) => [m.role, ...m.also].map((role) => ({ role, name: m.name }))));
  const leaders = new Set(band.filter((m) => m.role === "worship leader" || m.role === "vocalist").map((m) => m.name));
  const nameOf = new Map(w.band.map((m) => [m.id, m.name]));
  // New ids throughout: sections and items are rows of their own. Each item's old id -> its new one.
  const ids = new Map<string, string>();
  const plan = source.plan.map((s) => ({
    ...s,
    id: newId(),
    items: s.items.map((i) => {
      const lead = i.lead_name ?? (i.lead_id ? (nameOf.get(i.lead_id) ?? null) : null);
      const fresh = newId();
      ids.set(i.id, fresh);
      return { ...i, id: fresh, lead_id: null, lead_name: i.kind === "song" && lead && leaders.has(lead) ? lead : null };
    }),
  }));

  const db = createAdminClient();
  const { data, error } = await db
    .from("worship_sessions")
    .insert({
      owner_id: user.id,
      date: null,
      service: "personal",
      service_name: `${w.serviceName} (copy)`.slice(0, 120),
      personal_band: band,
      links: source.links,
      created_by: user.id,
      updated_by: user.id,
    })
    .select("id")
    .single();
  if (error?.message.includes("personal_session_limit")) {
    return { message: `You can have up to ${MAX_PERSONAL_SESSIONS} personal sessions. Delete one to make another.` };
  }
  if (error) throw error;
  try {
    const { error: planErr } = await db.rpc("save_worship_session_plan", { p_session_id: data.id, p_user_id: user.id, p_plan: plan });
    if (planErr) throw planErr;
    const sheets = plan.flatMap((s) => s.items.flatMap((i) => (i.sheet ? [i.sheet.id] : [])));
    await copySessionUploads(id, data.id, sheets);
    const own = await copyOwnSet(id, data.id, user.id, ids);
    await copyAnnotations(id, data.id, user.id, ids, own);
    await copyCapos(id, data.id, user.id, ids);
  } catch (e) {
    await db.from("worship_sessions").delete().eq("id", data.id).eq("owner_id", user.id);
    throw e;
  }
  revalidatePath("/sessions");
  redirect(`/sessions/${data.id}`);
}

/**
 * The duplicating person's own handwriting on the songsheets (only theirs: everyone's is private),
 * moved onto the copy's songs. A songsheet's notes are keyed by its item's id, and its fingerprint
 * has the session's and the item's ids in it (its address), so both are swapped for the copy's.
 * Their notes on their own uploaded set come too, onto its copy (`own`: its old and new ids).
 */
async function copyAnnotations(fromId: string, toId: string, memberId: string, ids: Map<string, string>, own: { from: string; to: string } | null) {
  const db = createAdminClient();
  const { data, error } = await db.from("session_annotations").select("sheet, fingerprint, pages").eq("session_id", fromId).eq("member_id", memberId);
  if (error) throw error;
  const swap = (s: string) => [...ids].reduce((out, [was, now]) => out.replaceAll(was, now), s.replaceAll(fromId, toId));
  const rows = (data ?? []).flatMap((r) => {
    const sheet = r.sheet as string;
    if (sheet === "own") return own ? [{ session_id: toId, member_id: memberId, sheet, fingerprint: (r.fingerprint as string).replaceAll(own.from, own.to), pages: r.pages }] : [];
    const item = ids.get(sheet.replace(/-to$/, ""));
    // A song not in the copy (taken out in the unpublished changes): left behind.
    if (!item) return [];
    return [{ session_id: toId, member_id: memberId, sheet: sheet.endsWith("-to") ? `${item}-to` : item, fingerprint: swap(r.fingerprint as string), pages: r.pages }];
  });
  if (!rows.length) return;
  const { error: insertErr } = await db.from("session_annotations").insert(rows);
  if (insertErr) throw insertErr;
}

async function change(id: string, patch: { service_name: string } | { personal_band: PersonalBandMember[] }): Promise<Result> {
  try {
    const user = await signedIn();
    if (!UUID.test(id)) return GONE;
    const db = createAdminClient();
    const { data: plan } = await db.from("worship_sessions").select("id, roster_session_id, owner_id, status").eq("id", id).maybeSingle();
    if (!plan?.owner_id || !(await sessionAccess(user, plan)).canEdit) return GONE;
    const { error } = await db.from("worship_sessions").update(patch).eq("id", id);
    if (error) throw error;
    revalidatePath("/sessions");
    revalidatePath(`/sessions/${id}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Couldn't save that. Try again." };
  }
}

export async function renamePersonalSession(id: string, name: string): Promise<Result> {
  return change(id, { service_name: String(name).trim().slice(0, 120) || UNTITLED_SESSION });
}

export async function savePersonalBand(id: string, band: PersonalBandMember[]): Promise<Result> {
  return change(id, { personal_band: cleanPersonalBand(band) });
}

export async function deletePersonalSession(id: string): Promise<Result> {
  try {
    const owner = await ownerId();
    if (!UUID.test(id)) return GONE;
    // Its sections and items go with it (ON DELETE CASCADE); its uploaded songsheets are swept after.
    const { data, error } = await createAdminClient().from("worship_sessions").delete().eq("id", id).eq("owner_id", owner).select("id");
    if (error) throw error;
    if (data?.length) after(() => sweepSessionUploads(id));
    revalidatePath("/sessions");
    return { ok: true };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Couldn't delete it. Try again." };
  }
}

/** Take a session someone shared with the viewer out of their view (it stays for everyone else). */
export async function leavePersonalSession(id: string): Promise<Result> {
  try {
    const user = await signedIn();
    if (!UUID.test(id)) return GONE;
    const { error } = await createAdminClient().from("worship_session_shares").delete().eq("session_id", id).eq("member_id", user.id);
    if (error) throw error;
    revalidatePath("/sessions");
    return { ok: true };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Couldn't remove it. Try again." };
  }
}

export type ShareCandidate = { id: string; name: string; shared: boolean };

/**
 * Who a personal session can be shared with: the worship team of the owner's group (Main or Youth),
 * and anyone it's already shared with. Only for its owner.
 */
export async function shareCandidates(id: string): Promise<ShareCandidate[]> {
  const user = await signedIn();
  if (!UUID.test(id)) throw new Error(GONE.message);
  const db = createAdminClient();
  const { data: plan } = await db.from("worship_sessions").select("id").eq("id", id).eq("owner_id", user.id).maybeSingle();
  if (!plan) throw new Error(GONE.message);
  const teams = user.team ? (await groupTeams(user.team.group)).filter((t) => t.kind === "worship") : [];
  const [{ data: members }, { data: shares }] = await Promise.all([
    db.from("team_members").select("user_id").in("team_id", teams.map((t) => t.id)),
    db.from("worship_session_shares").select("member_id").eq("session_id", id),
  ]);
  const shared = new Set((shares ?? []).map((s) => s.member_id as string));
  const ids = [...new Set([...(members ?? []).map((m) => m.user_id as string), ...shared])].filter((m) => m !== user.id);
  if (!ids.length) return [];
  const { data: people, error } = await db.from("profiles").select("id, full_name, email, is_active").in("id", ids);
  if (error) throw error;
  return (people ?? [])
    .filter((p) => p.is_active || shared.has(p.id))
    .map((p) => ({ id: p.id as string, name: (p.full_name || p.email) as string, shared: shared.has(p.id) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Set who a personal session is shared with (its owner only). */
export async function savePersonalShares(id: string, memberIds: string[]): Promise<Result> {
  try {
    const candidates = await shareCandidates(id);
    const wanted = new Set(memberIds);
    const add = candidates.filter((c) => wanted.has(c.id) && !c.shared).map((c) => ({ session_id: id, member_id: c.id }));
    const remove = candidates.filter((c) => c.shared && !wanted.has(c.id)).map((c) => c.id);
    const db = createAdminClient();
    if (add.length) {
      const { error } = await db.from("worship_session_shares").upsert(add, { onConflict: "session_id,member_id", ignoreDuplicates: true });
      if (error) throw error;
    }
    if (remove.length) {
      const { error } = await db.from("worship_session_shares").delete().eq("session_id", id).in("member_id", remove);
      if (error) throw error;
      // Unshared: its "shared with you" notice goes from their inbox too.
      await db.from("roster_updates").delete().eq("kind", "session_shared").eq("plan_id", id).in("member_id", remove);
    }
    // Each person it's newly shared with hears in their inbox.
    if (add.length) {
      const [user, { data: plan }] = await Promise.all([signedIn(), db.from("worship_sessions").select("service_name").eq("id", id).maybeSingle()]);
      const { error } = await db
        .from("roster_updates")
        .insert(add.map((a) => ({ kind: "session_shared", plan_id: id, actor_id: user.id, member_id: a.member_id, detail: (plan?.service_name as string | null) ?? null })));
      // The share stands even if its notice couldn't be sent.
      if (error) console.warn(`Session ${id}: share notices not sent:`, error);
    }
    revalidatePath("/sessions");
    return { ok: true };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Couldn't share it. Try again." };
  }
}
