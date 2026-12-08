"use client";

import { useRef, useState, useTransition } from "react";
import { deleteSong } from "@/app/(app)/songs/actions";

/**
 * "Delete song" with a confirmation step. Shown only to people allowed to delete songs.
 * variant "card": the Delete song card (from 640px). "icon": a bare bin for the phones' top toolbar.
 */
export function DeleteSongButton({ songId, title, variant = "card" }: { songId: string; title: string; variant?: "card" | "icon" }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const open = () => {
    setError(null);
    ref.current?.showModal();
  };

  const dialog = (
    <dialog
      ref={ref}
      aria-labelledby="confirm-delete-song"
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl bg-surface p-0 text-foreground shadow-2xl"
      onClick={(e) => e.target === ref.current && !pending && ref.current?.close()}
    >
      <div className="space-y-4 p-6">
        <h2 id="confirm-delete-song" className="break-words text-lg font-semibold">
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

  if (variant === "icon") {
    return (
      <>
        <button
          type="button"
          onClick={open}
          aria-label="Delete song"
          title="Delete song"
          className="flex size-9 items-center justify-center rounded-lg text-foreground"
        >
          <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
          </svg>
        </button>
        {dialog}
      </>
    );
  }

  return (
    // Heading and top padding as the Details and Songsheet cards (2 Dec 2026).
    <section aria-labelledby="delete-song-title" className="space-y-2 rounded-xl border border-red-200 bg-surface p-4 pt-3 sm:p-5 sm:pt-4">
      <h2 id="delete-song-title" className="text-base font-semibold">
        Delete song
      </h2>
      <p className="text-sm text-muted">Removes the song, its songsheet, preview and links from the library.</p>
      <button
        type="button"
        onClick={open}
        className="rounded-lg border border-red-300 px-3 py-1.5 text-sm font-medium text-danger hover:bg-red-50"
      >
        Delete song
      </button>
      {dialog}
    </section>
  );
}
