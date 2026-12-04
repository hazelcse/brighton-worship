import type { SessionPreview } from "@/app/(app)/sessions/actions";
import { sessionSheetSrc, sessionSheets } from "@/components/sessions/plan-editor";

/** A session's standard set: every songsheet as presentation mode shows them, in order. Runs in the browser. */
export async function standardSet(planId: string, session: SessionPreview, onProgress: (done: number, of: number) => void) {
  const songs = session.plan.flatMap((s) => s.items).filter((i) => i.kind === "song");
  const sheets = sessionSheets(songs, session.sheetKeys);
  const { PDFDocument } = await import("pdf-lib");
  const set = await PDFDocument.create();
  /** The song each page belongs to. */
  const pages: string[] = [];
  // One at a time: some have to be transposed first.
  for (const [i, s] of sheets.entries()) {
    onProgress(i, sheets.length);
    const title = s.item.title || `Song ${i + 1}`;
    try {
      const res = await fetch(sessionSheetSrc(planId, s));
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "It couldn't be loaded.");
      const doc = await PDFDocument.load(await res.arrayBuffer(), { ignoreEncryption: true });
      for (const page of await set.copyPages(doc, doc.getPageIndices())) {
        set.addPage(page);
        pages.push(s.item.id);
      }
    } catch (e) {
      throw new Error(`${title}'s songsheet: ${e instanceof Error ? e.message : "it couldn't be loaded."}`);
    }
  }
  return { pages, save: () => set.save() };
}
