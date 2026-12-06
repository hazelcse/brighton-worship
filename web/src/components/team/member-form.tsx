"use client";

import { startTransition, useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import type { MemberFormState } from "@/app/(app)/team/actions";
import { rolesNoun, teamRoles, type TeamConfig } from "@/lib/team-config";
import { BirthdayField } from "@/components/birthday-field";

const input =
  "w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm font-normal outline-none focus:border-accent focus:ring-2 focus:ring-accent/20";

export type MemberDefaults = {
  name: string;
  email: string;
  instruments: string[];
  /** Instruments they play but shouldn't be rostered for (teams with personal rules). */
  noRosterRoles?: string[];
  emPercent: number | null;
  gender: "male" | "female" | null;
  /** "MM-DD", or null if not set. */
  birthday?: string | null;
  serves: "both" | "sunday" | "pnp";
  /** Edit only: whether they can sign in and get rostered / emailed. */
  isActive?: boolean;
};

const SERVES = [
  ["sunday", "Sunday services"],
  ["pnp", "P&P"],
] as const;

const pill = "rounded-full border px-3 py-1.5 text-sm transition";
const pillOn = "border-accent bg-accent/10 text-accent";
const pillOff = "border-border";

/**
 * What they play: only their own instruments (or roles) show, as pills. "+" picks which those are.
 * With personal rules, clicking a pill turns it orange or plain: orange = rostered for it; plain =
 * they can play it (and can be put there by hand) but the roster generator leaves them off it.
 */
function InstrumentsField({
  roles,
  noun,
  defaults,
  rules,
}: {
  roles: { value: string; label: string }[];
  noun: string;
  defaults?: { instruments: string[]; noRosterRoles?: string[] };
  rules: boolean;
}) {
  const [plays, setPlays] = useState<string[]>(defaults?.instruments ?? []);
  const [off, setOff] = useState<string[]>(defaults?.noRosterRoles ?? []);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  const shown = roles.filter((r) => plays.includes(r.value));
  const togglePlays = (v: string) => {
    // Newly added parts start orange (rostered); removed ones drop out of the "not rostered" list.
    setPlays((p) => (p.includes(v) ? p.filter((x) => x !== v) : [...p, v]));
    setOff((o) => o.filter((x) => x !== v));
  };

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{noun}</legend>
      {plays.map((v) => (
        <input key={v} type="hidden" name="instruments" value={v} />
      ))}
      {rules && (
        <>
          <input type="hidden" name="no_roster_field" value="1" />
          {off.filter((v) => plays.includes(v)).map((v) => (
            <input key={v} type="hidden" name="no_roster" value={v} />
          ))}
        </>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {shown.map(({ value, label }) => {
          const on = !off.includes(value);
          return rules ? (
            <button
              key={value}
              type="button"
              aria-pressed={on}
              title={on ? "Rostered for this. Click to stop rostering them for it." : "Can play this, but not rostered for it. Click to roster them for it."}
              onClick={() => setOff((o) => (on ? [...o, value] : o.filter((x) => x !== value)))}
              className={`${pill} ${on ? pillOn : `${pillOff} hover:bg-background`} outline-none focus-visible:ring-2 focus-visible:ring-accent/30`}
            >
              {label}
            </button>
          ) : (
            <span key={value} className={`${pill} ${pillOn}`}>
              {label}
            </span>
          );
        })}
        <div ref={ref} className="relative">
          <button
            type="button"
            aria-haspopup="true"
            aria-expanded={open}
            aria-label={`Change ${noun.toLowerCase()}`}
            onClick={() => setOpen((v) => !v)}
            className="grid size-8 place-items-center rounded-full border border-border text-muted outline-none hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-accent/30"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden>
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
          {open && (
            <div role="group" aria-label={noun} className="absolute left-0 top-full z-30 mt-1.5 max-h-72 w-56 overflow-y-auto rounded-xl border border-border bg-surface py-1 shadow-lg">
              {roles.map(({ value, label }) => (
                <label key={value} className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm hover:bg-background">
                  <input type="checkbox" checked={plays.includes(value)} onChange={() => togglePlays(value)} className="size-4 accent-ink" />
                  {label}
                </label>
              ))}
            </div>
          )}
        </div>
        {shown.length === 0 && <span className="text-sm text-muted">None yet</span>}
      </div>
    </fieldset>
  );
}

/** Create or edit a member (root only). */
export function MemberForm({
  action,
  defaults,
  mode,
  groups = [],
  teamConfig,
  end,
}: {
  action: (prev: MemberFormState, formData: FormData) => Promise<MemberFormState>;
  /** Shown at the right end of the Save row (the member page's Delete button). */
  end?: ReactNode;
  defaults?: MemberDefaults;
  mode: "create" | "edit";
  groups?: string[];
  /** The signed-in team: each team's form asks only for what its rosters use (Youth: no EM/CM, no Sunday/P&P). */
  teamConfig?: TeamConfig;
}) {
  const fields = teamConfig?.memberFields ?? { ministry: true, serves: true, rules: true };
  const roles = teamRoles(teamConfig);
  // What was last sent, so "Yes, link" can send it again (the form clears itself after each send).
  const sent = useRef<FormData | null>(null);
  const [state, formAction, pending] = useActionState(async (prev: MemberFormState, formData: FormData) => {
    sent.current = formData;
    return action(prev, formData);
  }, { ok: false, message: null });
  // "No, cancel" hides this answer's question (a new send brings a new one).
  const [dismissed, setDismissed] = useState<MemberFormState | null>(null);
  const link = () => {
    if (!sent.current) return;
    const again = new FormData();
    for (const [k, v] of sent.current.entries()) again.append(k, v);
    again.set("link", "yes");
    startTransition(() => formAction(again));
  };
  // The slider runs from EM (left) to CM (right); its value is the CM share.
  const [cm, setCm] = useState(defaults?.emPercent == null ? 0 : 100 - defaults.emPercent);
  const em = 100 - cm;
  const summary = em === 100 ? "EM only" : em === 0 ? "CM only" : `EM ${em}% · CM ${cm}%`;

  return (
    <form action={formAction} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1 text-sm font-medium">
          Name
          <input name="name" required defaultValue={defaults?.name} className={input} />
        </label>
        <label className="space-y-1 text-sm font-medium">
          Email
          <input name="email" type="email" required defaultValue={defaults?.email} className={input} />
        </label>
        {mode === "create" && (
          <label className="space-y-1 text-sm font-medium">
            Permission group
            <select name="group" defaultValue="member" className={`${input} capitalize`}>
              {groups.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Gender</legend>
        <div className="flex gap-2">
          {(["male", "female"] as const).map((g) => (
            <label
              key={g}
              className="cursor-pointer rounded-full border border-border px-4 py-1.5 text-sm capitalize transition has-[:checked]:border-accent has-[:checked]:bg-accent/10 has-[:checked]:text-accent has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/30"
            >
              <input type="radio" name="gender" value={g} defaultChecked={defaults?.gender === g} className="sr-only" />
              {g}
            </label>
          ))}
        </div>
      </fieldset>

      <BirthdayField birthday={defaults?.birthday ?? null} />

      <InstrumentsField roles={roles} noun={rolesNoun(teamConfig)} defaults={defaults} rules={fields.rules} />

      {fields.ministry && (
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Ministry</legend>
        <div className="flex items-center gap-3">
          <span className="text-sm font-semibold">EM</span>
          <input
            type="range"
            name="cm_percent"
            min={0}
            max={100}
            step={5}
            value={cm}
            onChange={(e) => setCm(Number(e.target.value))}
            aria-label="How much they serve EM or CM"
            aria-valuetext={summary}
            className="flex-1 accent-accent"
          />
          <span className="text-sm font-semibold">CM</span>
        </div>
        <p className="text-sm text-muted">{summary}</p>
      </fieldset>
      )}

      {fields.serves && (
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Serves at</legend>
        {/* Tick either or both ("serves_field" tells the save this form has them). */}
        <input type="hidden" name="serves_field" value="1" />
        <div className="flex flex-wrap gap-2">
          {SERVES.map(([value, label]) => (
            <label
              key={value}
              className="cursor-pointer rounded-full border border-border px-3 py-1.5 text-sm transition has-[:checked]:border-accent has-[:checked]:bg-accent/10 has-[:checked]:text-accent has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/30"
            >
              <input type="checkbox" name="serves" value={value} defaultChecked={(defaults?.serves ?? "both") === "both" || defaults?.serves === value} className="sr-only" />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      )}

      {mode === "edit" && (
        // Moved here from Manage permissions (1 Dec 2026). "active_field" tells the save this form has the switch.
        <fieldset className="space-y-1">
          <input type="hidden" name="active_field" value="1" />
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" name="is_active" defaultChecked={defaults?.isActive ?? true} className="accent-accent" />
            Active
          </label>
          <p className="text-xs text-muted">
            Inactive members can&apos;t sign in, aren&apos;t rostered and don&apos;t get team emails. Their history stays.
          </p>
        </fieldset>
      )}

      {state.link && dismissed !== state && (
        <div role="alertdialog" aria-labelledby="link-title" className="space-y-3 rounded-lg border border-accent/40 bg-accent/5 p-4 text-sm">
          <p id="link-title" className="font-medium">
            {state.link.name} already has an account{state.link.teams.length ? ` on ${state.link.teams.join(" and ")}` : ""}. Link it to this team?
          </p>
          <p className="text-muted">
            Linking makes them one person with one login: they keep their name, email and gender. The{" "}
            {rolesNoun(teamConfig).toLowerCase()} and settings picked here become a separate profile for this team, with
            its own rules and permissions; their other teams&apos; profiles don&apos;t change.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={link}
              disabled={pending}
              className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-ink-foreground hover:bg-ink/90 disabled:opacity-60"
            >
              {pending ? "Linking…" : "Yes, link"}
            </button>
            <button type="button" onClick={() => setDismissed(state)} className="rounded-lg border border-border px-4 py-2 text-sm hover:bg-background">
              No, cancel
            </button>
          </div>
        </div>
      )}

      {/* Creating: "Create user" at the right (any message to its left). */}
      <div className={`flex flex-wrap items-center gap-3 border-t border-border pt-4 ${mode === "create" ? "flex-row-reverse" : ""}`}>
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-ink-foreground hover:bg-ink/90 disabled:opacity-60"
        >
          {pending ? "Saving…" : mode === "create" ? "Create user" : "Save changes"}
        </button>
        {state.message && (
          <p role="status" className={`text-sm ${state.ok ? "text-emerald-700" : "text-danger"}`}>
            {state.message}
          </p>
        )}
        {end && <div className="ml-auto">{end}</div>}
      </div>
    </form>
  );
}

