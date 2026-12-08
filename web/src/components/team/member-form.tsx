"use client";

import { startTransition, useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import type { MemberFormState } from "@/app/(app)/team/actions";
import { rolesNoun, teamRoles, type TeamConfig } from "@/lib/team-config";
import { BirthdayField } from "@/components/birthday-field";
import { SERVICE_TYPES, servingFromSimple, servingSummary, type ServiceType, type Serving, type ServingOptions } from "@/lib/advanced-serving";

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
  /** Edit only: advanced config is on (where they serve per instrument and service type). */
  advanced?: boolean;
  /** Edit only: their advanced settings, kept while it's off too (null if never set). */
  serving?: Serving | null;
};

const SERVES = SERVICE_TYPES;

const pill = "rounded-full border px-3 py-1.5 text-sm transition";
const pillOn = "border-accent bg-accent/10 text-accent";
const pillOff = "border-border";

/** The round "+" that opens a tick-box dropdown of every instrument (or role) the team offers. */
function PlusPicker({
  roles,
  noun,
  plays,
  onToggle,
}: {
  roles: { value: string; label: string }[];
  noun: string;
  plays: string[];
  onToggle: (value: string) => void;
}) {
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
  return (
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
              <input type="checkbox" checked={plays.includes(value)} onChange={() => onToggle(value)} className="size-4 accent-ink" />
              {label}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

/** An orange (on) / plain (off) pill button. */
function TogglePill({ on, onClick, title, children }: { on: boolean; onClick: () => void; title: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      title={title}
      onClick={onClick}
      className={`${pill} ${on ? pillOn : `${pillOff} hover:bg-background`} outline-none focus-visible:ring-2 focus-visible:ring-accent/30`}
    >
      {children}
    </button>
  );
}

/**
 * The EM ↔ CM slider (its value is the CM share). `compact`: one line, for advanced config's
 * Sunday services / P&P rows, with the summary beside it instead of under it.
 */
function MinistrySlider({ cm, onChange, name, label, compact }: { cm: number; onChange: (cm: number) => void; name?: string; label: string; compact?: boolean }) {
  const em = 100 - cm;
  const summary = em === 100 ? "EM only" : em === 0 ? "CM only" : `EM ${em}% · CM ${cm}%`;
  const slider = (
    <div className={`flex items-center gap-3 ${compact ? "min-w-0 flex-1 basis-56" : ""}`}>
      <span className="text-sm font-semibold">EM</span>
      <input
        type="range"
        name={name}
        min={0}
        max={100}
        step={5}
        value={cm}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={label}
        aria-valuetext={summary}
        className="min-w-0 flex-1 accent-accent"
      />
      <span className="text-sm font-semibold">CM</span>
      {compact && <span className="w-28 shrink-0 text-sm text-muted">{summary}</span>}
    </div>
  );
  return compact ? (
    slider
  ) : (
    <>
      {slider}
      <p className="text-sm text-muted">{summary}</p>
    </>
  );
}

/**
 * What they play: only their own instruments (or roles) show, as pills. "+" picks which those are.
 * With personal rules, clicking a pill turns it orange or plain: orange = rostered for it; plain =
 * they can play it (and can be put there by hand) but the roster generator leaves them off it.
 */
function InstrumentsField({
  roles,
  noun,
  plays,
  off,
  setOff,
  onTogglePlays,
  rules,
}: {
  roles: { value: string; label: string }[];
  noun: string;
  plays: string[];
  off: string[];
  setOff: (f: (o: string[]) => string[]) => void;
  onTogglePlays: (value: string) => void;
  rules: boolean;
}) {
  const shown = roles.filter((r) => plays.includes(r.value));
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{noun}</legend>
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
            <TogglePill
              key={value}
              on={on}
              title={on ? "Rostered for this. Click to stop rostering them for it." : "Can play this, but not rostered for it. Click to roster them for it."}
              onClick={() => setOff((o) => (on ? [...o, value] : o.filter((x) => x !== value)))}
            >
              {label}
            </TogglePill>
          ) : (
            <span key={value} className={`${pill} ${pillOn}`}>
              {label}
            </span>
          );
        })}
        <PlusPicker roles={roles} noun={noun} plays={plays} onToggle={onTogglePlays} />
        {shown.length === 0 && <span className="text-sm text-muted">None yet</span>}
      </div>
    </fieldset>
  );
}

