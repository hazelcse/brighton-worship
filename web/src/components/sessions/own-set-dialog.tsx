"use client";

import { useEffect, useRef, useState } from "react";
import { previewSession } from "@/app/(app)/sessions/actions";
import { finishOwnSet, ownSetName, startOwnSet } from "@/app/(app)/sessions/own-set-actions";
import { DOCX_MIME, chooseOwnSet, ownSetProblem } from "@/lib/own-set";
import { standardSet } from "@/lib/set-pdf";

/**
 * "Upload own set": the viewer's own edited copy of the session's songsheets (PDF or Word), for them
 * alone to see in presentation mode. One per session: another replaces it. Looks like "Upload your
 * own songsheet" (sheet-upload-dialog.tsx).
 */
export function OwnSetDialog({ planId, name, onClose }: { planId: string; name: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** What it's doing, while it's doing it. */
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  useEffect(() => {
    let live = true;
    ownSetName(planId).then(
      (n) => live && setCurrent(n),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [planId]);

  function choose(f: File | null) {
    if (!f) return;
    setFile(f);
    setError(ownSetProblem(f));
  }

  async function upload() {
    if (!file || busy) return;
    const problem = ownSetProblem(file);
    if (problem) return setError(problem);
    setError(null);
    try {
      // Which song each page of the standard set is: the uploaded set goes by the same page numbers.
      setBusy("Counting the set's pages…");
      const session = await previewSession(planId);
      if (!session) throw new Error("This session can't be opened any more.");
      const { pages } = await standardSet(planId, session, (n, of) => setBusy(`Counting the set's pages… ${n + 1} of ${of}`));
      setBusy("Uploading…");
      const start = await startOwnSet(planId, { name: file.name, size: file.size });
      if (!start.ok) throw new Error(start.message);
      const pdf = /\.pdf$/i.test(file.name);
      const sent = await fetch(start.url, { method: "PUT", body: file, headers: { "Content-Type": pdf ? "application/pdf" : DOCX_MIME } });
      if (!sent.ok) throw new Error("The file couldn't be uploaded. Please try again.");
      if (!pdf) setBusy("Turning it into a PDF…");
      const r = await finishOwnSet(planId, start.uploadId, file.name, pages);
      if (!r.ok) throw new Error(r.message);
      // The new set is what presentation mode opens on, even if Standard was chosen before.
      chooseOwnSet();
      setDone(await pageNote(planId, r.set.id, pages.length));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby="own-set-title"
      onClose={onClose}
      onCancel={(e) => busy && e.preventDefault()}
      onClick={(e) => e.target === ref.current && !busy && ref.current?.close()}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-surface p-0 text-foreground shadow-2xl"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          upload();
        }}
        className="space-y-4 p-5"
      >
        <div>
          <h2 id="own-set-title" className="font-display text-xl font-semibold">
            Upload own set
          </h2>
          <p className="mt-1 text-sm text-muted">
            Your own edited copy of {name}&apos;s songsheets, for you alone to see in presentation mode. Keep each song on the same page numbers as the
            downloaded set, so the sequences match.
          </p>
        </div>
        {done ? (
          <p role="status" className="text-sm">
            {done}
          </p>
        ) : (
          <>
            {current && <p className="text-sm text-muted [overflow-wrap:anywhere]">This replaces the one you uploaded before: {current}</p>}
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                if (!busy) choose(e.dataTransfer.files[0] ?? null);
              }}
              className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border-2 border-dashed px-4 py-6 text-center text-sm transition ${
                dragging ? "border-accent bg-accent/5" : "border-border hover:border-accent/50"
              }`}
            >
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="text-muted" aria-hidden>
                <path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
              </svg>
              <span className="max-w-full truncate font-medium">{file ? file.name : "Choose a PDF or Word (.docx) file"}</span>
              <span className="text-muted">{file ? "Click to choose a different file" : "or drag it here"}</span>
              <input type="file" accept={`.pdf,.docx,application/pdf,${DOCX_MIME}`} disabled={Boolean(busy)} onChange={(e) => choose(e.target.files?.[0] ?? null)} className="sr-only" />
            </label>
          </>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex items-center justify-end gap-2">
          {busy && (
            <p role="status" className="mr-auto min-w-0 text-sm text-muted">
              {busy}
            </p>
          )}
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => ref.current?.close()}
            className={`h-9 rounded-lg px-4 text-sm font-medium disabled:opacity-40 ${done ? "bg-ink text-ink-foreground hover:bg-ink/90" : "border border-border hover:border-accent/50"}`}
          >
            {done ? "Done" : "Cancel"}
          </button>
          {!done && (
            <button type="submit" disabled={!file || Boolean(busy) || Boolean(file && ownSetProblem(file))} className="h-9 rounded-lg bg-ink px-4 text-sm font-medium text-ink-foreground hover:bg-ink/90 disabled:opacity-40">
              Upload
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}

/** Says it's uploaded, and whether its page count differs from the standard set's. */
async function pageNote(planId: string, setId: string, standard: number): Promise<string> {
  const saved = "Uploaded. Switch between it and the standard set in presentation mode.";
  try {
    const { PDFDocument } = await import("pdf-lib");
    const res = await fetch(`/api/sessions/${planId}/own-set?v=${setId}`);
    const n = (await PDFDocument.load(await res.arrayBuffer(), { ignoreEncryption: true })).getPageCount();
    return n === standard ? saved : `${saved} It has ${n} page${n === 1 ? "" : "s"} and the standard set has ${standard}, so some sequences may not match the page you're on.`;
  } catch {
    return saved;
  }
}
