"use server";

import { getCurrentUser } from "@/lib/auth";
import { cleanCapos } from "@/lib/capo";
import { caposOf, saveCapos } from "@/lib/session-capos";
import { sessionAccess } from "@/lib/sessions";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether the viewer has set any capo on this session (the ⋮ says "Capo Config" then, not "Add capo"). */
export async function hasCapos(id: string): Promise<boolean> {
  try {
    const user = await getCurrentUser();
    if (!user || !UUID.test(id)) return false;
    return Object.keys(await caposOf(id, user.id)).length > 0;
  } catch {
    return false;
  }
}

/** "Add capo": the viewer's own capos on this session's songs, for them alone, in presentation mode. */
export async function setCapos(id: string, capos: Record<string, number>): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const user = await getCurrentUser();
    if (!user) return { ok: false, message: "You are signed out. Please log in again." };
    const { data: plan } = UUID.test(id) ? await createAdminClient().from("worship_sessions").select("id, roster_session_id, owner_id, status").eq("id", id).maybeSingle() : { data: null };
    if (!plan || !(await sessionAccess(user, plan)).canView) return { ok: false, message: "This session can't be opened any more." };
    await saveCapos(id, user.id, cleanCapos(capos));
    return { ok: true };
  } catch {
    return { ok: false, message: "Your capos couldn't be saved. Try again." };
  }
}
