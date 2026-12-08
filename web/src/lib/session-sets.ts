import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { DOCX_MIME, OWN_SET_MAX_BYTES, type OwnSet } from "@/lib/own-set";
import { workerFetch, workerFile } from "@/lib/worker";

/**
 * A person's own edited copy of a session's set (see lib/own-set.ts): one per person per session,
 * only they see it. The file goes straight from the browser to the private songsheets bucket (the
 * host caps requests at 4.5 MB), in session-sets/<session id>/<member id>/; a .docx is then turned
 * into a PDF. Deleted 30 days after the session's date.
 */

const BUCKET = "songsheets";
const ROOT = "session-sets";
const KEEP_DAYS = 30;
const folder = (sessionId: string, memberId: string) => `${ROOT}/${sessionId}/${memberId}`;

/** null: none (or the table isn't there yet). */
export async function ownSetOf(sessionId: string, memberId: string): Promise<OwnSet | null> {
  const { data } = await createAdminClient().from("session_own_sets").select("id, file_name, pages").eq("session_id", sessionId).eq("member_id", memberId).maybeSingle();
  return data ? { id: data.id as string, fileName: data.file_name as string, pages: Array.isArray(data.pages) ? (data.pages as string[]) : [] } : null;
}

/** Where the browser sends the file. */
export async function ownSetUploadUrl(sessionId: string, memberId: string, ext: "pdf" | "docx"): Promise<{ id: string; url: string }> {
  const id = crypto.randomUUID();
  const { data, error } = await createAdminClient().storage.from(BUCKET).createSignedUploadUrl(`${folder(sessionId, memberId)}/${id}.${ext}`);
  if (error) throw new Error("The upload couldn't be started. Please try again.");
  return { id, url: data.signedUrl };
}

/** Check an uploaded file, make it a PDF, and have it replace the person's set. Throws with a message fit to show. */
export async function saveOwnSet(sessionId: string, memberId: string, up: { id: string; ext: "pdf" | "docx"; fileName: string; pages: string[] }): Promise<OwnSet> {
  const db = createAdminClient();
  const store = db.storage.from(BUCKET);
  const dir = folder(sessionId, memberId);
  const path = `${dir}/${up.id}.${up.ext}`;
  try {
    const { data: blob } = await store.download(path);
    if (!blob) throw new Error("The file didn't arrive. Please try again.");
    if (blob.size > OWN_SET_MAX_BYTES) throw new Error("This file is larger than 10 MB.");
    const head = new TextDecoder().decode(await blob.slice(0, 5).arrayBuffer());
    if (up.ext === "pdf") {
      if (head !== "%PDF-") throw new Error("This doesn't look like a PDF. Try exporting it as a PDF again.");
    } else {
      if (head.slice(0, 2) !== "PK") throw new Error("This doesn't look like a Word (.docx) file. Open it in Word and Save As .docx or PDF.");
      const pdf = await docxToPdf(new Blob([blob], { type: DOCX_MIME }));
      const { error } = await store.upload(`${dir}/${up.id}.pdf`, pdf, { contentType: "application/pdf", upsert: true });
      if (error) throw new Error("The PDF couldn't be saved (it may be larger than 10 MB). Please try again.");
    }
    const { error } = await db
      .from("session_own_sets")
      .upsert({ session_id: sessionId, member_id: memberId, id: up.id, file_name: up.fileName, pages: up.pages, created_at: new Date().toISOString() }, { onConflict: "session_id,member_id" });
    if (error) throw new Error("Your set couldn't be saved. Please try again.");
  } catch (e) {
    // The set they had stays.
    await store.remove([path, `${dir}/${up.id}.pdf`]);
    throw e;
  }
  // The set before this one, its Word original, and uploads that were never finished.
  const { data: files } = await store.list(dir, { limit: 1000 });
  const old = (files ?? []).filter((f) => f.name !== `${up.id}.pdf`).map((f) => `${dir}/${f.name}`);
  if (old.length) await store.remove(old);
  return { id: up.id, fileName: up.fileName, pages: up.pages };
}

async function docxToPdf(docx: Blob): Promise<ArrayBuffer | Uint8Array> {
  const body = () => {
    const form = new FormData();
    form.append("file", docx, "set.docx");
    return form;
  };
  try {
    return await workerFile("/docx-to-pdf", body(), "The Word file couldn't be turned into a PDF.", 150_000);
  } catch (e) {
    // An older worker image without this endpoint: the one for songsheets makes a PDF too.
    if (!(e instanceof Error) || !/\(404\)|Not Found/i.test(e.message)) throw e;
    const r = await workerFetch<{ pdf_base64: string }>("/session-sheet", { method: "POST", body: body() }, 150_000);
    return Uint8Array.from(Buffer.from(r.pdf_base64, "base64"));
  }
}

/**
 * Copy the person's set onto another session (a duplicated one), as a set of its own: a new id and
 * its own file, nothing shared. `items`: each song's old id -> its id in the copy (a page of a song
 * not in the copy stays with the song before it, as it would for one taken out). Returns the old and
 * new set ids, or null when they have none.
 */
export async function copyOwnSet(fromId: string, toId: string, memberId: string, items: Map<string, string>): Promise<{ from: string; to: string } | null> {
  const set = await ownSetOf(fromId, memberId);
  if (!set) return null;
  const db = createAdminClient();
  const store = db.storage.from(BUCKET);
  const id = crypto.randomUUID();
  const path = `${folder(toId, memberId)}/${id}.pdf`;
  const { error: copyErr } = await store.copy(`${folder(fromId, memberId)}/${set.id}.pdf`, path);
  if (copyErr) throw copyErr;
  const { error } = await db
    .from("session_own_sets")
    .insert({ session_id: toId, member_id: memberId, id, file_name: set.fileName, pages: set.pages.map((p) => items.get(p) ?? "") });
  if (error) {
    await store.remove([path]);
    throw error;
  }
  return { from: set.id, to: id };
}

/** A short-lived address for the person's set, or null if there's none. */
export async function ownSetUrl(sessionId: string, memberId: string): Promise<string | null> {
  const set = await ownSetOf(sessionId, memberId);
  if (!set) return null;
  const { data } = await createAdminClient().storage.from(BUCKET).createSignedUrl(`${folder(sessionId, memberId)}/${set.id}.pdf`, 300);
  return data?.signedUrl ?? null;
}

/** Delete the sets of sessions more than 30 days past, or that no longer exist. A personal session has no date: its sets stay as long as it does. */
export async function purgeOwnSets(): Promise<void> {
  const db = createAdminClient();
  const store = db.storage.from(BUCKET);
  const { data: folders } = await store.list(ROOT, { limit: 1000 });
  const ids = (folders ?? []).map((f) => f.name).filter((n) => /^[0-9a-f-]{36}$/i.test(n));
  if (!ids.length) return;
  const { data: sessions, error } = await db.from("worship_sessions").select("id, date").in("id", ids);
  if (error) return;
  const cutoff = new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
  const dates = new Map((sessions ?? []).map((s) => [s.id as string, s.date as string | null]));
  for (const id of ids) {
    const date = dates.get(id);
    if (date === null || (date && date >= cutoff)) continue;
    const { data: members } = await store.list(`${ROOT}/${id}`, { limit: 1000 });
    for (const m of members ?? []) {
      const { data: files } = await store.list(`${ROOT}/${id}/${m.name}`, { limit: 1000 });
      const paths = (files ?? []).map((f) => `${ROOT}/${id}/${m.name}/${f.name}`);
      if (paths.length) await store.remove(paths);
    }
    await db.from("session_own_sets").delete().eq("session_id", id);
  }
}
