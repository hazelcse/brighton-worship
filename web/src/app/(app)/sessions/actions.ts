"use server";

import { crewSessionsFor } from "@/lib/projection";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { getCurrentUser, type CurrentUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildsAnySession, canonical, loadWorkbench, normalisePlan, sameAsPublished, sessionAccess, sessionLinks, type Workbench } from "@/lib/sessions";
import { prepareSessionSongsheets, songSheetSections, uploadSheetSections } from "@/lib/session-songsheets";
import { createHash } from "node:crypto";
import { describeLinkChanges, describePlanChanges } from "@/lib/plan-changes";
import {
  LOCK_STALE_MS,
  cleanCustomSheet,
  cleanSheet,
  cleanSteps,
  defaultPlan,
  majorKey,
  sessionSheetProblem,
  songSteps,
  tidySecondaries,
  isSecondary,
  type PlanItem,
  type PlanLink,
  type PlanSection,
  type SeqStep,
  type SheetScan,
  type SongType,
  type UploadedSheet,
} from "@/lib/session-plan";
import type { OwnSet } from "@/lib/own-set";
import { asPresentationNav, type PresentationNav } from "@/lib/prefs";
import { ownSetOf } from "@/lib/session-sets";
import { caposOf } from "@/lib/session-capos";
import type { Capos } from "@/lib/capo";
import { cleanPersonalBand } from "@/lib/personal-session";
import { readSheetKey, storeSessionSheet, sweepSessionUploads } from "@/lib/session-uploads";

const WL = "worship leader";

async function signedIn(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new Error("You are signed out. Please log in again.");
  return user;
}

const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

/** The plan row, after checking this person is a confirmed worship leader of it. */
async function editablePlan(user: CurrentUser, id: string) {
  const { data: plan } = await createAdminClient()
    .from("worship_sessions")
    .select("id, roster_session_id, owner_id, status, locked_by, locked_at")
    .eq("id", id)
    .maybeSingle();
  if (!plan) throw new Error("This session doesn't exist any more.");
  const access = await sessionAccess(user, plan);
  if (!access.canEdit) throw new Error("Only this session's confirmed worship leaders can edit it.");
  return plan;
}

/** A Sessions card's Preview: the plan as the session's page would open it. */
export type SessionPreview = {
  /** The saved plan its songsheets come from: published, or the draft before that. */
  plan: PlanSection[];
  sheetKeys: Record<string, string[]>;
  names: Record<string, string>;
  myRole: string | null;
  /** The viewer's own uploaded copy of the set. */
  ownSet: OwnSet | null;
  /** The viewer's own capos ("Add capo"): only presentation mode shows them, only to them. */
  capos: Capos;
  /** A confirmed worship leader of it: may edit sequences in presentation mode. */
  canEdit: boolean;
  /** Published: saved edits go to its unpublished changes, not straight to the band. */
  published: boolean;
  /** For those who can edit a published session: their saved, unpublished changes (null: none). */
  revision: PlanSection[] | null;
  /** Settings › Display › Presentation Mode: scroll, or flip a page at a time by tapping or swiping. */
  nav: PresentationNav;
};

/** null: it's gone, or they can't see it. */
export async function previewSession(id: string): Promise<SessionPreview | null> {
  const user = await signedIn();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const loaded = await loadWorkbench(id, user.id, { withRevision: true });
  if (!loaded) return null;
  const w = loaded.workbench;
  const access = await sessionAccess(user, { id, roster_session_id: loaded.rosterSessionId, owner_id: loaded.ownerId, status: w.status });
  if (!access.canView) return null;
  // Not set (or can't be read): one long scroll.
  const { data: prefs } = await createAdminClient().from("profiles").select("presentation_nav").eq("id", user.id).maybeSingle();
  return {
    nav: asPresentationNav(prefs?.presentation_nav),
    plan: w.plan,
    sheetKeys: w.sheetKeys,
    names: Object.fromEntries(w.band.map((m) => [m.id, m.name])),
    myRole: w.myRole,
    ownSet: await ownSetOf(id, user.id),
    capos: await caposOf(id, user.id),
    canEdit: access.canEdit,
    published: w.status === "published",
    // The unpublished revision is only for the worship leaders who edit it.
    revision: access.canEdit ? (w.revision?.plan ?? null) : null,
  };
}

// ---------------------------------------------------------------------------
// Starting a session
// ---------------------------------------------------------------------------

