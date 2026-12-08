"use client";

import { useEffect, useMemo, useRef, useState, useTransition, type TouchEvent } from "react";
import { deleteAbsence, getSessionDetail, saveAbsence } from "@/app/(app)/roster/absences/actions";
import { ROLE_SHORT, addDays, formatDate, formatTime, parseYmd, weekday, ymd } from "@/lib/roster";
import { ROLE_LABEL as CATALOGUE_LABEL } from "@/lib/team-config";
import { rehearsalTime, sessionTime } from "@/lib/reminder";
import type { SessionDetail } from "@/lib/sessions";
import { SessionCard } from "@/components/sessions/session-card";
import { SERVICE_BAR } from "@/components/sessions/service-card";
import type { CoverDetail, MySession } from "@/lib/serving";
import { REPEATS, defaultUntil, repeatLabel, repeatLimitDays, type AbsenceInput, type Repeat } from "@/lib/absence";
import type { AbsenceClash } from "@/lib/serving";
import { AbsenceCoverDialog } from "./absence-cover-dialog";
import { DateField, formatDdMonYyyy } from "@/components/date-field";
import { PersonPicker, type Person } from "./person-picker";
import { CoverPanel } from "./cover-panel";

/**
 * The calendar's team filter: which part of church a service or person belongs to. Root's are
 * AREAS; an observer's are its group's team ids (teamFilter).
 */
export type Area = string;
type AreaOption = { value: Area; label: string };
const AREAS: AreaOption[] = [
  { value: "em_worship", label: "EM Worship" },
  { value: "em_media", label: "EM Media" },
  { value: "cm", label: "CM" },
  { value: "youth", label: "Youth" },
];
/** Shown when nothing in the filter is ticked, or when it shares an area with what's ticked (untagged: always). */
const inAreas = (tags: Area[] | undefined, picked: Area[]) => !picked.length || !tags || tags.some((t) => picked.includes(t));

export type Absence = {
  id: string;
  memberId: string;
  memberName: string;
  startsOn: string;
  endsOn: string;
  reason: string;
  /** Part of a repeating absence: its series, and how it repeats ("Weekly on Wednesday, until 30 Mar 2027"). */
  seriesId?: string;
  repeatLabel?: string;
  /** Root only: the areas of the teams this person is on (EM Worship/CM from their Main Worship share, EM Media from Main Media, Youth from Youth teams). */
  areas?: Area[];
};

/** A rostered session (root only), e.g. EM Sunday Service, or its rehearsal (kind "rehearsal"). */
export type ServiceEvent = {
  id: string;
  date: string;
  name: string;
  kind: string;
  /** For a rehearsal: the service or event it's for. */
  forSession?: { date: string; name: string; kind: string };
  /** Root only: EM Worship, EM Media, CM and/or Youth, for the area filter. */
  areas?: Area[];
};

/** "EM" / "CM" from a session kind like "em_sunday", "YF" for Youth's Saturday service, or null for a custom event. */
function ministryOf(kind: string | undefined) {
  return kind?.startsWith("em_") ? "EM" : kind?.startsWith("cm_") ? "CM" : kind === "saturday" ? "YF" : null;
}

/** "EM Svc", "CM Svc" or "EM/CM Svc" (whichever of these kinds are that day). */
function ministriesLabel(services: ServiceEvent[], suffix: string) {
  return `${[...new Set(services.map((s) => ministryOf(s.kind)).filter(Boolean))].sort().join("/")} ${suffix}`.trim();
}

/** "EM Rehearsal", "CM Rehearsal", or "EM/CM Rehearsal" when both are that day ("YF Rehearsal" for Youth's). */
function rehearsalLabel(rehearsals: { forSession?: { kind: string } }[]) {
  const ministries = [...new Set(rehearsals.map((r) => ministryOf(r.forSession?.kind)).filter(Boolean))].sort();
  return ministries.length ? `${ministries.join("/")} Rehearsal` : "Rehearsal";
}

/** What a rehearsal is for: "EM Sunday Service · Sun 15 Nov". */
function RehearsalFor({ s }: { s?: { date: string; name: string } }) {
  if (!s) return null;
  return (
    <span className="block text-muted">
      For {s.name} · {formatDate(s.date, { weekday: "short", day: "numeric", month: "short" })}
    </span>
  );
}

type Props = {
  absences: Absence[];
  services: ServiceEvent[];
  today: string;
  userId: string;
  isLead: boolean;
  /** An observer: sees everyone's absences but can't add any (no Create absence button). */
  readOnly?: boolean;
  /** An observer's filter: these teams (absences and services tagged with team ids), and no people. */
  teamFilter?: AreaOption[];
  /** An observer without absences: the calendar shows services only, and the list is upcoming services. */
  servicesOnly?: boolean;
  /** The viewer's own sessions on published rosters. */
  mySessions?: MySession[];
  /** Opened from a request to cover: that day is highlighted and the panel offers take over / swap. */
  cover?: CoverDetail | null;
  /** A team's lead: the others on their team(s), whose absences they can add and change just as each person would. */
  team?: Person[];
  /** The viewer's name (a lead's "who is it for" box finds "Me" by it too). */
  userName?: string;
};

const NO_ONE: Person[] = [];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** Row sizes (px) used to work out how many bars fit in a week row. */
const DAY_HEADER = 28;
const EVENTS = 16;
const LANE = 16;
const MORE = 14;

/**
 * Calendar chips, one per kind of event that day, naming the ministries: "EM/CM Svc" (Sunday
 * services), "EM/CM PnP", "EM/CM Rehearsal", "YF Svc" (Youth's Saturday service), "Other".
 */
function serviceChips(services: ServiceEvent[]) {
  // One dot per kind of service in the chip (e.g. "EM/CM Svc" gets EM's and CM's colours).
  const chips: { label: string; dots: string[] }[] = [];
  const dotsOf = (list: ServiceEvent[]) => [...new Set(list.map(serviceDot))];
  const sunday = services.filter((s) => s.kind.endsWith("_sunday"));
  if (sunday.length) chips.push({ label: ministriesLabel(sunday, "Svc"), dots: dotsOf(sunday) });
  const pnp = services.filter((s) => s.kind.endsWith("_pnp"));
  if (pnp.length) chips.push({ label: ministriesLabel(pnp, "PnP"), dots: dotsOf(pnp) });
  const saturday = services.filter((s) => s.kind === "saturday");
  if (saturday.length) chips.push({ label: "YF Svc", dots: dotsOf(saturday) });
  const rehearsals = services.filter((s) => s.kind === "rehearsal");
  if (rehearsals.length) chips.push({ label: rehearsalLabel(rehearsals), dots: dotsOf(rehearsals) });
  const custom = services.filter((s) => s.kind === "custom");
  if (custom.length) chips.push({ label: "Other", dots: dotsOf(custom) });
  return chips;
}

