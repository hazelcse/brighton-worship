import {
  MINISTRY_LABEL,
  usesMinistry,
  ROLE_LABEL,
  ROLE_SHORT,
  ATTACHED_ROLES,
  CREW_ROLES,
  ROLES,
  addDays,
  formatDate,
  weekday,
  type People,
} from "@/lib/roster";
import type {
  AssignmentRow,
  GenerationResult,
  SessionRow,
} from "@/lib/roster-data";
import { ROLE_CATALOGUE, ROLE_LABEL as CATALOGUE_LABEL } from "@/lib/team-config";
import { MissBadge } from "./miss-badge";
import { EXTRA_KINDS, EXTRA_PART_LABEL, EXTRA_PART_SHORT, hasExtras, readSessionExtras } from "@/lib/session-extras";

/** A part's full name: the band's, or a media team's role (e.g. Wide Angle Cam). */
const partLabel = (r: string) => ROLE_LABEL[r] ?? CATALOGUE_LABEL[r] ?? r;
import { PastRowsFrame } from "./past-rows-toggle";

const MINISTRY_STYLE = {
  em: "bg-sky-100 text-sky-800",
  cm: "bg-rose-100 text-rose-800",
  any: "bg-violet-100 text-violet-800",
} as const;

// Column order: singers first, then instruments. Band leader / talkback are shown as "+BL" / "+TB"
// next to the instrument player, not as columns.
const COLUMNS = [
  "worship leader",
  "vocalist",
  "keys",
  "synth/pads",
  "electric guitar",
  "acoustic guitar",
  "bass",
  "drums",
  // Youth Worship's adult mentor (not a musician): after the band.
  "adult mentor",
  // Media teams' roles, in catalogue order (only the ones a roster's sessions need show).
  ...ROLE_CATALOGUE.map((r) => r.value as string).filter((r) => !ROLES.some((b) => b.value === r)),
];
const HEADER: Record<string, string> = {
  "worship leader": "WL",
  vocalist: "Vox",
  keys: "Keys",
  "synth/pads": "Synth",
  "electric guitar": "EG",
  "acoustic guitar": "AG",
  bass: "Bass",
  drums: "Drums",
  "adult mentor": "Mentor",
};

/** Short service names, only for this table: "EM Sunday Service" → "EM Sun Svc", "CM Prayer & Praise" → "CM PnP". */
const shortService = (name: string) => name.replace(/^(EM|CM) Sunday Service$/i, "$1 Sun Svc").replace(/^(EM|CM) Prayer (&|and) Praise$/i, "$1 PnP");

/** The roster as a table: one row per session, one column per part, names stacked in each cell. */
/** Phones: the date column stays put while the table scrolls sideways, with a line down its right edge. */
const FROZEN = "max-sm:sticky max-sm:left-0 max-sm:z-10 max-sm:shadow-[1px_0_0_var(--color-border)]";

