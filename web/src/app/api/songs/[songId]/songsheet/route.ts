import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { majorKey } from "@/lib/session-plan";
import { songsheetDocxInKey, songsheetInKey } from "@/lib/session-songsheets";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A library song's songsheet as a PDF in ?key= (transposed and kept the first time, shared with
 * the setlists), for the song page's key controls. ?download sends it as a download; ?format=docx
 * is the transposed Word file, always a download.
 */
export async function GET(req: Request, { params }: { params: Promise<{ songId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "You are signed out. Please log in again." }, { status: 401 });
  if (!user.can("songs.view") || !user.can("songs.transpose")) {
    return NextResponse.json({ error: "You don't have permission to transpose songsheets." }, { status: 403 });
  }
  const { songId } = await params;
  if (!UUID.test(songId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const query = new URL(req.url).searchParams;
  const key = majorKey(query.get("key"));
  if (!key) return NextResponse.json({ error: "That isn't a key." }, { status: 400 });
  try {
    const word = query.get("format") === "docx" ? await songsheetDocxInKey(songId, key) : null;
    const sheet = word ? { file: word.docx, fileName: word.fileName } : await songsheetInKey(songId, key).then((s) => ({ file: s.pdf, fileName: s.fileName }));
    return new Response(sheet.file, {
      headers: {
        "Content-Type": word ? word.docx.type : "application/pdf",
        "Content-Disposition": `${word || query.has("download") ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(sheet.fileName)}`,
        "X-File-Name": encodeURIComponent(sheet.fileName),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "The songsheet couldn't be made." }, { status: 502 });
  }
}
