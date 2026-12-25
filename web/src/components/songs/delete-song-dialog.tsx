"use client";

import { useId, useRef, useState, useTransition } from "react";
import { deleteSong } from "@/app/(app)/songs/actions";

/** The "Delete song?" confirmation, opened by its id from the song page's ⋮. Only for people allowed to delete songs. */
export function DeleteSongDialog({ id, songId, title }: { id: string; songId: string; title: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <dialog
      ref={ref}
      id={id}
      aria-labelledby={headingId}
      onClose={() => setError(null)}
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl bg-surface p-0 text-foreground shadow-2xl"
      onClick={(e) => e.target === ref.current && !pending && ref.current?.close()}
    >
      <div className="space-y-4 p-6">
        <h2 id={headingId} className="break-words text-lg font-semibold">
          Delete “{title}”?
        </h2>
        <p className="text-sm text-muted">
          The song, its songsheet file, preview, reference links and key instruments are removed permanently. This can&apos;t be undone.
        </p>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-3">
          <button type="button" disabled={pending} onClick={() => ref.current?.close()} className="text-sm text-muted">
            Cancel
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await deleteSong(songId);
                if (r && !r.ok) setError(r.message);
              })
            }
            className="rounded-lg bg-danger px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {pending ? "Deleting…" : "Delete song"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