/**
 * Advanced config: the instruments stacked one per line (the "+" last). Clicking one still turns
 * rostering for it on (orange) or off; each rostered one has Sunday services and P&P under it,
 * each on (can serve there) or off, and each that's on its own EM ↔ CM slider (teams with EM/CM).
 */
function AdvancedField({
  roles,
  noun,
  plays,
  serving,
  setServing,
  onTogglePlays,
  defaultOptions,
  ministry,
}: {
  roles: { value: string; label: string }[];
  noun: string;
  plays: string[];
  serving: Serving;
  setServing: (f: (s: Serving) => Serving) => void;
  onTogglePlays: (value: string) => void;
  /** What a newly rostered instrument starts with (from the simple settings). */
  defaultOptions: () => ServingOptions;
  ministry: boolean;
}) {
  const shown = roles.filter((r) => plays.includes(r.value));
  const setOption = (role: string, type: ServiceType, value: number | null | undefined) =>
    setServing((s) => {
      const opts = { ...(s[role] ?? {}) };
      if (value === undefined) delete opts[type];
      else opts[type] = value;
      return { ...s, [role]: opts };
    });
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{noun}</legend>
      <div className="flex flex-col items-start gap-2">
        {shown.map(({ value, label }) => {
          const opts = serving[value];
          return (
            <div key={value} className="w-full space-y-2">
              <TogglePill
                on={Boolean(opts)}
                title={opts ? "Rostered for this. Click to stop rostering them for it." : "Can play this, but not rostered for it. Click to roster them for it."}
                onClick={() =>
                  setServing((s) => {
                    const next = { ...s };
                    if (next[value]) delete next[value];
                    else next[value] = defaultOptions();
                    return next;
                  })
                }
              >
                {label}
              </TogglePill>
              {opts && (
                // A grey bar down the left, like a Notion quote block, ties the rows to their instrument.
                <div className="ml-3 space-y-2 border-l-[3px] border-border pl-3">
                  {SERVICE_TYPES.map(([type, typeLabel]) => {
                    const on = type in opts;
                    const em = opts[type] ?? 100;
                    return (
                      <div key={type} className="flex flex-wrap items-center gap-x-4 gap-y-2">
                        <TogglePill
                          on={on}
                          title={on ? `Can serve ${typeLabel} on ${label}. Click to stop.` : `Can't serve ${typeLabel} on ${label}. Click to allow.`}
                          onClick={() => setOption(value, type, on ? undefined : ministry ? em : null)}
                        >
                          {typeLabel}
                        </TogglePill>
                        {on && ministry && (
                          <MinistrySlider compact cm={100 - em} onChange={(cm) => setOption(value, type, 100 - cm)} label={`${label}, ${typeLabel}: how much they serve EM or CM`} />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
        <PlusPicker roles={roles} noun={noun} plays={plays} onToggle={onTogglePlays} />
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
  // What they play, and (personal rules) which of those they're not rostered for.
  const [plays, setPlays] = useState<string[]>(defaults?.instruments ?? []);
  const [off, setOff] = useState<string[]>(defaults?.noRosterRoles ?? []);
  const [serves, setServes] = useState<Record<ServiceType, boolean>>({
    sunday: (defaults?.serves ?? "both") !== "pnp",
    pnp: (defaults?.serves ?? "both") !== "sunday",
  });
  // Advanced config: only when editing, on teams with EM/CM or "serves at".
  const offersAdvanced = mode === "edit" && (fields.ministry || fields.serves);
  const [advanced, setAdvanced] = useState(Boolean(offersAdvanced && defaults?.advanced));
  const [serving, setServing] = useState<Serving | null>(() =>
    defaults?.serving ??
    (defaults?.advanced
      ? servingFromSimple(
          (defaults.instruments ?? []).filter((i) => !(defaults.noRosterRoles ?? []).includes(i)),
          defaults.serves,
          fields.ministry ? (defaults.emPercent ?? 100) : null,
        )
      : null),
  );
  // The simple settings as advanced ones: each rostered instrument gets the "serves at" types, each at the EM share.
  const simpleServes = serves.sunday && serves.pnp ? "both" : serves.pnp ? "pnp" : "sunday";
  const simpleEm = fields.ministry ? 100 - cm : null;
  const defaultOptions = (): ServingOptions => servingFromSimple(["x"], simpleServes, simpleEm).x;
  const togglePlays = (v: string) => {
    // Newly added parts start orange (rostered); removed ones drop out of the "not rostered" list.
    const adding = !plays.includes(v);
    setPlays((p) => (adding ? [...p, v] : p.filter((x) => x !== v)));
    setOff((o) => o.filter((x) => x !== v));
    if (adding) setServing((s) => (s && !s[v] ? { ...s, [v]: defaultOptions() } : s));
  };
  const turnAdvanced = (on: boolean) => {
    setAdvanced(on);
    if (on) {
      // Start from the saved advanced settings if there are any, else from the simple ones; a
      // rostered instrument they don't cover yet gets the simple settings.
      const rostered = plays.filter((p) => !fields.rules || !off.includes(p));
      const fromSimple = servingFromSimple(rostered, simpleServes, simpleEm);
      setServing((s) => (s ? { ...fromSimple, ...s } : fromSimple));
    } else if (serving) {
      // Back to simple: fill it in from a summary of the advanced settings (which are kept).
      const sum = servingSummary(serving, plays, simpleEm);
      setOff(sum.noRosterRoles);
      if (sum.serves) setServes({ sunday: sum.serves !== "pnp", pnp: sum.serves !== "sunday" });
      if (fields.ministry && sum.emPercent !== null) setCm(100 - sum.emPercent);
    }
  };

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

      {plays.map((v) => (
        <input key={v} type="hidden" name="instruments" value={v} />
      ))}

      {advanced && serving ? (
        <AdvancedField
          roles={roles}
          noun={rolesNoun(teamConfig)}
          plays={plays}
          serving={serving}
          setServing={(f) => setServing((s) => f(s ?? {}))}
          onTogglePlays={togglePlays}
          defaultOptions={defaultOptions}
          ministry={fields.ministry}
        />
      ) : (
        <InstrumentsField roles={roles} noun={rolesNoun(teamConfig)} plays={plays} off={off} setOff={setOff} onTogglePlays={togglePlays} rules={fields.rules} />
      )}

      {fields.ministry && !advanced && (
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Ministry</legend>
        <MinistrySlider cm={cm} onChange={setCm} name="cm_percent" label="How much they serve EM or CM" />
      </fieldset>
      )}

      {fields.serves && !advanced && (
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
              <input
                type="checkbox"
                name="serves"
                value={value}
                checked={serves[value]}
                onChange={(e) => setServes((sv) => ({ ...sv, [value]: e.target.checked }))}
                className="sr-only"
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      )}

      {offersAdvanced && (
        // "advanced_field" tells the save this form has the switch; the settings go as JSON
        // whenever there are any (only for instruments they still play), so turning it off keeps them.
        <fieldset className="space-y-1">
          <input type="hidden" name="advanced_field" value="1" />
          {serving && (
            <input type="hidden" name="advanced_serving" value={JSON.stringify(Object.fromEntries(Object.entries(serving).filter(([r]) => plays.includes(r))))} />
          )}
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" name="advanced" checked={advanced} onChange={(e) => turnAdvanced(e.target.checked)} className="accent-accent" />
            Advanced config
          </label>
          <p className="text-xs text-muted">
            Set Sunday services, P&amp;P{fields.ministry ? " and EM/CM" : ""} for each {rolesNoun(teamConfig).toLowerCase().replace(/s$/, "")} on its own.
          </p>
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
            Inactive members aren&apos;t put on new rosters and don&apos;t get team emails. They can still sign in, and stay on rosters they&apos;re
            already on.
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

