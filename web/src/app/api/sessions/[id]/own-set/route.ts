import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { sessionAccess } from "@/lib/sessions";
import { ownSetUrl } from "@/lib/session-sets";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The viewer's own uploaded set for this session, as a PDF (sent on to storage: it can be over the host's response limit). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "You are signed out. Please log in again." }, { status: 401 });
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { data: plan } = await createAdminClient().from("worship_sessions").select("id, roster_session_id, owner_id, status").eq("id", id).maybeSingle();
  if (!plan || !(await sessionAccess(user, plan)).canView) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const url = await ownSetUrl(id, user.id);
  if (!url) return NextResponse.json({ error: "Your set isn't available any more. Uploaded sets are deleted 30 days after the session." }, { status: 404 });
  return NextResponse.redirect(url, { status: 307, headers: { "Cache-Control": "private, no-store" } });
}