/** Open the plan for one of the worship leader's sessions, creating it (with default sections) the first time. */
export async function startSession(rosterSessionId: string): Promise<void> {
  const user = await signedIn();
  const db = createAdminClient();
  const [{ data: rs }, { data: req }] = await Promise.all([
    db.from("roster_sessions").select("id, date, name, kind, cancelled, rosters(status)").eq("id", rosterSessionId).maybeSingle(),
    db.from("serve_requests").select("role, status").eq("session_id", rosterSessionId).eq("member_id", user.id).maybeSingle(),
  ]);
  if (!rs || rs.cancelled || (rs.rosters as unknown as { status: string } | null)?.status !== "published") {
    throw new Error("That session isn't on the published roster.");
  }
  if (!buildsAnySession(user) && (req?.role !== WL || req.status !== "accepted")) {
    throw new Error("Confirm you're leading this session on the roster first.");
  }

  const kind = rs.kind ?? "custom";
  const find = () =>
    db
      .from("worship_sessions")
      .select("id, roster_session_id")
      .eq("date", rs.date)
      .eq("service", kind)
      .eq("service_name", rs.name)
      .maybeSingle();

  let { data: plan } = await find();
  if (!plan) {
    const { data: created, error } = await db
      .from("worship_sessions")
      .insert({ date: rs.date, service: kind, service_name: rs.name, roster_session_id: rs.id, created_by: user.id, updated_by: user.id })
      .select("id, roster_session_id")
      .single();
    if (error) {
      // The other worship leader started it at the same moment: use theirs.
      if (error.code !== "23505") throw error;
      plan = (await find()).data;
    } else {
      plan = created;
      const { error: saveErr } = await db.rpc("save_worship_session_plan", {
        p_session_id: created.id,
        p_user_id: user.id,
        p_plan: defaultPlan(kind),
      });
      if (saveErr) throw saveErr;
    }
  }
  if (!plan) throw new Error("Couldn't open that session. Try again.");
  if (plan.roster_session_id !== rs.id) {
    await db.from("worship_sessions").update({ roster_session_id: rs.id }).eq("id", plan.id);
  }
  revalidatePath("/sessions");
  redirect(`/sessions/${plan.id}`);
}

// ---------------------------------------------------------------------------
// The editing lock: one worship leader edits at a time
// ---------------------------------------------------------------------------

export type LockResult =
  /** version: a fingerprint of the saved draft being edited, sent back when saving. */
  | { ok: true; workbench: Workbench; version: string }
  | { ok: false; lockedBy: string | null; message: string };

/**
 * A fingerprint of the saved draft (a published session's revision, or the published plan if there's
 * none): if it's changed by the time the edits are saved, someone else saved in between.
 */
function draftVersion(w: Workbench): string {
  const plan = w.revision?.plan ?? w.plan;
  const links = w.revision?.links ?? w.links;
  return createHash("sha256").update(canonical(normalisePlan(plan))).update(canonical(links)).digest("hex");
}

/** Take the lock if it's free, stale, or already ours. */
async function takeLock(userId: string, id: string): Promise<boolean> {
  const staleBefore = new Date(Date.now() - LOCK_STALE_MS).toISOString();
  const { data } = await createAdminClient()
    .from("worship_sessions")
    .update({ locked_by: userId, locked_at: new Date().toISOString() })
    .eq("id", id)
    .or(`locked_by.is.null,locked_by.eq.${userId},locked_at.lt.${staleBefore}`)
    .select("id");
  return Boolean(data?.length);
}

/**
 * Whether the user already holds a live lock on this session: they're editing it in another tab or
 * window (or closed one in the last couple of minutes). One-off actions (publishing, reverting) take
 * the lock and let it go afterwards, which would cut that editing off, so they wait instead.
 */
function editingElsewhere(row: { locked_by: string | null; locked_at: string | null }, userId: string): boolean {
  return row.locked_by === userId && Boolean(row.locked_at) && Date.now() - new Date(row.locked_at!).getTime() < LOCK_STALE_MS;
}

const EDITING_ELSEWHERE = "You're editing this session in another tab or window. Save or stop editing there first (if you closed it, try again in a couple of minutes).";

async function busyMessage(userId: string, id: string) {
  const loaded = await loadWorkbench(id, userId);
  const name = loaded?.workbench.lockedBy?.name ?? "The other worship leader";
  return `${name} is editing this session. Try again once they're done.`;
}

/**
 * Start editing: take the lock and return the latest draft to edit (for a published session, its
 * revision, or a fresh copy of the published plan if there's none).
 */
