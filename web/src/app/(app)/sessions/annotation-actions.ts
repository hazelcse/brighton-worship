"use server";

import { getCurrentUser } from "@/lib/auth";
import { INK_MAX_CHARS, cleanInk, type SheetInk } from "@/lib/annotations";
import { sessionAccess } from "@/lib/sessions";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** An item's id (with "-to" for a key change's second copy), or "own". */
const SHEET = /^(own|[0-9a-f-]{36}(-to)?)$/i;

/** The signed-in person, if they can see this session. */
async function viewer(id: string) {
  const user = await getCurrentUser();
  if (!user) throw new Error("You are signed out. Please log in again.");
  const { data: plan } = UUID.test(id) ? await createAdminClient().from("worship_sessions").select("id, roster_session_id, owner_id, status").eq("id", id).maybeSingle() : { data: null };
  if (!plan || !(await sessionAccess(user, plan)).canView) throw new Error("This session can't be opened any more.");
  return user;
}

/** The viewer's own handwriting on this session's songsheets, by songsheet. Empty if none (or it can't be read). */
export async function myAnnotations(id: string): Promise<Record<string, SheetInk>> {
  try {
    const user = await viewer(id);
    const { data } = await createAdminClient().from("session_annotations").select("sheet, fingerprint, pages").eq("session_id", id).eq("member_id", user.id);
    const out: Record<string, SheetInk> = {};
    for (const row of data ?? []) {
      const pages = cleanInk(row.pages);
      if (pages) out[row.sheet as string] = { fingerprint: row.fingerprint as string, pages };
    }
    return out;
  } catch {
    return {};
  }
}

/** Replace the viewer's handwriting on one songsheet (autosaved as they write). No ink left: the row goes. */
export async function saveAnnotation(id: string, sheet: string, ink: SheetInk): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const user = await viewer(id);
    const pages = cleanInk(ink?.pages);
    if (!SHEET.test(sheet) || typeof ink?.fingerprint !== "string" || ink.fingerprint.length > 1000 || !pages) throw new Error("Your notes couldn't be saved.");
    if (JSON.stringify(pages).length > INK_MAX_CHARS) throw new Error("There's too much writing on this songsheet to save. Rub some out.");
    const db = createAdminClient();
    const where = { session_id: id, member_id: user.id, sheet };
    const { error } = pages.some((p) => p.length)
      ? await db.from("session_annotations").upsert({ ...where, fingerprint: ink.fingerprint, pages, updated_at: new Date().toISOString() }, { onConflict: "session_id,member_id,sheet" })
      : await db.from("session_annotations").delete().match(where);
    if (error) throw new Error("Your notes couldn't be saved. They'll be tried again.");
    return { ok: true };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Your notes couldn't be saved." };
  }
}
