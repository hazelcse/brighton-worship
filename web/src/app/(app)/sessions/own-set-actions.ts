"use server";

import { getCurrentUser } from "@/lib/auth";
import { ownSetProblem, type OwnSet } from "@/lib/own-set";
import { ownSetOf, ownSetUploadUrl, saveOwnSet } from "@/lib/session-sets";
import { sessionAccess } from "@/lib/sessions";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");
type Fail = { ok: false; message: string };

/** The signed-in person, if they can see this session. */
async function viewer(id: string) {
  const user = await getCurrentUser();
  if (!user) throw new Error("You are signed out. Please log in again.");
  const { data: plan } = UUID.test(id) ? await createAdminClient().from("worship_sessions").select("id, roster_session_id, owner_id, status").eq("id", id).maybeSingle() : { data: null };
  if (!plan || !(await sessionAccess(user, plan)).canView) throw new Error("This session can't be opened any more.");
  return user;
}

const extOf = (name: string) => (/\.pdf$/i.test(name) ? "pdf" : "docx");

/** The name of the set the viewer has uploaded for this session, if any. */
export async function ownSetName(id: string): Promise<string | null> {
  try {
    return (await ownSetOf(id, (await viewer(id)).id))?.fileName ?? null;
  } catch {
    return null;
  }
}

/** Step 1 of uploading one's own set: where to send the file. */
export async function startOwnSet(id: string, file: { name: string; size: number }): Promise<{ ok: true; uploadId: string; url: string } | Fail> {
  try {
    const user = await viewer(id);
    const problem = ownSetProblem(file);
    if (problem) throw new Error(problem);
    const up = await ownSetUploadUrl(id, user.id, extOf(file.name));
    return { ok: true, uploadId: up.id, url: up.url };
  } catch (e) {
    return { ok: false, message: message(e) };
  }
}

/** Step 2, once the file's there: it replaces the viewer's set. `pages`: the standard set's songs, page by page. */
export async function finishOwnSet(id: string, uploadId: string, fileName: string, pages: string[]): Promise<{ ok: true; set: OwnSet } | Fail> {
  try {
    const user = await viewer(id);
    if (!UUID.test(uploadId) || !Array.isArray(pages) || pages.length > 500 || !pages.every((p) => UUID.test(p))) throw new Error("Something went wrong. Please try again.");
    const set = await saveOwnSet(id, user.id, { id: uploadId.toLowerCase(), ext: extOf(fileName), fileName: fileName.slice(0, 200), pages });
    return { ok: true, set };
  } catch (e) {
    return { ok: false, message: message(e) };
  }
}