export async function acquireLock(id: string): Promise<LockResult> {
  try {
    const user = await signedIn();
    await editablePlan(user, id);
    const locked = await takeLock(user.id, id);
    const loaded = await loadWorkbench(id, user.id, { withRevision: true });
    if (!loaded) return { ok: false, lockedBy: null, message: "This session doesn't exist any more." };
    if (!locked) {
      const name = loaded.workbench.lockedBy?.name ?? "The other worship leader";
      return { ok: false, lockedBy: name, message: `${name} is editing this session. You can edit once they're done.` };
    }
    return { ok: true, workbench: loaded.workbench, version: draftVersion(loaded.workbench) };
  } catch (e) {
    return { ok: false, lockedBy: null, message: message(e) };
  }
}

/** Keep our lock alive. False if someone else has it now (ours went stale). */
export async function renewLock(id: string): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;
  const { data } = await createAdminClient()
    .from("worship_sessions")
    .update({ locked_at: new Date().toISOString() })
    .eq("id", id)
    .eq("locked_by", user.id)
    .select("id");
  return Boolean(data?.length);
}

/**
 * Stop editing without saving (the × , "Don't save", or leaving the page mid-edit): the edits are
 * thrown away and the session is unlocked.
 */
export async function releaseLock(id: string): Promise<void> {
  const user = await getCurrentUser();
  if (!user) return;
  await createAdminClient().from("worship_sessions").update({ locked_by: null, locked_at: null }).eq("id", id).eq("locked_by", user.id);
  after(() => sweepSessionUploads(id));
  revalidatePath(`/sessions/${id}`);
}

// ---------------------------------------------------------------------------
// Saving and publishing
// ---------------------------------------------------------------------------

/** lostLock: the edits couldn't be saved because the other worship leader is editing or saved since. */
export type SaveResult = { ok: true; savedAt: string } | { ok: false; lostLock: boolean; message: string };

