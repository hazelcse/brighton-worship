import "server-only";
import { cleanCapos, type Capos } from "@/lib/capo";
import { createAdminClient } from "@/lib/supabase/admin";

/** A person's capos on a session's songs (lib/capo.ts); {} for none. */
export async function caposOf(sessionId: string, memberId: string): Promise<Capos> {
  const { data } = await createAdminClient().from("session_capos").select("capos").eq("session_id", sessionId).eq("member_id", memberId).maybeSingle();
  return cleanCapos(data?.capos);
}

/** Replaces a person's capos on a session (none: their row goes). */
export async function saveCapos(sessionId: string, memberId: string, capos: Capos): Promise<void> {
  const db = createAdminClient();
  const clean = cleanCapos(capos);
  const { error } = Object.keys(clean).length
    ? await db.from("session_capos").upsert({ session_id: sessionId, member_id: memberId, capos: clean, updated_at: new Date().toISOString() })
    : await db.from("session_capos").delete().eq("session_id", sessionId).eq("member_id", memberId);
  if (error) throw error;
}

/** Duplicating a session: the person's capos, moved onto the copy's songs (`ids`: old item id -> new). */
export async function copyCapos(fromId: string, toId: string, memberId: string, ids: Map<string, string>): Promise<void> {
  const capos = await caposOf(fromId, memberId);
  const moved = Object.fromEntries(Object.entries(capos).flatMap(([id, n]) => (ids.has(id) ? [[ids.get(id)!, n]] : [])));
  if (Object.keys(moved).length) await saveCapos(toId, memberId, moved);
}
