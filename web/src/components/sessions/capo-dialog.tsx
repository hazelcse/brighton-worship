"use client";

import { useEffect, useRef, useState } from "react";
import { previewSession } from "@/app/(app)/sessions/actions";
import { setCapos } from "@/app/(app)/sessions/capo-actions";
import { CAPO_MAX, capoLabel, shapeKey, type Capos } from "@/lib/capo";
import { keyLabel, withSecondariesJoined, type PlanItem } from "@/lib/session-plan";

/**
 * "Add capo": the viewer's own capo on each of the session's songs, for them alone. + is a fret up the
 * neck: +3 shows that song's songsheets 3 semitones lower in presentation mode; − below 0 shows them
 * higher. Nothing else changes: the session, its key, and everyone else's view of it stay as they are.
 * Looks like "Upload own set" (own-set-dialog.tsx). `onSaved`: whether any capo is set now.
 */
export function CapoDialog({ planId, onClose, onSaved }: { planId: string; onClose: () => void; onSaved?: (any: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [songs, setSongs] = useState<PlanItem[] | null>(null);
  const [capos, setLocal] = useState<Capos>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  useEffect(() => {
    let live = true;
    previewSession(planId).then(
      (s) => {
        if (!live) return;
        if (!s) return setError("This session can't be opened any more.");
        // A song and its secondary song are one, as in presentation mode.
        setSongs(
          withSecondariesJoined(s.plan)
            .flatMap((sec) => sec.items)
            .filter((i) => i.kind === "song"),
        );
        setLocal(s.capos);
      },
      () => live && setError("The songs couldn't be loaded. Try again."),
    );
    return () => {
      live = false;
    };
  }, [planId]);

  const bump = (id: string, by: number) =>
    setLocal((c) => {
      const n = Math.max(-CAPO_MAX, Math.min(CAPO_MAX, (c[id] ?? 0) + by));
      const rest = { ...c };
      delete rest[id];
      return n ? { ...rest, [id]: n } : rest;
    });

  async function save() {
    if (saving || !songs) return;
    setSaving(true);
    setError(null);
    // Only this session's songs (one taken out since keeps no capo).
    const ids = new Set(songs.map((s) => s.id));
    const r = await setCapos(planId, Object.fromEntries(Object.entries(capos).filter(([id]) => ids.has(id)))).catch(() => ({ ok: false as const, message: "Your capos couldn't be saved. Try again." }));
    setSaving(false);
    if (r.ok) {
      onSaved?.(Object.keys(capos).some((id) => ids.has(id)));
      ref.current?.close();
    }
    else setError(r.message);
  }

  const step = "flex size-8 items-center justify-center rounded-full border border-border text-base leading-none enabled:hover:border-accent/50 disabled:opacity-40";
  return (
    <dialog
      ref={ref}
      aria-labelledby="capo-title"
      onClose={onClose}
      onCancel={(e) => saving && e.preventDefault()}
      onClick={(e) => e.target === ref.current && !saving && ref.current?.close()}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-surface p-0 text-foreground shadow-2xl"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        className="space-y-4 p-5"
      >
        <h2 id="capo-title" className="font-display text-xl font-semibold">
          Capo configuration
        </h2>
        {!songs && !error && (
          <p role="status" className="text-sm text-muted">
            Loading the songs…
          </p>
        )}
        {songs && !songs.length && <p className="text-sm text-muted">No songs planned yet.</p>}
        {songs && songs.length > 0 && (
          <ul className="-mx-1 max-h-[55vh] divide-y divide-border overflow-y-auto">
            {songs.map((s, i) => {
              const n = capos[s.id] ?? 0;
              const key = keyLabel(s.key, s.transpose_to);
              const shape = n && s.key ? shapeKey(s.key, n) : null;
              // A worship leader's own PDF songsheet can't be transposed.
              const fixed = Boolean(s.sheet && !s.song_id && !s.sheet.transposable);
              return (
                <li key={s.id} className="flex items-center gap-3 px-1 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {i + 1}. {s.title || "Song to be chosen"}
                    </p>
                    <p className="text-xs text-muted">
                      {fixed ? "PDF songsheet: can't be transposed" : [key && `Key ${key}`, shape && `Songsheet in ${shape}`].filter(Boolean).join(" · ") || "No key yet"}
                    </p>
                  </div>
                  <button type="button" aria-label={`${s.title || "Song"}: capo down`} disabled={saving || fixed || n <= -CAPO_MAX} onClick={() => bump(s.id, -1)} className={step}>
                    −
                  </button>
                  <span aria-live="polite" className={`w-8 text-center text-sm font-semibold tabular-nums ${n ? "text-orange-500" : "text-muted"}`}>
                    {capoLabel(n) ?? "0"}
                  </span>
                  <button type="button" aria-label={`${s.title || "Song"}: capo up`} disabled={saving || fixed || n >= CAPO_MAX} onClick={() => bump(s.id, 1)} className={step}>
                    +
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex items-center justify-end gap-2">
          {Object.keys(capos).length > 0 && (
            <button type="button" disabled={saving} onClick={() => setLocal({})} className="mr-auto h-9 rounded-lg px-2 text-sm text-muted hover:text-foreground disabled:opacity-40">
              Clear all
            </button>
          )}
          <button type="button" disabled={saving} onClick={() => ref.current?.close()} className="h-9 rounded-lg border border-border px-4 text-sm font-medium hover:border-accent/50 disabled:opacity-40">
            Cancel
          </button>
          <button type="submit" disabled={!songs || saving} className="h-9 rounded-lg bg-ink px-4 text-sm font-medium text-ink-foreground hover:bg-ink/90 disabled:opacity-40">
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