const TYPES: SongType[] = ["praise", "worship", "praise_worship"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const id = (v: unknown) => {
  if (typeof v !== "string" || !UUID.test(v)) throw new Error("The plan couldn't be read. Reload the page.");
  return v;
};

/** Check and tidy a list of links sent from the browser (a song's, or the whole session's). */
function cleanLinks(raw: unknown[]): PlanLink[] {
  const links = (raw as PlanLink[])
    .map((l) => ({ label: str(l?.label, 120), url: str(l?.url, 500) }))
    .filter((l) => l.url || l.label)
    .slice(0, 20);
  for (const l of links) {
    if (l.url && !/^https?:\/\//i.test(l.url)) throw new Error(`Links must start with http:// or https:// (${l.url}).`);
  }
  return links;
}

/** The whole session's links sent from the browser: only ones with an address. */
const cleanSessionLinks = (raw: unknown): PlanLink[] => (Array.isArray(raw) ? cleanLinks(raw).filter((l) => l.url) : []);

/** Check and tidy a plan sent from the browser. */
function cleanPlan(raw: unknown): PlanSection[] {
  if (!Array.isArray(raw) || raw.length > 30) throw new Error("The plan couldn't be read. Reload the page.");
  // A secondary song only stays one straight after its main song, and shares that song's sequence,
  // links, notes and lead (its own are kept empty).
  return shareWithSecondaries(tidySecondaries(raw.map((s): PlanSection => {
    const items = Array.isArray(s?.items) ? s.items : [];
    if (items.length > 40) throw new Error("A section can have at most 40 items.");
    return {
      id: id(s.id),
      name: str(s.name, 80) || "Section",
      items: items.map((i: Record<string, unknown>): PlanItem => {
        const bpm = i.bpm === null || i.bpm === "" || i.bpm === undefined ? null : Number(i.bpm);
        const links = Array.isArray(i.links) ? cleanLinks(i.links) : null;
        return {
          id: id(i.id),
          kind: i.kind === "transition" ? "transition" : "song",
          song_id: i.song_id ? id(i.song_id) : null,
          lead_id: i.lead_id ? id(i.lead_id) : null,
          lead_name: str(i.lead_name, 80) || null,
          title: str(i.title, 200),
          type: TYPES.includes(i.type as SongType) ? (i.type as SongType) : null,
          bpm: bpm !== null && Number.isFinite(bpm) && bpm > 0 && bpm < 400 ? Math.round(bpm * 10) / 10 : null,
          key: str(i.key, 20) || null,
          // A key change only for a song with a key, and to a different one.
          transpose_to:
            i.kind !== "transition" && str(i.key, 20) && majorKey(str(i.transpose_to, 20)) && majorKey(str(i.transpose_to, 20)) !== majorKey(str(i.key, 20))
              ? majorKey(str(i.transpose_to, 20))
              : null,
          artist: str(i.artist, 200) || null,
          sequence: Array.isArray(i.sequence) ? cleanSteps(i.sequence) : null,
          custom_elements: Array.isArray(i.custom_elements)
            ? [...new Set((i.custom_elements as unknown[]).map((x) => str(x, 40)).filter(Boolean))].slice(0, 30)
            : [],
          links,
          notes: str(i.notes, 2000),
          // An attached songsheet is for a typed-in song, not one from the bank.
          sheet: i.kind !== "transition" && !i.song_id ? cleanSheet(i.sheet) : null,
          ...(i.kind !== "transition" && i.secondary === true ? { secondary: true as const } : {}),
          ...(() => {
            const custom = i.kind !== "transition" ? cleanCustomSheet(i.custom_sheet) : null;
            return custom ? { custom_sheet: custom } : {};
          })(),
        };
      }),
    };
  })));
}

/** Empty each secondary song's own sequence, links, notes and lead: its song's are used. */
function shareWithSecondaries(plan: PlanSection[]): PlanSection[] {
  return plan.map((s) => ({
    ...s,
    items: s.items.map((i, n) =>
      // Its songsheet is customised with its song's (one sheet for both).
      isSecondary(s.items, n) ? { ...i, sequence: null, custom_elements: [], links: null, notes: "", lead_id: null, lead_name: null, custom_sheet: undefined } : i,
    ),
  }));
}

/** Check a plan from the browser against the library and the band, dropping what no longer fits. */
async function tidyPlan(row: { id: string; roster_session_id: string | null; owner_id: string | null }, rawPlan: unknown): Promise<PlanSection[]> {
  const plan = cleanPlan(rawPlan);
  const db = createAdminClient();
  // Song bank links that went missing (song deleted) are dropped rather than failing the save.
  const songIds = [...new Set(plan.flatMap((s) => s.items.map((i) => i.song_id)).filter((x): x is string => Boolean(x)))];
  if (songIds.length) {
    const { data } = await db.from("songs").select("id").in("id", songIds);
    const known = new Set((data ?? []).map((s) => s.id));
    for (const s of plan) for (const i of s.items) if (i.song_id && !known.has(i.song_id)) i.song_id = null;
  }
  // A song is led by one of the session's worship leaders or vocalists: on a personal session, one of
  // the names typed into its band.
  if (row.owner_id) {
    const { data } = await db.from("worship_sessions").select("personal_band").eq("id", row.id).maybeSingle();
    const names = new Set(cleanPersonalBand(data?.personal_band).filter((m) => m.role === WL || m.role === "vocalist").map((m) => m.name));
    for (const s of plan)
      for (const i of s.items) {
        i.lead_id = null;
        if (i.lead_name && (i.kind !== "song" || !names.has(i.lead_name))) i.lead_name = null;
      }
  } else for (const s of plan) for (const i of s.items) i.lead_name = null;
  if (plan.some((s) => s.items.some((i) => i.lead_id))) {
    const { data } = row.roster_session_id
      ? await db.from("roster_assignments").select("member_id").eq("session_id", row.roster_session_id).in("role", [WL, "vocalist"])
      : { data: [] };
    const singers = new Set((data ?? []).map((a) => a.member_id));
    for (const s of plan) for (const i of s.items) if (i.lead_id && (i.kind !== "song" || !singers.has(i.lead_id))) i.lead_id = null;
  }
  return plan;
}

/** The published plan as it's stored, in the editor's shape. */
async function publishedPlan(id: string): Promise<PlanSection[]> {
  const { data } = await createAdminClient()
    .from("worship_session_sections")
    .select("id, name, position, worship_session_items(id, position, kind, song_id, lead_id, lead_name, title, type, bpm, key, artist, sequence, custom_elements, links, notes, sheet, transpose_to, secondary, custom_sheet)")
    .eq("session_id", id);
  return normalisePlan(data ?? []);
}

/** The published session links. */
async function publishedLinks(id: string): Promise<PlanLink[]> {
  const { data } = await createAdminClient().from("worship_sessions").select("links").eq("id", id).single();
  return sessionLinks(data?.links);
}


const revalidateSession = (id: string) => {
  revalidatePath("/sessions");
  revalidatePath(`/sessions/${id}`);
};

/**
 * The floppy disk: save the edits to the draft and stop editing (the lock is let go). For a
 * session never published, the draft is the plan itself. For a published one it's the revision:
 * the band keeps seeing the published plan until it's published again.
 *
 * Also the autosave when the lock lapsed (e.g. the phone slept past the 2-minute timeout): if
 * nobody else took it, it's taken back and the edits are saved. If the other worship leader is
 * editing now, or saved while they were away (version: the draft they started from, from
 * acquireLock), saving would overwrite that work, so the edits are dropped instead.
 */
export async function saveDraft(id: string, rawPlan: unknown, rawLinks: unknown, version: string | null): Promise<SaveResult> {
  try {
    const user = await signedIn();
    const row = await editablePlan(user, id);
    if (!(await takeLock(user.id, id))) {
      const loaded = await loadWorkbench(id, user.id);
      const name = loaded?.workbench.lockedBy?.name ?? "The other worship leader";
      return { ok: false, lostLock: true, message: `${name} started editing while you were away, so your changes couldn't be saved.` };
    }
    const current = await loadWorkbench(id, user.id, { withRevision: true });
    if (!current || draftVersion(current.workbench) !== version) {
      await createAdminClient().from("worship_sessions").update({ locked_by: null, locked_at: null }).eq("id", id).eq("locked_by", user.id);
      revalidateSession(id);
      return { ok: false, lostLock: true, message: "Someone else saved this session while you were away, so your changes couldn't be saved." };
    }
    const plan = await tidyPlan(row, rawPlan);
    const links = cleanSessionLinks(rawLinks);
    const db = createAdminClient();
    const now = new Date().toISOString();
    if (row.status === "published") {
      // Saved back to exactly the published plan and links: there's no revision any more.
      const [before, beforeLinks] = await Promise.all([publishedPlan(id), publishedLinks(id)]);
      const revised = !sameAsPublished(before, beforeLinks, plan, links);
      const { error } = await db
        .from("worship_sessions")
        .update({
          draft_plan: revised ? plan : null,
          draft_links: revised ? links : null,
          draft_updated_at: revised ? now : null,
          draft_updated_by: revised ? user.id : null,
        })
        .eq("id", id);
      if (error) throw error;
    } else {
      const { error } = await db.rpc("save_worship_session_plan", { p_session_id: id, p_user_id: user.id, p_plan: plan });
      if (error) throw error;
      const { error: linksErr } = await db.from("worship_sessions").update({ links }).eq("id", id);
      if (linksErr) throw linksErr;
    }
    await db.from("worship_sessions").update({ locked_by: null, locked_at: null }).eq("id", id).eq("locked_by", user.id);
    after(() => sweepSessionUploads(id));
    revalidateSession(id);
    revalidatePath("/home");
    return { ok: true, savedAt: now };
  } catch (e) {
    return { ok: false, lostLock: false, message: message(e) };
  }
}

/**
 * Publish the saved draft so the band sees it. The first time, the session just goes live. After
 * that, the revision replaces the published plan, and the band is told what changed.
 */
export async function publishSession(id: string): Promise<SaveResult> {
  try {
    const user = await signedIn();
    const row = await editablePlan(user, id);
    if (row.owner_id) return { ok: false, lostLock: false, message: "A personal session isn't published." };
    if (editingElsewhere(row, user.id)) return { ok: false, lostLock: false, message: EDITING_ELSEWHERE };
    if (!(await takeLock(user.id, id))) return { ok: false, lostLock: false, message: await busyMessage(user.id, id) };
    const db = createAdminClient();
    const now = new Date().toISOString();
    try {
      if (row.status !== "published") {
        const { error } = await db.from("worship_sessions").update({ status: "published", published_at: now, published_by: user.id }).eq("id", id);
        if (error) throw error;
      } else {
        const { data: s } = await db.from("worship_sessions").select("draft_plan, draft_links, links").eq("id", id).single();
        if (!Array.isArray(s?.draft_plan)) return { ok: false, lostLock: false, message: "There are no changes to publish." };
        const before = await publishedPlan(id);
        const after_ = normalisePlan(s.draft_plan);
        const leadIds = [...new Set(after_.flatMap((sec) => sec.items.flatMap((i) => (i.lead_id ? [i.lead_id] : []))))];
        const { data: leads } = leadIds.length ? await db.from("profiles").select("id, full_name, email").in("id", leadIds) : { data: [] };
        const leadName = new Map((leads ?? []).map((p) => [p.id as string, (p.full_name || p.email) as string]));
        // A revision saved before session links existed keeps the published ones.
        const linksBefore = sessionLinks(s.links);
        const linksAfter = sessionLinks(s.draft_links ?? s.links);
        const changes = [...describeLinkChanges(linksBefore, linksAfter), ...describePlanChanges(before, after_, (lid) => leadName.get(lid) ?? null)];

        const { error } = await db.rpc("save_worship_session_plan", { p_session_id: id, p_user_id: user.id, p_plan: after_ });
        if (error) throw error;
        const { error: upErr } = await db
          .from("worship_sessions")
          .update({ links: linksAfter, draft_plan: null, draft_links: null, draft_updated_at: null, draft_updated_by: null, published_at: now, published_by: user.id })
          .eq("id", id);
        if (upErr) throw upErr;
        await db.from("worship_session_revisions").insert({
          session_id: id,
          published_at: now,
          published_by: user.id,
          changes,
          // What it replaced, for the session page's "Show changes".
          plan_before: before,
          links_before: linksBefore,
        });
        // "Session for … has been updated", in the band's updates.
        if (row.roster_session_id) {
          await db.from("roster_updates").insert({ kind: "session_updated", session_id: row.roster_session_id, actor_id: user.id });
          // The media crews serving at it (standard services, or linked ad hoc ones) hear too: their
          // own session's update, opening the plan on their Projection page (detail: the plan's id).
          const crews = await crewSessionsFor(row.roster_session_id);
          if (crews.length) {
            await db.from("roster_updates").insert(crews.map((c) => ({ kind: "session_updated", session_id: c, actor_id: user.id, detail: id })));
          }
          revalidatePath("/roster", "layout");
        }
      }
    } finally {
      await db.from("worship_sessions").update({ locked_by: null, locked_at: null }).eq("id", id).eq("locked_by", user.id);
    }
    // Transpose the songsheets once the response has gone, so publishing stays quick. Anything
    // not ready (or that fails) is made when someone opens it.
    after(async () => {
      await sweepSessionUploads(id);
      await prepareSessionSongsheets(id);
    });
    revalidateSession(id);
    revalidatePath("/home");
    return { ok: true, savedAt: now };
  } catch (e) {
    return { ok: false, lostLock: false, message: message(e) };
  }
}

/** The back arrow: throw the revision away, so the draft is a copy of the published plan again. */
export async function revertToPublished(id: string): Promise<SaveResult> {
  try {
    const user = await signedIn();
    const row = await editablePlan(user, id);
    if (editingElsewhere(row, user.id)) return { ok: false, lostLock: false, message: EDITING_ELSEWHERE };
    if (!(await takeLock(user.id, id))) return { ok: false, lostLock: false, message: await busyMessage(user.id, id) };
    const { error } = await createAdminClient()
      .from("worship_sessions")
      .update({ draft_plan: null, draft_links: null, draft_updated_at: null, draft_updated_by: null, locked_by: null, locked_at: null })
      .eq("id", id);
    if (error) throw error;
    after(() => sweepSessionUploads(id));
    revalidateSession(id);
    return { ok: true, savedAt: new Date().toISOString() };
  } catch (e) {
    return { ok: false, lostLock: false, message: message(e) };
  }
}

/** Close the "what changed" box: these revisions aren't shown to this person again. */
export async function dismissPlanChanges(revisionIds: string[]): Promise<void> {
  const user = await getCurrentUser();
  if (!user) return;
  const ids = revisionIds.filter((x) => UUID.test(x)).slice(0, 20);
  if (!ids.length) return;
  await createAdminClient()
    .from("worship_session_revision_dismissals")
    .upsert(
      ids.map((revision_id) => ({ revision_id, member_id: user.id })),
      { onConflict: "revision_id,member_id", ignoreDuplicates: true },
    );
}

/** The person has looked at Sessions: plans published before now aren't new to them any more. */
export async function markSessionsSeen(): Promise<void> {
  const user = await getCurrentUser();
  if (!user) return;
  await createAdminClient().from("profiles").update({ sessions_seen_at: new Date().toISOString() }).eq("id", user.id);
}

// ---------------------------------------------------------------------------
// Song bank details for the side panel
// ---------------------------------------------------------------------------

export type BankSongDetail = {
  id: string;
  title: string;
  artist: string | null;
  type: SongType | null;
  bpm: number | null;
  timeSignature: string | null;
  key: string | null;
  keyDisplay: string | null;
  /** The sequence on the song's page, or else the order of sections the scanner found on the songsheet. */
  sequence: string[];
  /** The same, as steps: with the tags, linked instruments and comments set on the song's page. */
  steps: SeqStep[];
  /** Every section the scanner found on the songsheet (Verse 1, Chorus, Bridge, ...), to build a sequence from. */
  elements: string[];
  links: PlanLink[];
  notes: string;
  versionId: string | null;
  previewPages: number | null;
};

export async function getSongDetail(songId: string): Promise<BankSongDetail | null> {
  const user = await signedIn();
  if (!user.can("songs.view")) throw new Error("You don't have access to the song library.");
  const db = createAdminClient();
  const [{ data: s }, { data: versions }, { data: links }] = await Promise.all([
    db.from("songs").select("id, title, artist, type, bpm, time_signature, original_key, standard_sequence, standard_steps, sections, notes").eq("id", songId).maybeSingle(),
    db
      .from("song_versions")
      .select("id, keys, key_display, preview_pages, chart_sequence:scan->chart_sequence")
      .eq("song_id", songId)
      .order("created_at", { ascending: false })
      .limit(1),
    db.from("song_links").select("label, url").eq("song_id", songId).order("position"),
  ]);
  if (!s) return null;
  const v = versions?.[0] as { id: string; keys: string[]; key_display: string | null; preview_pages: number | null; chart_sequence: string[] | null } | undefined;
  const standard = (s.standard_sequence as string[]) ?? [];
  const steps = songSteps(s.standard_steps, standard.length ? standard : (v?.chart_sequence ?? []));
  return {
    id: s.id,
    title: s.title,
    artist: s.artist,
    type: s.type as SongType | null,
    bpm: s.bpm === null ? null : Number(s.bpm),
    timeSignature: s.time_signature,
    key: v?.keys?.[0] ?? s.original_key ?? null,
    keyDisplay: v?.key_display ?? null,
    sequence: standard.length ? standard : (v?.chart_sequence ?? []),
    steps,
    elements: [...new Set([...((s.sections as string[]) ?? []), ...standard, ...(v?.chart_sequence ?? [])])],
    links: (links ?? []).map((l) => ({ label: l.label, url: l.url })),
    notes: s.notes ?? "",
    versionId: v?.id ?? null,
    previewPages: v?.preview_pages ?? null,
  };
}

// ---------------------------------------------------------------------------
// The worship leader's own songsheets
// ---------------------------------------------------------------------------

export type AttachResult = { ok: true; sheet: UploadedSheet; scan: SheetScan | null } | { ok: false; message: string };

/**
 * Attach a songsheet (PDF or .docx) to a song in this session, while editing it. It's stored with
 * the session straight away (the band sees it once the plan is published); a .docx is scanned so
 * the song's details can be filled in from it.
 */
export async function attachSessionSheet(id: string, formData: FormData): Promise<AttachResult> {
  try {
    const user = await signedIn();
    if (!UUID.test(id)) throw new Error("This session doesn't exist any more.");
    const row = await editablePlan(user, id);
    if (row.locked_by !== user.id) throw new Error("You're not editing this session any more. Reload the page.");
    const file = formData.get("file");
    if (!(file instanceof File)) throw new Error("Choose a PDF or Word (.docx) songsheet.");
    const problem = sessionSheetProblem(file);
    if (problem) throw new Error(problem);
    const fromKey = formData.get("from_key");
    const { sheet, scan } = await storeSessionSheet(id, file, typeof fromKey === "string" ? fromKey : null);
    return { ok: true, sheet, scan };
  } catch (e) {
    return { ok: false, message: message(e) };
  }
}

/** The key the scanner reads from a Word songsheet, to show before it's attached (null if it can't tell). */
export async function readSessionSheetKey(id: string, formData: FormData): Promise<{ ok: true; key: string | null } | { ok: false; message: string }> {
  try {
    const user = await signedIn();
    if (!UUID.test(id)) throw new Error("This session doesn't exist any more.");
    await editablePlan(user, id);
    const file = formData.get("file");
    if (!(file instanceof File) || /\.pdf$/i.test(file.name)) throw new Error("Choose a Word (.docx) songsheet.");
    const problem = sessionSheetProblem(file);
    if (problem) throw new Error(problem);
    return { ok: true, key: await readSheetKey(file) };
  } catch (e) {
    return { ok: false, message: message(e) };
  }
}

// ---------------------------------------------------------------------------
// Customised songsheets
// ---------------------------------------------------------------------------

/** One song's sections for the songsheet editor's Add lyrics / Add chords, chords in the session's key. */
export type SongSections = {
  title: string;
  key: string | null;
  lyrics: { label: string; lines: string[] }[];
  chords: { label: string; lines: string[] }[];
  /** Why it has none to offer (a PDF songsheet, no songsheet, the scan failed). */
  note: string | null;
};

/**
 * The sections a song's songsheets have, for customising its songsheet: the song's own, then its
 * secondary song's (if it has one). Read from the worship leaders' copy of the plan.
 */
export async function getSheetSections(sessionId: string, itemId: string): Promise<{ song: SongSections; second: SongSections | null } | { error: string }> {
  try {
    const user = await signedIn();
    await editablePlan(user, sessionId);
    const loaded = await loadWorkbench(sessionId, user.id, { withRevision: true });
    if (!loaded) return { error: "This session doesn't exist any more." };
    const plan = loaded.workbench.revision?.plan ?? loaded.workbench.plan;
    const section = plan.find((s) => s.items.some((i) => i.id === itemId));
    if (!section) return { error: "This song isn't in the session any more." };
    const n = section.items.findIndex((i) => i.id === itemId);
    const item = section.items[n];
    const second = isSecondary(section.items, n + 1) ? section.items[n + 1] : null;
    const sections = async (i: PlanItem): Promise<SongSections> => {
      const base = { title: i.title || "Song to be chosen", key: majorKey(i.key), lyrics: [], chords: [] };
      try {
        if (i.song_id) {
          const s = await songSheetSections(i.song_id, i.key);
          return { ...base, lyrics: s.lyrics, chords: s.chords, note: s.lyrics.length || s.chords.length ? null : "No sections found on its songsheet." };
        }
        if (i.sheet) {
          if (i.sheet.format !== "docx") return { ...base, note: "Its songsheet is a PDF, so there are no sections to add from it." };
          const s = await uploadSheetSections(sessionId, i.sheet, i.key);
          return { ...base, lyrics: s.lyrics, chords: s.chords, note: s.lyrics.length || s.chords.length ? null : "No sections found on its songsheet." };
        }
        return { ...base, note: "It has no songsheet yet." };
      } catch (e) {
        console.error("sheet sections", e);
        return { ...base, note: "Couldn't read its songsheet. Try again in a moment." };
      }
    };
    const [a, b] = await Promise.all([sections(item), second ? sections(second) : Promise.resolve(null)]);
    return { song: a, second: b };
  } catch (e) {
    return { error: message(e) };
  }
}

/**
 * Publish a song's customised songsheet: its saved working copy becomes the published copy, which is
 * what replaces the song's songsheets in the session and Presentation (an empty working copy takes
 * the published one away). Written to the plan the band sees and to the worship leaders' revised
 * draft (if they have one) alike, so publishing a songsheet never leaves the session with changes of its own.
 */
export async function publishCustomSheet(sessionId: string, itemId: string): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const user = await signedIn();
    const plan = await editablePlan(user, sessionId);
    if (editingElsewhere(plan, user.id)) return { ok: false, message: EDITING_ELSEWHERE };
    if (!(await takeLock(user.id, sessionId))) return { ok: false, message: await busyMessage(user.id, sessionId) };
    const db = createAdminClient();
    try {
      const [{ data: s }, { data: row }] = await Promise.all([
        db.from("worship_sessions").select("status, draft_plan").eq("id", sessionId).single(),
        db
          .from("worship_session_items")
          .select("id, custom_sheet, worship_session_sections!inner(session_id)")
          .eq("id", itemId)
          .eq("worship_session_sections.session_id", sessionId)
          .maybeSingle(),
      ]);
      const rawDraft = s?.status === "published" && Array.isArray(s.draft_plan) ? (s.draft_plan as { items?: Record<string, unknown>[] }[]) : null;
      const draftItem = rawDraft?.flatMap((sec) => sec.items ?? []).find((i) => i.id === itemId) ?? null;
      if (!draftItem && !row) return { ok: false, message: "Save the session with this song in it first." };
      // The working copy as the worship leaders last saved it.
      const working = cleanCustomSheet(draftItem ? draftItem.custom_sheet : row!.custom_sheet);
      const content = working && (working.lyrics.length || working.chords.length) ? { lyrics: working.lyrics, chords: working.chords } : null;
      const publish = (raw: unknown) => {
        const c = cleanCustomSheet(raw);
        return cleanCustomSheet({ lyrics: c?.lyrics ?? [], chords: c?.chords ?? [], ...(content ? { published: content } : {}) });
      };
      if (rawDraft && draftItem) {
        const next = rawDraft.map((sec) => ({ ...sec, items: (sec.items ?? []).map((i) => (i.id === itemId ? { ...i, custom_sheet: publish(i.custom_sheet) } : i)) }));
        const { error } = await db.from("worship_sessions").update({ draft_plan: next }).eq("id", sessionId);
        if (error) throw error;
      }
      if (row) {
        const { error } = await db.from("worship_session_items").update({ custom_sheet: publish(row.custom_sheet) }).eq("id", itemId);
        if (error) throw error;
      }
    } finally {
      await db.from("worship_sessions").update({ locked_by: null, locked_at: null }).eq("id", sessionId).eq("locked_by", user.id);
    }
    revalidatePath(`/sessions/${sessionId}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, message: message(e) };
  }
}
