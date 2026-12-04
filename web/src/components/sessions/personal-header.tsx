"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { renamePersonalSession, savePersonalBand } from "@/app/(app)/sessions/personal-actions";
import { PERSONAL_PARTS, UNTITLED_SESSION, cleanPersonalBand, type PersonalBandMember } from "@/lib/personal-session";
import { ROLE_SHORT } from "@/lib/roster";

/** A personal session's title: tap to type a new one (Enter or tapping away saves it, Esc doesn't). */
export function PersonalTitle({ planId, name }: { planId: string; name: string }) {
  const [typing, setTyping] = useState<string | null>(null);
  /** The name just saved, shown until the page's own catches up. */
  const [saved, setSaved] = useState(name);
  const [known, setKnown] = useState(name);
  const [error, setError] = useState<string | null>(null);
  // Enter or Esc takes the box away, which can also blur it: only the first counts.
  const done = useRef(false);
  if (known !== name) {
    setKnown(name);
    setSaved(name);
  }
  const finish = async (value: string | null) => {
    if (done.current) return;
    done.current = true;
    setTyping(null);
    const next = value === null ? saved : value.trim().slice(0, 120) || UNTITLED_SESSION;
    if (next === saved) return;
    const before = saved;
    setSaved(next);
    setError(null);
    const res = await renamePersonalSession(planId, next).catch(() => ({ ok: false as const, message: "Couldn't save the name. Try again." }));
    if (!res.ok) {
      setSaved(before);
      setError(res.message);
    }
  };
  const text = "font-display text-xl font-semibold sm:text-3xl";
  return (
    <div className="min-w-0 max-w-full">
      <h1 className={`min-w-0 [overflow-wrap:anywhere] ${text}`}>
        {typing === null ? (
          <button
            type="button"
            title="Rename"
            onClick={() => {
              done.current = false;
              // An untitled one starts from nothing.
              setTyping(saved === UNTITLED_SESSION ? "" : saved);
            }}
            className={`cursor-text text-left ${saved === UNTITLED_SESSION ? "text-muted" : ""}`}
          >
            {saved}
          </button>
        ) : (
          <input
            autoFocus
            value={typing}
            maxLength={120}
            placeholder={UNTITLED_SESSION}
            aria-label="Session name"
            onChange={(e) => setTyping(e.target.value)}
            // Just the blinking cursor, at the end of the name.
            onFocus={(e) => e.target.setSelectionRange(e.target.value.length, e.target.value.length)}
            onBlur={() => void finish(typing)}
            onKeyDown={(e) => {
              // Enter while composing (Chinese) picks a character.
              if (e.key === "Enter" && !e.nativeEvent.isComposing) void finish(typing);
              if (e.key === "Escape") void finish(null);
            }}
            className={`field-sizing-content min-w-48 max-w-full cursor-text bg-transparent caret-foreground outline-none placeholder:text-muted ${text}`}
          />
        )}
      </h1>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** "No band" and a +, or the band in a toggle like a rostered session's, with a pencil to change it. */
export function PersonalBand({ planId, band }: { planId: string; band: PersonalBandMember[] }) {
  const [editing, setEditing] = useState(false);
  const label = band.length ? "Edit band" : "Add a band";
  const button = (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => setEditing(true)}
      className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-foreground/5 hover:text-foreground"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {band.length ? (
          <>
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
          </>
        ) : (
          <path d="M12 5v14M5 12h14" />
        )}
      </svg>
    </button>
  );
  return (
    <div className="band text-sm">
      {band.length ? (
        <div className="relative">
          <details className="py-2.5">
            <summary className="w-fit cursor-pointer font-medium max-sm:text-[13px]">Band ({band.length})</summary>
            <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 max-sm:grid-cols-[repeat(2,auto)] max-sm:justify-around">
              {band.map((m, i) => (
                <li key={i} className="flex min-w-0 items-baseline gap-2">
                  <span className="w-10 shrink-0 text-xs font-semibold text-muted sm:w-14">{ROLE_SHORT[m.role] ?? m.role}</span>
                  <span className="min-w-0 [overflow-wrap:anywhere] max-sm:text-xs">{m.name}</span>
                </li>
              ))}
            </ul>
          </details>
          {/* Beside the toggle, not in it. */}
          <div className="absolute left-28 top-1">{button}</div>
        </div>
      ) : (
        <div className="flex items-center gap-1 py-1">
          <span className="font-medium text-muted max-sm:text-[13px]">No band</span>
          {button}
        </div>
      )}
      {editing && <BandDialog planId={planId} band={band} onClose={() => setEditing(false)} />}
    </div>
  );
}

/** Who plays what, typed in: a box per part, + for more than one person on it. */
function BandDialog({ planId, band, onClose }: { planId: string; band: PersonalBandMember[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [rows, setRows] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(
      PERSONAL_PARTS.map((p) => {
        const names = band.filter((m) => m.role === p.value).map((m) => m.name);
        return [p.value, names.length ? names : [""]];
      }),
    ),
  );
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  const save = () =>
    start(async () => {
      setError(null);
      const next = cleanPersonalBand(Object.entries(rows).flatMap(([role, names]) => names.map((name) => ({ role, name }))));
      const res = await savePersonalBand(planId, next).catch(() => ({ ok: false as const, message: "Couldn't save the band. Try again." }));
      if (res.ok) ref.current?.close();
      else setError(res.message);
    });
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="personal-band-title"
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-surface p-0 text-foreground shadow-2xl"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        className="max-h-[85dvh] space-y-4 overflow-y-auto p-6"
      >
        <div className="flex items-center justify-between">
          <h2 id="personal-band-title" className="text-lg font-semibold">
            Band
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={() => ref.current?.close()}
            className="-mr-2 inline-flex size-9 items-center justify-center rounded-lg text-muted hover:text-foreground"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="space-y-3">
          {PERSONAL_PARTS.map((p) => (
            <div key={p.value} className="space-y-1">
              <span className="text-xs font-medium text-muted">{p.label}</span>
              {rows[p.value]!.map((name, i, all) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    value={name}
                    maxLength={80}
                    aria-label={`${p.label}${all.length > 1 ? ` ${i + 1}` : ""}`}
                    placeholder="Name"
                    onChange={(e) => setRows((r) => ({ ...r, [p.value]: r[p.value]!.map((n, j) => (j === i ? e.target.value : n)) }))}
                    className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/20"
                  />
                  {i === all.length - 1 ? (
                    <button
                      type="button"
                      aria-label={`Add another: ${p.label}`}
                      title="Add another"
                      disabled={all.length >= 8}
                      onClick={() => setRows((r) => ({ ...r, [p.value]: [...r[p.value]!, ""] }))}
                      className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-lg text-muted hover:bg-background hover:text-foreground disabled:opacity-40"
                    >
                      +
                    </button>
                  ) : (
                    <span aria-hidden className="size-9 shrink-0" />
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end">
          <button type="submit" disabled={pending} className="inline-flex h-9 items-center rounded-lg bg-ink px-3 text-sm font-medium text-ink-foreground hover:bg-ink/90 disabled:opacity-60">
            {pending ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