export function RosterTable({
  sessions,
  assignments,
  onCellClick,
  onSessionClick,
  edited,
  generated,
  nameOf,
  problems,
  isMarked,
  serveStatus,
  thisWeekOf,
  pastHidden,
  onTogglePast,
  meId,
  showMinistry = usesMinistry(sessions),
  onExtrasClick,
}: {
  /** When set (the lead on a draft), the pre-service and ministry time cells open their editor. */
  onExtrasClick?: (sessionId: string) => void;
  sessions: SessionRow[];
  assignments: AssignmentRow[];
  /** The EM/CM column (default: when some of these sessions are EM or CM). */
  showMinistry?: boolean;
  /** When set (root on a draft), cells are buttons that open the cell editor. */
  onCellClick?: (sessionId: string, role: string) => void;
  /** When set, the date and service are buttons that open the session's settings (band, who can serve…). */
  onSessionClick?: (sessionId: string) => void;
  /** "sessionId|role" of cells changed by hand since generating. */
  edited?: Set<string>;
  /** "sessionId|role|memberId" the optimiser chose: anyone else in an edited cell was put in by hand (bold). */
  generated?: Set<string>;
  /** With `generated`: names for people taken off a part since then, shown struck through. */
  nameOf?: (memberId: string) => string;
  /** "sessionId|role" -> what's wrong: cells with a hard problem (red, over the orange "changed"). */
  problems?: Map<string, string>;
  /** Light-yellow highlight: this person on this date is part of a missed rule the user picked. */
  isMarked?: (memberId: string, date: string) => boolean;
  /** "YYYY-MM-DD": mark out the week (Monday to Sunday) containing this day, e.g. today. */
  thisWeekOf?: string;
  /** This quarter's roster: light orange until confirmed, light red when they can't serve. */
  serveStatus?: Record<string, "pending" | "accepted" | "declined">;
  /** With `thisWeekOf`: hide the sessions in weeks before it. */
  pastHidden?: boolean;
  /** With `thisWeekOf`: show a triangle beside this week's top line that hides / shows past sessions. */
  onTogglePast?: () => void;
  /** The viewer: an orange box around the date and the cells of the parts they're serving. */
  meId?: string;
}) {
  const active = sessions.filter((s) => !s.cancelled);
  const cell = new Map<string, AssignmentRow[]>();
  for (const a of assignments) {
    const k = `${a.session_id}|${a.role}`;
    cell.set(k, [...(cell.get(k) ?? []), a]);
  }
  // People in the roster as generated (or as published, when editing it) who've been taken off
  // that part since: "sessionId|role" -> member ids.
  const removed = new Map<string, string[]>();
  if (generated && nameOf) {
    const now = new Set(assignments.map((a) => `${a.session_id}|${a.role}|${a.member_id}`));
    const shown = new Set(active.map((s) => s.id));
    for (const g of generated) {
      if (now.has(g)) continue;
      const [sid, role, mid] = g.split("|");
      if (!shown.has(sid)) continue;
      removed.set(`${sid}|${role}`, [...(removed.get(`${sid}|${role}`) ?? []), mid]);
    }
  }
  // Only show columns some session actually needs (or that still show someone taken off).
  const columns = COLUMNS.filter(
    (c) => active.some((s) => (s.composition as Record<string, number>)[c] > 0) || active.some((s) => removed.has(`${s.id}|${c}`)),
  );
  // The rehearsal column, only when some session has a rehearsal (media crews have none).
  const showRehearsal = active.some((s) => s.rehearsal_date);
  // Alternate weeks (Monday to Sunday) are lightly tinted: the 1st, 3rd, 5th… week shown.
  const weekOf = (d: string) => addDays(d, -((weekday(d) + 6) % 7));
  const tinted = new Set<string>();
  let n = 0;
  let last = "";
  for (const s of active) {
    const w = weekOf(s.date);
    if (w !== last) {
      n += 1;
      last = w;
    }
    if (n % 2 === 1) tinted.add(s.id);
  }
  // This week's rows: bold dates and sessions, between two heavy lines.
  const thisWeek = thisWeekOf ? active.filter((s) => weekOf(s.date) === weekOf(thisWeekOf)).map((s) => s.id) : [];
  const firstOfWeek = thisWeek[0];
  const lastOfWeek = thisWeek[thisWeek.length - 1];
  // Sessions in weeks before this one, which can be folded away; the toggle sits on the first
  // row after them (this week's first row, when this week has a session).
  const past = new Set(thisWeekOf ? active.filter((s) => weekOf(s.date) < weekOf(thisWeekOf)).map((s) => s.id) : []);
  const boundary = past.size > 0 ? active.find((s) => !past.has(s.id))?.id : undefined;
  const togglePast = onTogglePast && boundary ? onTogglePast : undefined;
  const rows = togglePast && pastHidden ? active.filter((s) => !past.has(s.id)) : active;
  // The viewer's cells ("sessionId|role"), boxed in a soft orange.
  const mine = new Set(meId ? assignments.filter((a) => a.member_id === meId).map((a) => `${a.session_id}|${a.role}`) : []);
  const MINE = "inset-ring-2 inset-ring-orange-300/70";
  // Every column is only as wide as what's in it (FIT); when the table is wider than its columns,
  // the spare width goes into equal empty gaps between them instead of widening the cells (so the
  // orange box stays the size of its cell's names).
  const FIT = "w-px whitespace-nowrap";
  const gap = (key: string, head = false) => (head ? <th key={key} aria-hidden className="p-0" /> : <td key={key} aria-hidden className="p-0" />);
  const withGaps = (cells: React.ReactNode[], head = false) => cells.flatMap((c, i) => (i === 0 ? [c] : [gap(`gap-${i}`, head), c]));
  // Youth Worship: pre-service and ministry time, picked from each session's band (session-extras.ts).
  const extraColumns = hasExtras(active) ? EXTRA_KINDS : [];
  const nameIn = (sessionId: string, memberId: string) =>
    assignments.find((a) => a.session_id === sessionId && a.member_id === memberId)?.name ?? nameOf?.(memberId) ?? "?";

  const table = (
    <div className="overflow-x-auto rounded-xl border border-border bg-surface">
      <table className="w-full border-collapse text-left text-[13px]">
        <thead className="sticky top-0 bg-background text-xs uppercase tracking-wide text-muted">
          <tr>
            {withGaps(
              [
                <th key="date" scope="col" className={`px-2 py-1.5 font-semibold ${FIT} ${FROZEN} max-sm:bg-background`}>
                  Date
                </th>,
                ...(showRehearsal
                  ? [
                      <th key="rehearsal" scope="col" className={`px-2 py-1.5 font-semibold ${FIT}`}>
                        Rehearsal
                      </th>,
                    ]
                  : []),
                <th key="service" scope="col" className={`px-2 py-1.5 font-semibold ${FIT}`}>
                  Service
                </th>,
                ...(showMinistry
                  ? [
                      <th key="ministry" scope="col" className={`px-2 py-1.5 font-semibold ${FIT}`}>
                        EM/CM
                      </th>,
                    ]
                  : []),
                ...columns.map((c) => (
                  <th key={c} scope="col" className={`px-2 py-1.5 font-semibold ${FIT}`} title={partLabel(c)}>
                    {HEADER[c] ?? partLabel(c)}
                  </th>
                )),
                ...extraColumns.map((k, i) => (
                  <th key={k.value} scope="col" className={`px-2 py-1.5 font-semibold ${FIT} ${i === 0 ? "border-l border-border" : ""}`}>
                    {k.label}
                  </th>
                )),
              ],
              true,
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((s) => (
            <tr
              key={s.id}
              data-past-boundary={togglePast && s.id === boundary ? "" : undefined}
              aria-current={thisWeek.includes(s.id) ? "date" : undefined}
              className={`align-top ${past.has(s.id) ? "opacity-70" : ""} ${tinted.has(s.id) ? "bg-slate-100/50" : ""} ${s.id === firstOfWeek ? "border-t-2 border-t-foreground" : ""} ${
                s.id === lastOfWeek ? "border-b-2 border-b-foreground" : ""
              }`}
            >
              {withGaps([
              <td
                key="date"
                className={`whitespace-nowrap px-2 py-1.5 ${FIT} ${thisWeek.includes(s.id) ? "font-bold" : "font-medium"} ${FROZEN} ${
                  // Opaque, so names scroll under it: slate-50 is the row tint (slate-100 at 50%) over white.
                  tinted.has(s.id) ? "max-sm:bg-slate-50" : "max-sm:bg-surface"
                }`}
              >
                <SessionLink session={s} onClick={onSessionClick}>
                  {/* Phones: the weekday on one line, the date under it. */}
                  <span className="max-sm:block">{formatDate(s.date, { weekday: "short" })}</span>{" "}
                  <span className="max-sm:block">{formatDate(s.date, { day: "numeric", month: "short" })}</span>
                </SessionLink>
              </td>,
              ...(showRehearsal ? [
                <td key="rehearsal" className={`px-2 py-1.5 ${FIT} ${thisWeek.includes(s.id) ? "font-bold" : ""}`}>
                  {s.rehearsal_date ? (
                    `${formatDate(s.rehearsal_date, { weekday: "short" })} ${formatDate(s.rehearsal_date, { day: "numeric", month: "short" })}`
                  ) : (
                    <span className="text-border" aria-label="no rehearsal">
                      –
                    </span>
                  )}
                </td>,
              ] : []),
              // Phones: the name may wrap onto two lines (balanced, at least 112px wide).
              <td key="service" className={`px-2 py-1.5 ${FIT} max-sm:min-w-28 max-sm:whitespace-normal max-sm:text-balance ${thisWeek.includes(s.id) ? "font-bold" : ""}`}>
                <SessionLink session={s} onClick={onSessionClick}>
                  {shortService(s.name)}
                </SessionLink>
              </td>,
              ...(showMinistry ? [
                <td key="ministry" className={`px-2 py-1.5 ${FIT}`}>
                  <span
                    className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${MINISTRY_STYLE[s.ministry]}`}
                  >
                    {MINISTRY_LABEL[s.ministry]}
                  </span>
                </td>,
              ] : []),
              ...columns.map((c) => {
                const need = (s.composition as Record<string, number>)[c] ?? 0;
                const people = (cell.get(`${s.id}|${c}`) ?? []).sort((a, b) =>
                  a.name.localeCompare(b.name),
                );
                const gone = (removed.get(`${s.id}|${c}`) ?? []).map((id) => ({ id, name: nameOf!(id) })).sort((a, b) => a.name.localeCompare(b.name));
                const isEdited = edited?.has(`${s.id}|${c}`) || gone.length > 0;
                const problem = problems?.get(`${s.id}|${c}`);
                const editable = Boolean(onCellClick) && need > 0;
                const when = formatDate(s.date, { day: "numeric", month: "short" });
                // The whole cell (everyone in this part, plus empty places) is edited at once.
                const Item = editable ? "span" : "li";
                const slot = (key: string, className: string, children: React.ReactNode) => (
                  <Item key={key} className={`${editable ? "block " : ""}${className}`}>
                    {children}
                  </Item>
                );
                return (
                  <td
                    key={c}
                    className={`px-2 py-1.5 ${FIT} ${problem ? "bg-red-50" : isEdited ? "bg-orange-50" : ""} ${mine.has(`${s.id}|${c}`) ? MINE : ""}`}
                    title={problem ?? (isEdited ? "Changed by hand" : undefined)}
                  >
                    {need === 0 && people.length === 0 && gone.length === 0 ? (
                      <span className="text-border" aria-label="not needed">
                        –
                      </span>
                    ) : (
                      <CellList
                        editable={editable}
                        label={`Change ${partLabel(c)} (${s.name}, ${when})`}
                        onClick={() => onCellClick?.(s.id, c)}
                      >
                        {people.map((a) =>
                          slot(
                            a.member_id,
                            // People's names are light (300), at the owner's request (2 Dec 2026); a name changed in the editor stays semibold.
                            `whitespace-nowrap ${isEdited && generated && !generated.has(`${s.id}|${c}|${a.member_id}`) ? "font-semibold" : "font-light"} ${
                              isMarked?.(a.member_id, s.date)
                                ? "-mx-1 rounded bg-[var(--hl-marked)] px-1"
                                : serveStatus?.[`${s.id}|${a.member_id}`] === "pending"
                                  ? "-mx-1 w-fit rounded bg-[var(--hl-pending)] px-1 dark:ring-1 dark:ring-[var(--hl-pending-ring)]"
                                  : serveStatus?.[`${s.id}|${a.member_id}`] === "declined"
                                    ? "-mx-1 w-fit rounded bg-[var(--hl-declined)] px-1 dark:ring-1 dark:ring-[var(--hl-declined-ring)]"
                                    : ""
                            }`,
                            <>
                              {a.name}
                              {a.also_roles.map((r) => (
                                <span key={r} className="ml-1 text-xs font-semibold text-accent" title={ROLE_LABEL[r]}>
                                  +{ROLE_SHORT[r]}
                                </span>
                              ))}
                            </>,
                          ),
                        )}
                        {Array.from({ length: Math.max(0, need - people.length) }, (_, i) =>
                          slot(`empty-${i}`, "text-xs text-danger", "Unfilled"),
                        )}
                        {gone.map((g) =>
                          slot(
                            `gone-${g.id}`,
                            "whitespace-nowrap text-muted line-through",
                            <>
                              {g.name}
                              <span className="sr-only"> (taken off)</span>
                            </>,
                          ),
                        )}
                      </CellList>
                    )}
                  </td>
                );
              }),
              ...extraColumns.map((k, i) => {
                const picks = readSessionExtras(s.extras)[k.value] ?? [];
                const when = formatDate(s.date, { day: "numeric", month: "short" });
                const editable = Boolean(onExtrasClick) && picks.length > 0;
                const isMine = Boolean(meId) && picks.some((p) => p.member === meId);
                const Item = editable ? "span" : "li";
                return (
                  <td key={k.value} className={`px-2 py-1.5 ${FIT} ${i === 0 ? "border-l border-border" : ""} ${isMine ? MINE : ""}`}>
                    {picks.length === 0 ? (
                      <span className="text-border" aria-label="none">
                        –
                      </span>
                    ) : (
                      <CellList editable={editable} label={`Change ${k.label.toLowerCase()} (${s.name}, ${when})`} onClick={() => onExtrasClick?.(s.id)}>
                        {picks.map((p, j) => (
                          <Item key={j} className={`${editable ? "block " : ""}whitespace-nowrap`}>
                            {p.member ? nameIn(s.id, p.member) : <span className="text-xs text-danger">Unfilled</span>}
                            <span className="ml-1 text-xs font-semibold text-muted" title={EXTRA_PART_LABEL[p.part]}>
                              {EXTRA_PART_SHORT[p.part]}
                            </span>
                          </Item>
                        ))}
                      </CellList>
                    )}
                  </td>
                );
              }),
              ])}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  if (!togglePast) return table;
  return (
    <PastRowsFrame hidden={Boolean(pastHidden)} count={past.size} onToggle={togglePast}>
      {table}
    </PastRowsFrame>
  );
}

/** A media team's session: its people are a crew, not a band. */
const isCrew = (s: SessionRow) => Object.keys(s.composition ?? {}).some((r) => CREW_ROLES.some((c) => c.value === r));

/** A session's date or name: plain text, or (when editable) a button that opens its settings. */
function SessionLink({ session, onClick, children }: { session: SessionRow; onClick?: (id: string) => void; children: React.ReactNode }) {
  if (!onClick) return <>{children}</>;
  return (
    <button
      type="button"
      onClick={() => onClick(session.id)}
      aria-label={`Change ${session.name}, ${formatDate(session.date, { day: "numeric", month: "short" })}: ${isCrew(session) ? "crew" : "band"}, who can serve, times`}
      className="-mx-1 rounded px-1 py-0.5 text-left hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
    >
      {children}
    </button>
  );
}

/** A cell's names: a plain list, or (when editable) one button that opens the whole cell. */
function CellList({ editable, label, onClick, children }: { editable: boolean; label: string; onClick: () => void; children: React.ReactNode }) {
  if (!editable) return <ul className="space-y-0.5">{children}</ul>;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="-mx-1 block w-[calc(100%+0.5rem)] space-y-0.5 rounded px-1 py-0.5 text-left hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
    >
      {children}
    </button>
  );
}

/** Green "all good" or red "impossible" summary. */
export function ResultStatus({
  result,
  generatedAt,
  edited,
}: {
  result: GenerationResult;
  generatedAt: string | null;
  /** Set once the roster has been changed by hand. */
  edited?: { cells: number; changePoints: number; problems: number };
}) {
  if (edited) {
    const better = edited.changePoints < 0;
    return (
      <div
        role="status"
        className="space-y-1 rounded-xl border border-orange-200 bg-orange-50 p-4 text-sm text-orange-900"
      >
        <p className="font-semibold">Edited by hand</p>
        <p>
          {edited.cells} {edited.cells === 1 ? "part" : "parts"} changed since
          generating. Score{" "}
          {edited.changePoints === 0
            ? "the same as"
            : `${Math.abs(edited.changePoints)} ${Math.abs(edited.changePoints) === 1 ? "point" : "points"} ${better ? "higher" : "lower"} than`}{" "}
          the generated roster
          {edited.problems
            ? `, with ${edited.problems} ${edited.problems === 1 ? "problem" : "problems"} to fix.`
            : "."}
        </p>
      </div>
    );
  }
  if (result.status === "impossible") {
    return (
      <p role="status" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
        <span className="font-semibold">This roster is impossible as the rules stand.</span> This is the closest roster the
        optimiser could find. Change the hard rules or the sessions and generate again, or fix it by hand.
      </p>
    );
  }
  return (
    <p
      role="status"
      className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
    >
      ✓ Every place is filled and every hard rule is met.{" "}
      {result.status === "optimal"
        ? "This is the best roster for these rules and weights."
        : "Within 2% of the best possible roster."}
      {generatedAt && (
        <span className="block pt-1 text-xs text-emerald-800">
          Generated{" "}
          {new Date(generatedAt).toLocaleString("en-GB", {
            dateStyle: "medium",
            timeStyle: "short",
          })}{" "}
          in {result.solve_seconds}s
        </span>
      )}
    </p>
  );
}

/** Side panel: the weights that went into this roster. */
export function WeightsPanel({
  result,
  sessions,
  sentence,
}: {
  result: GenerationResult;
  sessions: SessionRow[];
  sentence: (id: string) => string;
}) {
  const types = [
    ...new Map(
      sessions.filter((s) => !s.cancelled).map((s) => [s.name, s]),
    ).values(),
  ];
  return (
    <details className="group rounded-xl border border-border bg-surface">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-xl p-4 font-semibold hover:bg-background/60 [&::-webkit-details-marker]:hidden">
        Weights used
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
          className="text-muted transition-transform group-open:rotate-180"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <div className="space-y-3 px-4 pb-4">
      <div className="space-y-1 text-sm">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
          Sessions
        </h3>
        {types.map((s) => (
          <p key={s.name} className="flex justify-between gap-3">
            <span>{s.name}</span>
            <span className="font-medium">{s.weight}</span>
          </p>
        ))}
      </div>
      <div className="space-y-1 text-sm">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
          Rules
        </h3>
        {Object.entries(result.weights.rules).map(([id, w]) => (
          <p key={id} className="flex justify-between gap-3">
            <span className="min-w-0">{sentence(id)}</span>
            <span className="shrink-0 font-medium">
              {w.hard ? "hard" : w.weight}
            </span>
          </p>
        ))}
        {usesMinistry(sessions) && (
          <p className="flex justify-between gap-3">
            <span className="min-w-0">
              Split EM/CM by each person&apos;s % (built in)
            </span>
            <span className="shrink-0 font-medium">
              {result.weights.em_cm_split}
            </span>
          </p>
        )}
      </div>
      </div>
    </details>
  );
}

/** Side panel: whether each rule was met. */
export function RulesPanel({
  result,
  sentence,
  isBuiltIn,
}: {
  result: GenerationResult;
  sentence: (id: string) => string;
  isBuiltIn: (id: string) => boolean;
}) {
  const hardIds = Object.entries(result.weights.rules)
    .filter(([, w]) => w.hard)
    .map(([id]) => id);
  const broken = new Set(result.hard_broken.map((h) => h.rule));
  const soft = result.soft.filter((s) => !isBuiltIn(s.rule));
  const brokenBy = new Map(result.hard_broken.map((h) => [h.rule, h]));
  return (
    <section
      aria-labelledby="rules-met-title"
      className="space-y-3 rounded-xl border border-border bg-surface p-4"
    >
      <h2 id="rules-met-title" className="font-semibold">
        Rules
      </h2>
      {hardIds.length === 0 && soft.length === 0 && (
        <p className="text-sm text-muted">
          No rules besides the built-in ones.
        </p>
      )}
      <ul className="space-y-2 text-sm">
        {hardIds.map((id) => (
          <li key={id} className="flex items-start justify-between gap-3">
            <span className="min-w-0">
              <span className="text-xs text-muted">Hard · </span>
              {sentence(id)}
            </span>
            <MissBadge
              ruleId={id}
              ok={!broken.has(id)}
              text={broken.has(id) ? "Broken" : "Met"}
              where={brokenBy.get(id)?.where}
            />
          </li>
        ))}
        {soft.map((s) => (
          <li key={s.rule} className="flex items-start justify-between gap-3">
            <span className="min-w-0">
              <span className="text-xs text-muted">Soft · </span>
              {sentence(s.rule)}
            </span>
            <MissBadge
              ruleId={s.rule}
              ok={s.violations === 0}
              text={
                s.violations === 0 ? "Fully met" : `Missed ${s.violations}×`
              }
              where={s.where}
            />
          </li>
        ))}
      </ul>
      {result.spacing && (
        <p className="border-t border-border pt-2 text-xs text-muted">
          <span className="font-medium text-foreground">Spacing:</span>{" "}
          {result.spacing.within_1_week} times someone serves back-to-back weeks
          (7 days or less apart), {result.spacing.within_2_weeks} within 2
          weeks.
        </p>
      )}
      {result.variety && (
        <p className="text-xs text-muted">
          <span className="font-medium text-foreground">Variety:</span> {result.variety.pairs} different pairs serve together;
          the same two people serve together at most {result.variety.max_together} times.
        </p>
      )}
    </section>
  );
}

/**
 * Everyone's load (shown in a popup). Teams without an EM/CM split or P&Ps (Youth) get no EM/CM,
 * EM share or P&P columns, and the note above says only what applies.
 */
export function LoadsTable({
  result,
  people,
  ministry = true,
  pnp = true,
}: {
  result: GenerationResult;
  people: People;
  /** The roster has EM and CM sessions. */
  ministry?: boolean;
  /** The roster has P&Ps. */
  pnp?: boolean;
}) {
  const notRostered = people.filter(
    (p) => !result.loads.some((l) => l.member === p.id),
  );
  // Each person's parts in the usual role order; band leader / talkback as +BL / +TB, like the roster.
  const order = [...Object.keys(ROLE_LABEL), ...COLUMNS];
  const instruments = new Map(
    people.map((p) => {
      const sorted = [...p.instruments].sort((a, b) => order.indexOf(a) - order.indexOf(b));
      return [
        p.id,
        {
          main: sorted.filter((r) => !(ATTACHED_ROLES as readonly string[]).includes(r)).map(partLabel).join(", "),
          also: sorted.filter((r) => (ATTACHED_ROLES as readonly string[]).includes(r)),
        },
      ];
    }),
  );
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">
        {pnp && "Main services and P&Ps are balanced separately. "}
        Weighted load = sessions × session weight.
        {ministry && " For people who serve both EM and CM, their EM share is shown against their target."}
      </p>
      <div className="overflow-x-auto">
        <table className={`w-full text-left text-sm ${ministry ? "min-w-[42rem]" : "min-w-[28rem]"}`}>
          <thead className="text-xs text-muted">
            <tr className="border-b border-border">
              <th className="py-2 pr-3 font-medium">Name</th>
              <th className="py-2 pr-3 font-medium">Instruments</th>
              <th className="py-2 pr-3 font-medium">Services</th>
              {pnp && <th className="py-2 pr-3 font-medium">P&amp;P</th>}
              <th className="py-2 pr-3 font-medium">Weighted load</th>
              {ministry && <th className="py-2 pr-3 font-medium">EM / CM</th>}
              {ministry && <th className="py-2 font-medium">EM share (target)</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {result.loads.map((l) => {
              const both =
                l.em_target !== null && l.em_target > 0 && l.em_target < 100;
              const off =
                both && l.em_actual !== null
                  ? Math.abs(l.em_actual - (l.em_target ?? 0))
                  : 0;
              return (
                <tr key={l.member}>
                  <td className="py-1.5 pr-3 font-medium">
                    {l.name}
                    {l.factor !== undefined && l.factor !== 1 && (
                      <span
                        className="ml-1 text-xs font-normal text-muted"
                        title={l.factor < 1 ? "Serves less" : "Serves more"}
                      >
                        ×{l.factor}
                      </span>
                    )}
                  </td>
                  <td className="py-1.5 pr-3 text-xs text-muted">
                    {instruments.get(l.member)?.main || "–"}
                    {instruments.get(l.member)?.also.map((r) => (
                      <span key={r} className="ml-1 font-semibold text-accent" title={ROLE_LABEL[r]}>
                        +{ROLE_SHORT[r]}
                      </span>
                    ))}
                  </td>
                  <td className="py-1.5 pr-3">{l.main ?? l.services}</td>
                  {pnp && <td className="py-1.5 pr-3">{l.pnp ?? "–"}</td>}
                  <td className="py-1.5 pr-3">{l.weighted}</td>
                  {ministry && (
                  <td className="py-1.5 pr-3 text-muted">
                    {l.em} / {l.cm}
                  </td>
                  )}
                  {ministry && (
                  <td className="py-1.5">
                    {both ? (
                      <span className={off > 15 ? "text-amber-700" : ""}>
                        {l.em_actual ?? "–"}% ({l.em_target}%)
                      </span>
                    ) : (
                      <span className="text-muted">
                        {l.em_target === 100
                          ? "EM only"
                          : l.em_target === 0
                            ? "CM only"
                            : "–"}
                      </span>
                    )}
                  </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {notRostered.length > 0 && (
        <p className="text-xs text-muted">
          Not rostered (no matching role or ministry):{" "}
          {notRostered.map((p) => p.name).join(", ")}
        </p>
      )}
    </div>
  );
}