/**
 * A service's dot: its colour on the Services page (SERVICE_BAR, a deeper shade of its card's
 * tint). A rehearsal takes its service's colour.
 */
function serviceDot(s: { kind: string; forSession?: { kind: string } | null }) {
  return SERVICE_BAR[s.forSession?.kind ?? s.kind] ?? SERVICE_BAR.custom;
}

/** One colour per person, so their bars are easy to follow across the month. */
// Muted, earthy tones; bars are translucent tints with dark text in the same hue (pale in dark mode).
const COLOURS = [
  { bar: "bg-[#6b8fa3]/20 text-[#2f4a5a] dark:text-[#b9d0dd] border-[#6b8fa3]", dot: "bg-[#6b8fa3]" }, // slate blue
  { bar: "bg-[#7f9a7a]/20 text-[#3b5237] dark:text-[#bdd3b8] border-[#7f9a7a]", dot: "bg-[#7f9a7a]" }, // sage
  { bar: "bg-[#9a86a8]/20 text-[#4e3f5c] dark:text-[#d2c3de] border-[#9a86a8]", dot: "bg-[#9a86a8]" }, // lavender
  { bar: "bg-[#b9857a]/20 text-[#6b3b31] dark:text-[#e6c1b8] border-[#b9857a]", dot: "bg-[#b9857a]" }, // clay
  { bar: "bg-[#c2a26a]/25 text-[#6b5223] dark:text-[#e6cfa3] border-[#c2a26a]", dot: "bg-[#c2a26a]" }, // ochre
  { bar: "bg-[#6f9c96]/20 text-[#2f5550] dark:text-[#b2d6d0] border-[#6f9c96]", dot: "bg-[#6f9c96]" }, // teal grey
  { bar: "bg-[#a87f92]/20 text-[#5c3a4a] dark:text-[#dec0cd] border-[#a87f92]", dot: "bg-[#a87f92]" }, // dusty rose
  { bar: "bg-[#8a8fb5]/20 text-[#3f4468] dark:text-[#c6caea] border-[#8a8fb5]", dot: "bg-[#8a8fb5]" }, // periwinkle
];
export function colourFor(memberId: string) {
  let h = 0;
  for (const ch of memberId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COLOURS[h % COLOURS.length]!;
}

export function monthStart(date: string) {
  const { y, m } = parseYmd(date);
  return ymd(y, m, 1);
}
export function shiftMonth(first: string, n: number) {
  const { y, m } = parseYmd(first);
  const t = y * 12 + (m - 1) + n;
  return ymd(Math.floor(t / 12), (t % 12) + 1, 1);
}
/** Monday on or before the date. */
export function weekStart(date: string) {
  return addDays(date, -((weekday(date) + 6) % 7));
}
function dayNumber(date: string) {
  return parseYmd(date).d;
}

export function describeDates(a: { startsOn: string; endsOn: string }) {
  if (a.startsOn === a.endsOn) return formatDate(a.startsOn, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  const sameYear = a.startsOn.slice(0, 4) === a.endsOn.slice(0, 4);
  const start = formatDate(a.startsOn, sameYear ? { day: "numeric", month: "short" } : undefined);
  return `${start} – ${formatDate(a.endsOn)}`;
}

/** "Sun, 11/08/26", or "Sun, 11/08/26 – Tue, 11/10/26" for a range. */
function shortDate(date: string) {
  const day = formatDate(date, { weekday: "short" });
  return `${day}, ${date.slice(5, 7)}/${date.slice(8, 10)}/${date.slice(2, 4)}`;
}
export function shortDates(a: { startsOn: string; endsOn: string }) {
  return a.startsOn === a.endsOn ? shortDate(a.startsOn) : `${shortDate(a.startsOn)} – ${shortDate(a.endsOn)}`;
}

/** The Absences list: "08 Dec 2026", or "08 Dec 2026 – 10 Dec 2026" for a range (DD MON YYYY). */
function listDates(a: { startsOn: string; endsOn: string }) {
  return a.startsOn === a.endsOn ? formatDdMonYyyy(a.startsOn) : `${formatDdMonYyyy(a.startsOn)} – ${formatDdMonYyyy(a.endsOn)}`;
}

type Segment = { absence: Absence; col: number; span: number; lane: number; startsHere: boolean; endsHere: boolean };

/** Lay a week's absences into lanes, Google Calendar style: earliest and longest first. */
export function layoutWeek(start: string, absences: Absence[], maxLanes: number) {
  const end = addDays(start, 6);
  const inWeek = absences
    .filter((a) => a.startsOn <= end && a.endsOn >= start)
    .sort((a, b) => (a.startsOn === b.startsOn ? b.endsOn.localeCompare(a.endsOn) : a.startsOn.localeCompare(b.startsOn)));
  const laneEnds: string[] = [];
  const segments: Segment[] = [];
  for (const a of inWeek) {
    const s = a.startsOn < start ? start : a.startsOn;
    const e = a.endsOn > end ? end : a.endsOn;
    let lane = laneEnds.findIndex((le) => le < s);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = e;
    const col = (weekday(s) + 6) % 7;
    const span = (weekday(e) + 6) % 7 - col + 1;
    segments.push({ absence: a, col, span, lane, startsHere: a.startsOn >= start, endsHere: a.endsOn <= end });
  }
  // Per day: how many absences didn't fit in the visible lanes.
  const hidden = Array.from({ length: 7 }, (_, i) => segments.filter((g) => g.lane >= maxLanes && g.col <= i && i < g.col + g.span).length);
  return { segments: segments.filter((g) => g.lane < maxLanes), hidden };
}

/**
 * Root's "whose absences" filter: just a filter icon (no border) that opens a tick-box list. "Only me"
 * and "Everyone" first, then everyone else with an absence. Nothing ticked = everyone.
 */
function WhoFilter({
  who,
  setWho,
  userId,
  people,
  areas,
  setAreas,
  options = AREAS,
  teamsOnly = false,
}: {
  who: string[];
  setWho: (who: string[]) => void;
  userId: string;
  people: { id: string; name: string }[];
  /** Root: EM Worship / EM Media / CM / Youth tick boxes at the top (left out for leads, who see one team). */
  areas?: Area[];
  setAreas?: (areas: Area[]) => void;
  /** The team tick boxes (root's areas by default). */
  options?: AreaOption[];
  /** An observer's filter: teams only, no people. */
  teamsOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const toggle = (id: string) => setWho(who.includes(id) ? who.filter((x) => x !== id) : [...who, id]);
  const whoSummary = who.length === 0 ? "Everyone" : who.length === 1 && who[0] === userId ? "Only me" : `${who.length} picked`;
  const picked = areas ?? [];
  const teamSummary = options.filter((a) => picked.includes(a.value)).map((a) => a.label).join(" and ");
  const summary = teamsOnly ? teamSummary || "Every team" : picked.length ? `${teamSummary} · ${whoSummary}` : whoSummary;
  const narrowing = who.length > 0 || picked.length > 0;
  const row = "flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm hover:bg-background";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`${areas ? "Filter" : "Whose absences"}: ${summary}`}
        title={`Showing: ${summary}`}
        onClick={() => setOpen((o) => !o)}
        // No border: just the icon, accent-coloured while it's narrowing things down.
        className={`relative rounded-lg p-2 hover:bg-background ${narrowing ? "text-accent" : "text-muted hover:text-foreground"}`}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M3 5h18M6 12h12M10 19h4" />
        </svg>
        {narrowing && <span aria-hidden className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-accent" />}
      </button>
      {open && (
        <div className="absolute right-0 top-full z-30 mt-1.5 flex max-h-[60vh] w-64 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-lg">
          {areas && setAreas && (
            // Root: narrow services, rehearsals and absences to EM Worship, EM Media, CM and/or Youth (none ticked = all).
            <div role="group" aria-label="Teams" className={`py-1 ${teamsOnly ? "" : "border-b border-border"}`}>
              <p className="px-3 pb-0.5 pt-1.5 text-xs font-medium uppercase tracking-wider text-muted">Teams</p>
              {options.map((a) => (
                <label key={a.value} className={row}>
                  <input
                    type="checkbox"
                    checked={areas.includes(a.value)}
                    onChange={() => setAreas(areas.includes(a.value) ? areas.filter((x) => x !== a.value) : [...areas, a.value])}
                    className="accent-accent"
                  />
                  {a.label}
                </label>
              ))}
            </div>
          )}
          {!teamsOnly && (
          <>
          <div className="border-b border-border py-1">
            <label className={row}>
              <input type="checkbox" checked={who.includes(userId)} onChange={() => toggle(userId)} className="accent-accent" />
              Only me
            </label>
            <label className={row}>
              <input type="checkbox" checked={who.length === 0} onChange={() => setWho([])} className="accent-accent" />
              Everyone
            </label>
          </div>
          <div role="group" aria-label="People" className="min-h-0 flex-1 overflow-y-auto py-1">
            {people.map((p) => (
              <label key={p.id} className={row}>
                <input type="checkbox" checked={who.includes(p.id)} onChange={() => toggle(p.id)} className="accent-accent" />
                <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${colourFor(p.id).dot}`} />
                <span className="truncate">{p.name}</span>
              </label>
            ))}
            {people.length === 0 && <p className="px-3 py-2 text-sm text-muted">No one else has an absence</p>}
          </div>
          </>
          )}
        </div>
      )}
    </div>
  );
}

/** Absences that include the given day. */
function onDay(absences: Absence[], date: string) {
  return absences.filter((a) => a.startsOn <= date && a.endsOn >= date);
}

export function ScheduleView({ absences: all, services, today, userId, isLead, readOnly = false, teamFilter, servicesOnly = false, mySessions = [], cover, team = NO_ONE, userName = "" }: Props) {
  const [month, setMonth] = useState(() => monthStart(cover?.session.date ?? today));
  // Days to point out while choosing a swap: every option, and the one picked.
  const [focus, setFocus] = useState<{ options: string[]; selected: string[] }>({ options: [], selected: [] });
  // The request's service and its rehearsal: both flash so it's clear the cover needs both days.
  const coverDates = cover ? [cover.session.date, ...(cover.session.rehearsal ? [cover.session.rehearsal] : [])] : [];
  // Bumped whenever the highlighted days change, so they flash again.
  const [flashKey, setFlashKey] = useState(0);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const dayDialogRef = useRef<HTMLDialogElement>(null);
  // The session panel: opened from an event in the day popup; closes back to the calendar.
  const sessionDialogRef = useRef<HTMLDialogElement>(null);
  const [opened, setOpened] = useState<{ id: string; rehearsal: boolean; detail: SessionDetail | null; loading: boolean } | null>(null);
  const [editing, setEditing] = useState<Absence | null>(null);
  const [draftKey, setDraftKey] = useState(0);
  const [draftStart, setDraftStart] = useState(today);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  // Root (and developers) pick whose absences show, in the list and the calendar: nobody picked =
  // everyone. Members only ever get their own. Covering for someone: start on just your own.
  const [who, setWho] = useState<string[]>(cover ? [userId] : []);
  // Root: EM Worship / EM Media / CM / Youth (nothing ticked = every team). Only root's services and absences carry areas.
  const [areas, setAreas] = useState<Area[]>([]);
  const hasAreas = services.some((s) => s.areas) || all.some((a) => a.areas);
  const onlyMe = who.length === 1 && who[0] === userId;
  const absences = useMemo(
    () =>
      (!isLead ? all.filter((a) => a.memberId === userId) : who.length ? all.filter((a) => who.includes(a.memberId)) : all).filter(
        (a) => a.memberId === userId || inAreas(a.areas, areas),
      ),
    [all, isLead, who, userId, areas],
  );
  // The calendar's event row: rostered services, except when looking at just your own absences
  // (then your own sessions, as for members).
  const showServices = isLead && !onlyMe;
  // Everyone else with an absence, A–Z, for the filter.
  // An observer without absences: the services still to come, in date order.
  const upcomingServices = useMemo(
    () => (servicesOnly ? services.filter((s) => s.date >= today).sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name)) : []),
    [services, servicesOnly, today],
  );
  const people = useMemo(() => {
    const m = new Map<string, string>();
    for (const a of all) if (a.memberId !== userId && inAreas(a.areas, areas)) m.set(a.memberId, a.memberName);
    return [...m].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  }, [all, userId, areas]);
  const servicesByDate = useMemo(() => {
    const m = new Map<string, ServiceEvent[]>();
    for (const s of services) if (inAreas(s.areas, areas)) m.set(s.date, [...(m.get(s.date) ?? []), s]);
    return m;
  }, [services, areas]);
  // Otherwise the event row shows the viewer's own sessions.
  const mineByDate = useMemo(() => {
    const m = new Map<string, MySession[]>();
    for (const s of mySessions) m.set(s.date, [...(m.get(s.date) ?? []), s]);
    return m;
  }, [mySessions]);
  const showEvents = showServices || mySessions.length > 0;
  const top = DAY_HEADER + (showEvents ? EVENTS : 0);

  // Fit as many bars as each week row has room for; the rest show as "…".
  const weeksRef = useRef<HTMLDivElement>(null);
  const [maxLanes, setMaxLanes] = useState(2);
  useEffect(() => {
    const el = weeksRef.current;
    if (!el) return;
    const measure = () => {
      const row = el.firstElementChild as HTMLElement | null;
      if (row) setMaxLanes(Math.max(0, Math.floor((row.clientHeight - top - MORE) / LANE)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [top]);

  const weeks = useMemo(() => {
    const first = weekStart(month);
    const last = addDays(shiftMonth(month, 1), -1);
    const out: string[] = [];
    for (let w = first; w <= last; w = addDays(w, 7)) out.push(w);
    return out;
  }, [month]);

  const upcoming = useMemo(
    () => absences.filter((a) => a.endsOn >= today).sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.endsOn.localeCompare(b.endsOn)),
    [absences, today],
  );

  // The person it's for can change it, and so can their team's lead (root only views).
  const editable = useMemo(() => new Set(team.map((p) => p.id)), [team]);
  // A lead's create form starts with "who is it for": Me, then their team.
  const picker = useMemo(() => (!readOnly && team.length ? { me: { id: userId, name: userName }, people: team } : undefined), [readOnly, team, userId, userName]);
  const canEdit = (a: Absence) => a.memberId === userId || (!readOnly && editable.has(a.memberId));

  function openDay(date: string) {
    setSelectedDay(date);
    dayDialogRef.current?.showModal();
  }
  function openSession(id: string, rehearsal: boolean) {
    dayDialogRef.current?.close();
    setOpened({ id, rehearsal, detail: null, loading: true });
    sessionDialogRef.current?.showModal();
    getSessionDetail(id)
      .then((detail) => setOpened((o) => (o?.id === id ? { ...o, detail, loading: false } : o)))
      .catch(() => setOpened((o) => (o?.id === id ? { ...o, loading: false } : o)));
  }
  function openCreate(date = today) {
    dayDialogRef.current?.close();
    setEditing(null);
    setDraftStart(date < today ? today : date);
    setDraftKey((k) => k + 1);
    dialogRef.current?.showModal();
  }
  function openAbsence(a: Absence) {
    dayDialogRef.current?.close();
    setEditing(a);
    setDraftKey((k) => k + 1);
    dialogRef.current?.showModal();
  }

  const monthLabel = formatDate(month, { month: "long", year: "numeric" });

  // Phones: swipe the calendar sideways to change month (left = next, right = previous).
  // Mostly-horizontal swipes only, so vertical scrolling and taps behave as before.
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  function onTouchStart(e: TouchEvent) {
    swiped.current = false;
    swipe.current = e.touches.length === 1 && window.matchMedia("(max-width: 767px)").matches ? { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY } : null;
  }
  function onTouchEnd(e: TouchEvent) {
    const start = swipe.current;
    swipe.current = null;
    const t = e.changedTouches[0];
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    const step = dx < 0 ? 1 : -1;
    swiped.current = true;
    setTimeout(() => (swiped.current = false), 400);
    setMonth((m) => shiftMonth(m, step));
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      weeksRef.current?.animate(
        [
          { transform: `translateX(${step * 25}%)`, opacity: 0 },
          { transform: "none", opacity: 1 },
        ],
        { duration: 200, easing: "ease-out" },
      );
    }
  }

  return (
    <div className="grid gap-4 pb-20 md:pb-0 lg:h-[calc(100dvh-8.5rem)] lg:min-h-[34rem] lg:grid-cols-[minmax(0,1fr)_20rem]">
      {/* Calendar */}
      <section aria-label="Calendar" className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-surface">
        <div className="flex items-center gap-2 border-b border-border px-4 py-3">
          <h2 className="mr-auto text-lg font-semibold">{monthLabel}</h2>
          <button
            type="button"
            onClick={() => setMonth(monthStart(today))}
            className="rounded-lg border border-border px-3 py-1.5 text-sm hover:border-accent/50"
          >
            Today
          </button>
          <button type="button" aria-label="Previous month" onClick={() => setMonth((m) => shiftMonth(m, -1))} className="rounded-lg p-2 hover:bg-background">
            <Arrow dir="left" />
          </button>
          <button type="button" aria-label="Next month" onClick={() => setMonth((m) => shiftMonth(m, 1))} className="rounded-lg p-2 hover:bg-background">
            <Arrow dir="right" />
          </button>
        </div>

        <div className="grid grid-cols-7 border-b border-border text-center text-xs font-medium uppercase tracking-wider text-muted">
          {WEEKDAYS.map((d) => (
            <div key={d} className={`py-2 ${d === "Sun" ? "bg-accent/[0.06] text-accent" : ""}`}>
              <span className="sm:hidden">{d[0]}</span>
              <span className="hidden sm:inline">{d}</span>
            </div>
          ))}
        </div>

        <div
          ref={weeksRef}
          className="flex min-h-0 flex-1 flex-col"
          onTouchStart={onTouchStart}
          onTouchMove={(e) => {
            if (e.touches.length > 1) swipe.current = null;
          }}
          onTouchEnd={onTouchEnd}
          onTouchCancel={() => (swipe.current = null)}
          // A swipe that ends over a day shouldn't also open it.
          onClickCapture={(e) => {
            if (swiped.current) {
              swiped.current = false;
              e.stopPropagation();
              e.preventDefault();
            }
          }}
        >
          {weeks.map((w) => {
            const { segments, hidden } = layoutWeek(w, absences, maxLanes);
            return (
              // Fixed height (basis-0 on desktop): rows never grow to fit more bars.
              <div
                key={w}
                className="grid h-24 shrink-0 grid-cols-7 overflow-hidden border-b border-border last:border-b-0 lg:h-auto lg:min-h-0 lg:flex-1 lg:basis-0"
                style={{
                  gridTemplateRows: `${DAY_HEADER}px ${showEvents ? `${EVENTS}px ` : ""}repeat(${maxLanes}, ${LANE}px) minmax(0, 1fr)`,
                }}
              >
                {Array.from({ length: 7 }, (_, i) => {
                  const date = addDays(w, i);
                  const inMonth = date.slice(0, 7) === month.slice(0, 7);
                  const isToday = date === today;
                  const isCover = coverDates.includes(date);
                  const isPicked = focus.selected.includes(date);
                  const mark = isCover
                    ? "bg-orange-100 ring-2 ring-inset ring-orange-400"
                    : isPicked
                      ? "bg-sky-100 ring-2 ring-inset ring-sky-400"
                      : focus.options.includes(date)
                        ? "bg-sky-50"
                        : "";
                  const flash = isCover || isPicked ? "animate-[day-flash_0.7s_ease-in-out_3]" : "";
                  return (
                    <button
                      key={isCover || isPicked ? `${date}-${flashKey}` : date}
                      type="button"
                      onClick={() => openDay(date)}
                      aria-label={`Absences on ${formatDate(date, { weekday: "long", day: "numeric", month: "long" })}`}
                      style={{ gridColumn: i + 1, gridRow: "1 / -1" }}
                      className={`flex min-h-0 flex-col items-center overflow-hidden pt-1 text-xs hover:bg-background/70 ${i < 6 ? "border-r border-border" : ""} ${
                        mark || (i === 6 ? "bg-accent/[0.06]" : "")
                      } ${inMonth ? "" : "bg-background/60 text-muted/70"} ${flash}`}
                    >
                      <span
                        className={`flex h-6 min-w-6 items-center justify-center rounded-full px-1 ${
                          isToday ? "bg-accent font-semibold text-accent-foreground" : ""
                        }`}
                      >
                        {dayNumber(date)}
                      </span>
                      {hidden[i]! > 0 && (
                        <span aria-hidden className="mt-auto text-sm font-bold leading-3 tracking-widest text-muted">
                          …
                        </span>
                      )}
                    </button>
                  );
                })}
                {showEvents &&
                  Array.from({ length: 7 }, (_, i) => {
                    const day = addDays(w, i);
                    const chips = showServices
                      ? serviceChips(servicesByDate.get(day) ?? [])
                      : (mineByDate.get(day) ?? []).map((m) => ({
                          label: `${m.kind === "rehearsal" ? rehearsalLabel([m]) : [ministryOf(m.kind), m.kind.endsWith("_pnp") ? "PnP" : "Svc"].filter(Boolean).join(" ")} · ${ROLE_SHORT[m.role] ?? CATALOGUE_LABEL[m.role] ?? m.role}`,
                          dots: [serviceDot(m)],
                        }));
                    if (!chips.length) return null;
                    // Clicks pass through to the day box, which lists every service that day.
                    return (
                      <div
                        key={`svc-${i}`}
                        style={{ gridColumn: i + 1, gridRow: 2 }}
                        className="pointer-events-none z-10 flex min-w-0 items-center gap-1.5 overflow-hidden px-1"
                      >
                        {chips.map((c) => (
                          <span key={c.label} className="flex min-w-0 items-center gap-1 text-[9px] font-medium leading-[14px] text-foreground sm:text-[10px]">
                            <span aria-hidden className="flex shrink-0 gap-0.5">
                              {c.dots.map((d) => (
                                <span key={d} className={`h-1.5 w-1.5 rounded-full ${d}`} />
                              ))}
                            </span>
                            <span className="truncate">{c.label}</span>
                          </span>
                        ))}
                      </div>
                    );
                  })}
                {segments.map((g) => {
                  const c = colourFor(g.absence.memberId);
                  return (
                    <button
                      key={g.absence.id}
                      type="button"
                      onClick={() => openAbsence(g.absence)}
                      title={`${g.absence.memberName}: ${g.absence.reason} (${describeDates(g.absence)})`}
                      style={{ gridColumn: `${g.col + 1} / span ${g.span}`, gridRow: g.lane + (showEvents ? 3 : 2) }}
                      className={`relative z-10 my-px truncate px-1 text-left text-[9px] font-medium leading-[14px] transition hover:brightness-95 sm:text-[10px] ${c.bar} ${
                        g.startsHere ? "ml-1 rounded-l border-l-2" : ""
                      } ${g.endsHere ? "mr-1 rounded-r" : ""}`}
                    >
                      {g.absence.memberName.split(" ")[0]}
                      <span className="hidden opacity-80 sm:inline"> · {g.absence.reason}</span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </section>

      {/* Upcoming absences */}
      <div className="flex min-h-0 flex-col gap-3">
        {cover && (
          <CoverPanel
            cover={cover}
            onFocus={(options, selected) => {
              setFocus({ options, selected });
              setFlashKey((k) => k + 1);
              setMonth(monthStart(selected[0] ?? cover.session.date));
            }}
          />
        )}
        {servicesOnly ? (
        <section aria-label="Upcoming services" className="flex max-h-[28rem] min-h-0 flex-1 flex-col rounded-xl border border-border bg-surface lg:max-h-none">
          <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
            <h2 className="text-lg font-semibold">Upcoming services</h2>
          </div>
          {upcomingServices.length ? (
            <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto">
              {upcomingServices.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => openSession(s.id, s.kind === "rehearsal")}
                    className="flex w-full items-baseline gap-3 px-4 py-2.5 text-left text-sm hover:bg-background"
                  >
                    {/* A quote-block style bar in the service's colour from the Services page (a rehearsal: its service's). */}
                    <span aria-hidden className={`w-[3px] shrink-0 self-stretch rounded-full ${serviceDot(s)}`} />
                    <span className="-ml-0.5 w-24 shrink-0 text-muted">{formatDate(s.date, { weekday: "short", day: "numeric", month: "short" })}</span>
                    <span className="min-w-0 flex-1 truncate font-medium">{s.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="flex flex-1 items-center justify-center p-6">
              <p className="text-center text-sm text-muted">No upcoming services</p>
            </div>
          )}
        </section>
        ) : (
        <section aria-label="Upcoming absences" className="flex max-h-[28rem] min-h-0 flex-1 flex-col rounded-xl border border-border bg-surface lg:max-h-none">
          <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
            <h2 className="text-lg font-semibold">Absences</h2>
            {isLead &&
              (teamFilter ? (
                <WhoFilter who={who} setWho={setWho} userId={userId} people={people} areas={areas} setAreas={setAreas} options={teamFilter} teamsOnly />
              ) : (
                <WhoFilter who={who} setWho={setWho} userId={userId} people={people} {...(hasAreas ? { areas, setAreas } : {})} />
              ))}
          </div>
          {upcoming.length ? (
            <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto">
              {upcoming.map((a) => {
                // Just who and when; the reason is on the card that opens when clicked.
                return (
                  <li key={a.id}>
                    <button type="button" onClick={() => openAbsence(a)} className="flex w-full items-stretch gap-3 px-4 py-2.5 text-left hover:bg-background">
                      {/* A stripe down the left in the person's colour, like a Notion quote block. */}
                      <span aria-hidden className={`w-[3px] shrink-0 rounded-full ${colourFor(a.memberId).dot}`} />
                      <span className="min-w-0 flex-1 truncate text-sm">
                        <span className="font-medium">{a.memberName}</span>
                        <span className="text-muted"> – {listDates(a)}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="flex flex-1 items-center justify-center p-6">
              <p className="text-center text-sm text-muted">No absences</p>
            </div>
          )}
        </section>
        )}
        {/* Desktop: full width under the box. Mobile: a round floating button, bottom right. */}
        {!readOnly && (
        <button
          type="button"
          onClick={() => openCreate()}
          aria-label="Create absence"
          className="fixed bottom-[calc(1.25rem+var(--bottom-nav))] right-5 z-20 flex h-14 w-14 items-center justify-center rounded-full bg-ink text-ink-foreground shadow-lg hover:bg-ink/90 md:static md:h-10 md:w-full md:rounded-lg md:shadow-none"
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" aria-hidden className="md:hidden">
            <path d="M12 5v14M5 12h14" />
          </svg>
          <span className="hidden text-sm font-medium md:inline">+ Create absence</span>
        </button>
        )}
      </div>

      <dialog
        ref={dayDialogRef}
        aria-labelledby="day-title"
        onClick={(e) => {
          if (e.target === dayDialogRef.current) dayDialogRef.current?.close(); // backdrop
        }}
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl bg-surface p-0 text-foreground shadow-2xl"
      >
        {selectedDay && (
          <DayList
            date={selectedDay}
            services={showServices ? (servicesByDate.get(selectedDay) ?? []) : undefined}
            mine={showServices ? [] : (mineByDate.get(selectedDay) ?? [])}
            absences={onDay(absences, selectedDay)}
            userId={userId}
            canCreate={!readOnly && selectedDay >= today}
            onPick={openAbsence}
            onCreate={() => openCreate(selectedDay)}
            onClose={() => dayDialogRef.current?.close()}
            onOpenSession={openSession}
          />
        )}
      </dialog>

      <dialog
        ref={sessionDialogRef}
        aria-labelledby="session-title"
        onClose={() => setOpened(null)}
        onClick={(e) => {
          if (e.target === sessionDialogRef.current) sessionDialogRef.current?.close(); // backdrop: back to the calendar
        }}
        className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl bg-surface p-0 text-foreground shadow-2xl backdrop:bg-ink/40"
      >
        {opened && <SessionPanel opened={opened} onClose={() => sessionDialogRef.current?.close()} />}
      </dialog>

      <dialog
        ref={dialogRef}
        aria-labelledby="absence-title"
        onClose={() => setEditing(null)}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-surface p-0 text-foreground shadow-2xl"
      >
        <AbsenceForm
          key={draftKey}
          absence={editing}
          defaultStart={draftStart}
          today={today}
          readOnly={editing ? !canEdit(editing) : false}
          onBehalf={Boolean(editing && editing.memberId !== userId)}
          {...(picker ? { picker } : {})}
          onDone={() => dialogRef.current?.close()}
        />
      </dialog>
    </div>
  );
}

/** A session from the calendar: when (and its rehearsal), then the same card as the home page. */
function SessionPanel({
  opened,
  onClose,
}: {
  opened: { rehearsal: boolean; detail: SessionDetail | null; loading: boolean };
  onClose: () => void;
}) {
  const d = opened.detail;
  const at = (t: string | null) => (t ? ` at ${formatTime(t)}` : "");
  const long = (date: string) => formatDate(date, { weekday: "long", day: "numeric", month: "long" });
  const short = (date: string) => formatDate(date, { weekday: "short", day: "numeric", month: "short" });
  return (
    <div className="flex max-h-[85dvh] flex-col">
      <div className="flex items-start justify-between gap-2 border-b border-border px-5 py-4">
        <div className="min-w-0">
          <h2 id="session-title" className="text-lg font-semibold">
            {d ? (opened.rehearsal ? `Rehearsal: ${d.name}` : d.name) : "Session"}
          </h2>
          {d && (
            <p className="text-sm text-muted">
              {opened.rehearsal && d.rehearsal
                ? `${long(d.rehearsal)}${at(rehearsalTime(d))} · for ${short(d.date)}${at(sessionTime(d))}`
                : `${long(d.date)}${at(sessionTime(d))}${d.rehearsal ? ` · Rehearsal ${short(d.rehearsal)}${at(rehearsalTime(d))}` : ""}`}
            </p>
          )}
        </div>
        <button type="button" aria-label="Back to the calendar" onClick={onClose} className="-mr-2 rounded-full p-2 text-muted hover:bg-background">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {opened.loading ? (
          <p className="text-sm text-muted">Loading the session…</p>
        ) : d ? (
          <SessionCard s={d} />
        ) : (
          <p className="text-sm text-muted">This session isn&apos;t available any more.</p>
        )}
      </div>
    </div>
  );
}

function DayList({
  date,
  services,
  mine,
  absences,
  userId,
  canCreate,
  onPick,
  onCreate,
  onClose,
  onOpenSession,
}: {
  date: string;
  /** That day's services, or undefined to leave the section out. */
  services?: ServiceEvent[];
  /** The viewer's own sessions that day. */
  mine: MySession[];
  absences: Absence[];
  userId: string;
  canCreate: boolean;
  onPick: (a: Absence) => void;
  onCreate: () => void;
  onClose: () => void;
  /** Open a session's panel ("<id>:rehearsal" for a rehearsal). */
  onOpenSession: (id: string, rehearsal: boolean) => void;
}) {
  return (
    <div className="flex max-h-[80dvh] flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-4">
        <h2 id="day-title" className="text-lg font-semibold">
          {formatDate(date, { weekday: "long", day: "numeric", month: "long" })}
        </h2>
        <button type="button" aria-label="Close" onClick={onClose} className="-mr-2 rounded-full p-2 text-muted hover:bg-background">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
      {mine.length > 0 && (
        <>
          <h3 className="bg-background px-5 py-1.5 text-xs font-medium uppercase tracking-wider text-muted">You&apos;re serving</h3>
          <ul className="divide-y divide-border">
            {mine.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => onOpenSession(s.id, s.kind === "rehearsal")}
                  className="flex w-full items-baseline gap-2.5 px-5 py-1.5 text-left text-xs hover:bg-background"
                >
                  <span aria-hidden className={`h-2 w-2 shrink-0 translate-y-px rounded-full ${serviceDot(s)}`} />
                  <span className="min-w-0 flex-1">
                    {s.kind === "rehearsal" ? rehearsalLabel([s]) : s.name} · {ROLE_SHORT[s.role] ?? CATALOGUE_LABEL[s.role] ?? s.role}
                    <RehearsalFor s={s.forSession} />
                  </span>
                  <span aria-hidden className="text-muted">›</span>
                </button>
              </li>
            ))}
          </ul>
          <h3 className="bg-background px-5 py-1.5 text-xs font-medium uppercase tracking-wider text-muted">Absences</h3>
        </>
      )}
      {services && (
        <>
          <h3 className="bg-background px-5 py-1.5 text-xs font-medium uppercase tracking-wider text-muted">Services</h3>
          {services.length ? (
            <ul className="divide-y divide-border">
              {services.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => onOpenSession(s.id, s.kind === "rehearsal")}
                    className="flex w-full items-baseline gap-2.5 px-5 py-1.5 text-left text-xs hover:bg-background"
                  >
                    <span aria-hidden className={`h-2 w-2 shrink-0 translate-y-px rounded-full ${serviceDot(s)}`} />
                    <span className="min-w-0 flex-1">
                      {s.kind === "rehearsal" ? rehearsalLabel([s]) : s.name}
                      <RehearsalFor s={s.forSession} />
                    </span>
                    <span aria-hidden className="text-muted">›</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-5 py-3 text-sm text-muted">No services</p>
          )}
          <h3 className="bg-background px-5 py-1.5 text-xs font-medium uppercase tracking-wider text-muted">Absences</h3>
        </>
      )}
      {absences.length ? (
        <ul className="divide-y divide-border">
          {absences.map((a) => (
            <li key={a.id}>
              <button type="button" onClick={() => onPick(a)} className="flex w-full items-stretch gap-2.5 px-5 py-1.5 text-left text-xs hover:bg-background">
                {/* A stripe down the left in the person's colour, like a Notion quote block. */}
                <span aria-hidden className={`w-[3px] shrink-0 rounded-full ${colourFor(a.memberId).dot}`} />
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-medium">{a.memberName}</span>
                  {a.memberId === userId && <span className="text-muted"> (you)</span>}
                  <span className="text-muted"> · {a.reason}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className={`px-5 text-sm text-muted ${services ? "py-3" : "py-8 text-center"}`}>No absences</p>
      )}
      </div>
      {canCreate && (
        <div className="border-t border-border p-4">
          <button type="button" onClick={onCreate} className="h-10 w-full rounded-lg bg-ink text-sm font-medium text-ink-foreground hover:bg-ink/90">
            + Create absence on this day
          </button>
        </div>
      )}
    </div>
  );
}

/** The new / edit absence form (the calendar's popup; also the Roster page's "+ New absence"). */
export function AbsenceForm({
  absence,
  defaultStart,
  today,
  readOnly,
  onBehalf = false,
  picker,
  onDone,
}: {
  absence: Absence | null;
  defaultStart: string;
  today: string;
  readOnly: boolean;
  /** A lead changing someone on their team's absence: worded for that person, done as they would. */
  onBehalf?: boolean;
  /** A lead's new absence: who it's for ("Me" first, then their team), picked at the top. */
  picker?: { me: Person; people: Person[] };
  onDone: () => void;
}) {
  const [forId, setForId] = useState(picker?.me.id ?? "");
  const [start, setStart] = useState(absence?.startsOn ?? defaultStart);
  const [end, setEnd] = useState(absence?.endsOn ?? defaultStart);
  const [singleDay, setSingleDay] = useState(absence ? absence.startsOn === absence.endsOn : true);
  const [reason, setReason] = useState(absence?.reason === "Absence" ? "" : (absence?.reason ?? ""));
  const [confirmDelete, setConfirmDelete] = useState(false);
  /** New absences only: how it repeats, and the last day it can start on. */
  const [repeat, setRepeat] = useState<Repeat>("none");
  const [until, setUntil] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [covering, setCovering] = useState<{ input: AbsenceInput; clashes: AbsenceClash[] } | null>(null);
  const [pending, start_] = useTransition();

  if (absence && readOnly) {
    return (
      <div className="space-y-4 p-6">
        <div className="flex items-center gap-3">
          <span aria-hidden className={`h-3 w-3 rounded-full ${colourFor(absence.memberId).dot}`} />
          <h2 id="absence-title" className="text-lg font-semibold">
            {absence.memberName}
          </h2>
        </div>
        <dl className="space-y-2 text-sm">
          <div>
            <dt className="text-xs uppercase tracking-wider text-muted">When</dt>
            <dd>{describeDates(absence)}</dd>
          </div>
          {absence.repeatLabel && (
            <div>
              <dt className="text-xs uppercase tracking-wider text-muted">Repeats</dt>
              <dd>{absence.repeatLabel}</dd>
            </div>
          )}
          <div>
            <dt className="text-xs uppercase tracking-wider text-muted">Reason</dt>
            <dd>{absence.reason}</dd>
          </div>
        </dl>
        <div className="flex justify-end">
          <button type="button" onClick={onDone} className="rounded-lg border border-border px-4 py-2 text-sm font-medium">
            Close
          </button>
        </div>
      </div>
    );
  }

  // Whose absence it is when that's not the viewer: the one being changed, or the person picked for a new one.
  const subject: Person | null = absence
    ? onBehalf
      ? { id: absence.memberId, name: absence.memberName }
      : null
    : picker && forId !== picker.me.id
      ? (picker.people.find((p) => p.id === forId) ?? null)
      : null;

  const save = () =>
    start_(async () => {
      setError(null);
      const input: AbsenceInput = {
        id: absence?.id,
        ...(!absence && subject ? { memberId: subject.id } : {}),
        startsOn: start,
        endsOn: singleDay ? start : end,
        reason,
        ...(!absence && repeat !== "none" ? { repeat, until: until || defaultUntil(repeat, start) } : {}),
      };
      const r = await saveAbsence(input);
      if (r.ok) onDone();
      // It falls on sessions they've confirmed: find cover for those first, or it isn't added.
      else if (r.clashes?.length) setCovering({ input, clashes: r.clashes });
      else setError(r.message);
    });
  const remove = (scope: "one" | "following" | "all" = "one") =>
    start_(async () => {
      setError(null);
      const r = await deleteAbsence(absence!.id, scope);
      if (r.ok) onDone();
      else setError(r.message);
    });

  const inputClass = "w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-accent";

  return (
    <>
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="space-y-4 p-6"
    >
      <h2 id="absence-title" className="text-lg font-semibold">
        {absence ? (onBehalf ? `Edit ${absence.memberName}'s absence` : "Edit absence") : "Create absence"}
      </h2>

      {!absence && picker && (
        <label className="block space-y-1">
          <span className="text-sm font-medium">Name</span>
          <PersonPicker me={picker.me} people={picker.people} value={forId} onChange={setForId} className={inputClass} />
        </label>
      )}

      <div className={`grid gap-3 ${singleDay ? "" : "sm:grid-cols-2"}`}>
        <label className="block space-y-1">
          <span className="text-sm font-medium">{singleDay ? "Date" : "Start date"}</span>
          <DateField
            required
            value={start}
            {...(absence ? {} : { min: today })}
            onChange={(v) => {
              setStart(v);
              if (end < v) setEnd(v);
              // Repeating: an end before the new start moves on with it.
              if (until && v && until < v) setUntil(defaultUntil(repeat, v));
            }}
            className={inputClass}
          />
        </label>
        {!singleDay && (
          <label className="block space-y-1">
            <span className="text-sm font-medium">End date</span>
            <DateField required value={end} min={start} onChange={setEnd} className={inputClass} />
          </label>
        )}
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={singleDay}
          onChange={(e) => {
            setSingleDay(e.target.checked);
            if (!e.target.checked && end < start) setEnd(start);
          }}
          className="h-4 w-4 accent-[var(--accent)]"
        />
        Single day
      </label>

      {/* Repeat, like Google Calendar's menu (new absences only; a repeat's days are saved one by one). */}
      {!absence ? (
        <div className={`grid gap-3 ${repeat === "none" ? "" : "sm:grid-cols-2"}`}>
          <label className="block space-y-1">
            <span className="text-sm font-medium">Repeat</span>
            <select
              value={repeat}
              onChange={(e) => {
                const r = e.target.value as Repeat;
                setRepeat(r);
                setUntil(r === "none" || !start ? "" : defaultUntil(r, start));
              }}
              className={inputClass}
            >
              {REPEATS.map((r) => (
                <option key={r} value={r}>
                  {repeatLabel(r, start)}
                </option>
              ))}
            </select>
          </label>
          {repeat !== "none" && (
            <label className="block space-y-1">
              <span className="text-sm font-medium">Ends</span>
              <DateField
                required
                value={until || (start ? defaultUntil(repeat, start) : "")}
                min={start}
                {...(start ? { max: new Date(Date.parse(start) + repeatLimitDays(repeat) * 86_400_000).toISOString().slice(0, 10) } : {})}
                onChange={setUntil}
                className={inputClass}
              />
            </label>
          )}
        </div>
      ) : (
        absence.repeatLabel && (
          <p className="rounded-lg bg-background px-3 py-2 text-sm text-muted">
            Part of a repeating absence ({absence.repeatLabel}). Changes here are for these days only.
          </p>
        )
      )}

      <label className="block space-y-1">
        <span className="text-sm font-medium">
          Reason <span className="font-normal text-muted">(optional)</span>
        </span>
        <input
          value={reason}
          maxLength={80}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Absence"
          className={inputClass}
        />
      </label>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3 pt-1">
        {absence &&
          // A repeating one asks which, in its own popup (DeleteSeriesDialog, below).
          (confirmDelete && !absence.seriesId ? (
            <span className="flex flex-wrap items-center gap-2 text-sm">
              Delete this absence?
              <button type="button" disabled={pending} onClick={() => remove()} className="rounded-lg bg-danger px-3 py-1.5 font-medium text-white disabled:opacity-50">
                {pending ? "Deleting…" : "Delete"}
              </button>
              <button type="button" onClick={() => setConfirmDelete(false)} className="text-muted">
                Keep
              </button>
            </span>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} className="text-sm font-medium text-danger hover:underline">
              Delete
            </button>
          ))}
        <span className="ml-auto flex items-center gap-3">
          <button type="button" onClick={onDone} className="text-sm text-muted">
            Cancel
          </button>
          <button type="submit" disabled={pending} className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-ink-foreground hover:bg-ink/90 disabled:opacity-60">
            {pending && !confirmDelete ? "Saving…" : "Save"}
          </button>
        </span>
      </div>
    </form>
    {confirmDelete && absence?.seriesId && (
      <DeleteSeriesDialog pending={pending} onCancel={() => setConfirmDelete(false)} onDelete={(scope) => remove(scope)} />
    )}
    {covering && (
      <AbsenceCoverDialog
        absence={covering.input}
        clashes={covering.clashes}
        {...(subject ? { member: subject } : {})}
        onCancel={() => {
          setCovering(null);
          setError(
            subject
              ? `Not saved. ${subject.name.split(" ")[0]} is serving on ${covering.clashes.length === 1 ? "that day" : "days in this absence"}, so find someone to cover ${covering.clashes.length === 1 ? "it" : "them"} first.`
              : covering.clashes.length === 1
                ? "Not saved. You're serving that day, so find someone to cover it to add this absence."
                : "Not saved. You're serving on days in this absence, so find someone to cover them to add it.",
          );
        }}
        onSaved={() => {
          setCovering(null);
          onDone();
        }}
      />
    )}
    </>
  );
}

/** Deleting an absence from a repeating series: which ones, like Google Calendar's "Delete recurring event". */
function DeleteSeriesDialog({ pending, onCancel, onDelete }: { pending: boolean; onCancel: () => void; onDelete: (scope: "one" | "following" | "all") => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [scope, setScope] = useState<"one" | "following" | "all">("one");
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  const options = [
    ["one", "This absence"],
    ["following", "This and following absences"],
    ["all", "All absences"],
  ] as const;
  return (
    <dialog
      ref={ref}
      aria-labelledby="delete-series-title"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      // Clicking outside it cancels, without the absence popup behind it hearing the click.
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onCancel();
      }}
      className="m-auto w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-border bg-surface p-0 text-foreground shadow-xl backdrop:bg-black/40"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onDelete(scope);
        }}
        className="space-y-5 p-6"
      >
        <h2 id="delete-series-title" className="text-lg font-semibold">
          Delete repeating absence
        </h2>
        <fieldset className="space-y-3">
          <legend className="sr-only">Which to delete</legend>
          {options.map(([value, label]) => (
            <label key={value} className="flex cursor-pointer items-center gap-3 text-sm">
              <input type="radio" name="delete-scope" value={value} checked={scope === value} onChange={() => setScope(value)} className="h-4 w-4 accent-[var(--accent)]" />
              {label}
            </label>
          ))}
        </fieldset>
        <div className="flex items-center justify-end gap-3">
          <button type="button" onClick={onCancel} className="text-sm text-muted">
            Cancel
          </button>
          <button type="submit" disabled={pending} className="rounded-lg bg-danger px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
            {pending ? "Deleting…" : "OK"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function Arrow({ dir }: { dir: "left" | "right" }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={dir === "left" ? "m15 18-6-6 6-6" : "m9 18 6-6-6-6"} />
    </svg>
  );
}
