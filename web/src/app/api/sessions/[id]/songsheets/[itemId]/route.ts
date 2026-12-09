import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalisePlan, sessionAccess } from "@/lib/sessions";
import { withProjectionAccess } from "@/lib/projection";
import { customSheetPdf, sheetKeysFor, songsheetInKey } from "@/lib/session-songsheets";
import { cleanCustomSheet, isSecondary, publishedSheet, type PlanItem } from "@/lib/session-plan";
import { CAPO_MAX, capoCustomSheet, shapeKey } from "@/lib/capo";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One song of a session as a PDF songsheet in the session's key (transposed and stored the first
 * time). For anyone who can see the session. ?download=1 sends it as a download. ?to=1: for a song
 * that changes key, the sheet in the key it changes to (when the first one doesn't cover it).
 * A song with a published customised songsheet gets that instead (made from the saved plan), unless
 * ?original=1 asks for the library's (the customising page shows it beside the new one).
 * A published session's worship leaders get the song as their revised draft has it, if it has one.
 * ?capo=n (-11 to 11): the viewer's own capo, from presentation mode: the sheet n semitones lower.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string; itemId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "You are signed out. Please log in again." }, { status: 401 });
  const { id, itemId } = await params;
  if (!UUID.test(id) || !UUID.test(itemId)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const db = createAdminClient();
  const [{ data: plan }, { data: item }] = await Promise.all([
    db.from("worship_sessions").select("id, roster_session_id, owner_id, status, draft_plan").eq("id", id).maybeSingle(),
    db
      .from("worship_session_items")
      .select("id, kind, song_id, key, transpose_to, title, bpm, artist, links, sequence, position, section_id, custom_sheet, worship_session_sections!inner(session_id)")
      .eq("id", itemId)
      .eq("worship_session_sections.session_id", id)
      .maybeSingle(),
  ]);
  if (!plan) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // Media teams read the plans on their Projection page too.
  const access = await withProjectionAccess(user, id, plan, await sessionAccess(user, plan));
  // The band sees songsheets once the plan's published; its worship leaders, any time.
  if (!access.canEdit && !(access.canView && plan.status === "published")) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  // The worship leaders' revised draft, if they have one: the song (and its secondary) as it has them.
  let revised: { item: PlanItem; second: PlanItem | null } | null = null;
  if (access.canEdit && plan.status === "published" && Array.isArray(plan.draft_plan)) {
    for (const section of normalisePlan(plan.draft_plan)) {
      const n = section.items.findIndex((i) => i.id === itemId);
      if (n >= 0) revised = { item: section.items[n], second: isSecondary(section.items, n + 1) ? section.items[n + 1] : null };
    }
  }
  if (!revised && (!item || item.kind !== "song")) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (revised && revised.item.kind !== "song") return NextResponse.json({ error: "Not found" }, { status: 404 });
  const song = (revised?.item ?? item) as unknown as PlanItem & { position?: number; section_id?: string };

  const search = new URL(req.url).searchParams;
  const download = search.has("download");
  const capoRaw = Number(search.get("capo") ?? 0);
  const capo = Number.isInteger(capoRaw) && Math.abs(capoRaw) <= CAPO_MAX ? capoRaw : 0;
  const send = (pdf: Blob | ArrayBuffer, fileName: string) =>
    new Response(pdf, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(fileName)}`,
        "X-File-Name": encodeURIComponent(fileName),
        "Cache-Control": "private, no-store",
      },
    });

  try {
    // Only once it's published: the working copy is the worship leaders' until then.
    const custom = search.get("original") === "1" ? null : publishedSheet({ custom_sheet: cleanCustomSheet(song.custom_sheet) ?? undefined });
    if (custom) {
      // Its secondary song, if it has one: straight after it in the same section.
      let second = revised ? revised.second : null;
      if (!revised) {
        const { data: next } = await db
          .from("worship_session_items")
          .select("id, kind, title, key, transpose_to, artist, links, secondary")
          .eq("section_id", song.section_id!)
          .eq("position", song.position! + 1)
          .maybeSingle();
        second = next?.kind === "song" && next.secondary ? (next as unknown as PlanItem) : null;
      }
      const c = capoCustomSheet(song, second, custom, capo);
      const made = await customSheetPdf(c.item, c.second, c.sheet);
      return send(made.pdf, made.fileName);
    }
    if (!song.song_id) return NextResponse.json({ error: "Not found" }, { status: 404 });
    let key = song.key;
    if (search.get("to") === "1") {
      const keys = (await sheetKeysFor([song as { id: string; song_id: string; key: string | null; transpose_to: string | null }]))[song.id];
      if (!keys || keys.length < 2) return NextResponse.json({ error: "This song's songsheet already covers its key change." }, { status: 404 });
      key = keys[1];
    }
    // ?key=: the key as the page has it (maybe not saved yet), for the customising page.
    if (search.get("original") === "1" && search.get("key")) key = search.get("key");
    if (capo) {
      // No key chosen for the song: the capo goes on the key its songsheet's written in.
      if (!key) {
        const { data: v } = await db.from("song_versions").select("keys").eq("song_id", song.song_id).limit(1).maybeSingle();
        key = (v?.keys as string[] | null)?.[0] ?? null;
      }
      key = shapeKey(key, capo) ?? key;
    }
    const sheet = await songsheetInKey(song.song_id, key);
    return send(sheet.pdf, sheet.fileName);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "The songsheet couldn't be made." }, { status: 502 });
  }
}
