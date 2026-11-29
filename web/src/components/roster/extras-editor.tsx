"use client";

import { useState, useTransition } from "react";
import { setSessionExtras } from "@/app/(app)/roster/actions";
import { ROLE_LABEL, formatDate } from "@/lib/roster";
import type { AssignmentRow, SessionRow } from "@/lib/roster-data";
import { EXTRA_KINDS, EXTRA_PART_LABEL, candidatesFor, extraCounts, readSessionExtras, type SessionExtras } from "@/lib/session-extras";
import type { EditPerson } from "./cell-editor";

const select =
  "h-10 w-full min-w-0 rounded-lg border border-border bg-surface px-3 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/20";

/**
 * The lead: who does pre-service and ministry time at one session (Youth Worship). Only people in
 * that session's band can be picked; each shows how many of these they have in the roster so far.
 */
export function ExtrasEditor({
  rosterId,
  session,
  sessions,
  assignments,
  people,
  onClose,
}: {
  rosterId: string;
  session: SessionRow;
  sessions: SessionRow[];
  assignments: AssignmentRow[];
  people: EditPerson[];
  onClose: () => void;
}) {
  const [extras, setExtras] = useState<SessionExtras>(() => readSessionExtras(session.extras));
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const skills = new Map(people.map((p) => [p.id, p.instruments]));
  const band = assignments
    .filter((a) => a.session_id === session.id)
    .map((a) => ({ member: a.member_id, role: a.role, skills: skills.get(a.member_id) ?? [], name: a.name }));
  // Pre-service + ministry time so far in the roster, without this session's (it's being changed).
  const counts = extraCounts(sessions.filter((s) => s.id !== session.id));
  const set = (kind: keyof SessionExtras, i: number, member: string | null) =>
    setExtras((x) => ({ ...x, [kind]: (x[kind] ?? []).map((p, j) => (j === i ? { ...p, member } : p)) }));
  const save = () =>
    start(async () => {
      setError(null);
      const r = await setSessionExtras(rosterId, session.id, extras);
      if (r.ok) onClose();
      else setError(r.message);
    });

  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm text-muted">
          {session.name} · {formatDate(session.date, { weekday: "short", day: "numeric", month: "short" })}
        </p>
        <h2 className="font-display text-2xl font-semibold">Pre-service and ministry time</h2>
        <p className="mt-1 text-sm text-muted">From the band serving that day. These don&apos;t count as extra services.</p>
      </div>
      {EXTRA_KINDS.map(({ value: kind, label }) => {
        const picks = extras[kind] ?? [];
        if (!picks.length) return null;
        return (
          <fieldset key={kind} className="space-y-2">
            <legend className="mb-1 text-sm font-semibold">{label}</legend>
            {picks.map((p, i) => {
              const can = candidatesFor(p.part, band);
              const takenHere = new Set(picks.filter((_, j) => j !== i).map((x) => x.member));
              return (
                <label key={i} className="grid grid-cols-[8rem_1fr] items-center gap-3 text-sm max-sm:grid-cols-1 max-sm:gap-1">
                  <span className="text-muted">{EXTRA_PART_LABEL[p.part]}</span>
                  <select value={p.member ?? ""} onChange={(e) => set(kind, i, e.target.value || null)} className={select}>
                    <option value="">— Nobody —</option>
                    {band
                      .filter((b) => can.includes(b.member))
                      .map((b) => (
                        <option key={b.member} value={b.member} disabled={takenHere.has(b.member)}>
                          {b.name} ({ROLE_LABEL[b.role] ?? b.role}) · {counts.get(b.member) ?? 0} so far
                        </option>
                      ))}
                  </select>
                </label>
              );
            })}
          </fieldset>
        );
      })}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <button type="button" disabled={pending} onClick={save} className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-ink-foreground hover:bg-ink/90 disabled:opacity-60">
          {pending ? "Saving…" : "Save change"}
        </button>
        <button type="button" onClick={onClose} className="text-sm text-muted">
          Cancel
        </button>
      </div>
    </div>
  );
}
