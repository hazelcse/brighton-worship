/** Checking what someone typed for an absence. Shared by the absence actions. */

export type AbsenceInput = {
  id?: string;
  /** New absences only: whose it is, for a lead adding one for someone on their team (the viewer's own by default). */
  memberId?: string;
  startsOn: string;
  endsOn: string;
  reason: string;
  /** New absences only: repeat it, Google Calendar style, until `until` (its last start, inclusive). */
  repeat?: Repeat;
  until?: string;
};

/** A run of days away (YYYY-MM-DD, inclusive). */
export type DayRange = { startsOn: string; endsOn: string };

/** How a new absence repeats (the options of Google Calendar's own menu). */
export type Repeat = "none" | "daily" | "weekly" | "monthly" | "yearly" | "weekdays";
export const REPEATS: Repeat[] = ["none", "daily", "weekly", "monthly", "yearly", "weekdays"];

const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_ABSENCE_REASON = 80;

/** The absence tidied up, or the message to show if it can't be saved. */
export function cleanAbsence(input: AbsenceInput): { startsOn: string; endsOn: string; reason: string } | { error: string } {
  const startsOn = String(input.startsOn ?? "");
  const endsOn = String(input.endsOn || startsOn);
  const reason = String(input.reason ?? "").trim().replace(/\s+/g, " ") || "Absence";
  if (!DATE.test(startsOn) || !DATE.test(endsOn)) return { error: "Choose a date." };
  if (endsOn < startsOn) return { error: "The end date can't be before the start date." };
  if (reason.length > MAX_ABSENCE_REASON) return { error: `Keep the reason under ${MAX_ABSENCE_REASON} characters.` };
  return { startsOn, endsOn, reason };
}

/** Longest range someone can mark themselves away for when turning down a request. */
export const MAX_DECLINE_DAYS = 92;

const dayNumber = (ymd: string) => Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10)) / 86_400_000;
/** A YYYY-MM-DD that is a real calendar day (not 2026-02-31). */
const realDay = (ymd: string) => DATE.test(ymd) && new Date(dayNumber(ymd) * 86_400_000).toISOString().slice(0, 10) === ymd;

/**
 * The days to mark someone away when they turn down a serve request: one of the request's own days
 * (its service day or rehearsal day), or a range that takes in at least one of them. Nothing chosen
 * means the service day, as before.
 */
export function declineAbsence(
  choice: { startsOn?: string | null; endsOn?: string | null } | null | undefined,
  days: { service: string; rehearsal?: string | null },
): { startsOn: string; endsOn: string } | { error: string } {
  const own = [days.service, ...(days.rehearsal ? [days.rehearsal] : [])];
  const startsOn = String(choice?.startsOn ?? "") || days.service;
  const endsOn = String(choice?.endsOn ?? "") || startsOn;
  if (!realDay(startsOn) || !realDay(endsOn)) {
    return { error: "Choose the day you're away." };
  }
  if (startsOn === endsOn && own.includes(startsOn)) return { startsOn, endsOn };
  if (endsOn < startsOn) return { error: "The end date can't be before the start date." };
  if (dayNumber(endsOn) - dayNumber(startsOn) + 1 > MAX_DECLINE_DAYS) {
    return { error: `Keep the dates within ${MAX_DECLINE_DAYS} days. Add a longer absence on your schedule.` };
  }
  if (!own.some((d) => startsOn <= d && d <= endsOn)) {
    return { error: "The dates must include the service day or its rehearsal." };
  }
  return { startsOn, endsOn };
}

// ---- Repeating absences ---------------------------------------------------------------------------

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const NTH = ["first", "second", "third", "fourth"];

const toDay = (n: number) => new Date(n * 86_400_000).toISOString().slice(0, 10);
const weekdayOf = (ymd: string) => new Date(dayNumber(ymd) * 86_400_000).getUTCDay();
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m: 1–12
/** Which of its weekday in the month the date is: 1–4, or 5 for the last (Google says "last" for a 5th). */
const nthOf = (ymd: string) => {
  const d = +ymd.slice(8, 10);
  return d + 7 > daysInMonth(+ymd.slice(0, 4), +ymd.slice(5, 7)) ? 5 : Math.ceil(d / 7);
};

/** The menu's words for each option, for an absence starting on `start`: "Weekly on Wednesday", "Monthly on the first Wednesday"… */
export function repeatLabel(repeat: Repeat, start: string): string {
  // No start date picked yet: the plain words.
  if (!realDay(start)) return { none: "Does not repeat", daily: "Daily", weekly: "Weekly", monthly: "Monthly", yearly: "Annually", weekdays: "Every weekday (Monday to Friday)" }[repeat];
  const weekday = WEEKDAYS[weekdayOf(start)];
  const n = nthOf(start);
  switch (repeat) {
    case "none":
      return "Does not repeat";
    case "daily":
      return "Daily";
    case "weekly":
      return `Weekly on ${weekday}`;
    case "monthly":
      return `Monthly on the ${n === 5 ? "last" : NTH[n - 1]} ${weekday}`;
    case "yearly":
      return `Annually on ${MONTHS[+start.slice(5, 7) - 1]} ${+start.slice(8, 10)}`;
    case "weekdays":
      return "Every weekday (Monday to Friday)";
  }
}

/** How far ahead a repeat can run: two years (ten for one a year). */
export const repeatLimitDays = (repeat: Repeat) => (repeat === "yearly" ? 3653 : 731);

/** Where a repeat stops by default: three months on (a year on for one a year). */
export function defaultUntil(repeat: Repeat, start: string): string {
  const y = +start.slice(0, 4);
  const m = +start.slice(5, 7);
  if (repeat === "yearly") return `${y + 1}-${start.slice(5)}`.replace(/-02-29$/, "-02-28");
  const to = new Date(Date.UTC(y, m - 1 + 3, 1));
  const d = Math.min(+start.slice(8, 10), daysInMonth(to.getUTCFullYear(), to.getUTCMonth() + 1));
  return `${to.getUTCFullYear()}-${String(to.getUTCMonth() + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** The day each repeat starts on, from `start` up to `until` (inclusive), in order. */
function repeatStarts(repeat: Repeat, start: string, until: string): string[] {
  const out: string[] = [];
  const first = dayNumber(start);
  const last = dayNumber(until);
  if (repeat === "none") return [start];
  if (repeat === "daily" || repeat === "weekly" || repeat === "weekdays") {
    const step = repeat === "weekly" ? 7 : 1;
    for (let n = first; n <= last; n += step) {
      const wd = new Date(n * 86_400_000).getUTCDay();
      if (repeat !== "weekdays" || (wd >= 1 && wd <= 5)) out.push(toDay(n));
    }
    return out;
  }
  const y0 = +start.slice(0, 4);
  const m0 = +start.slice(5, 7);
  if (repeat === "yearly") {
    // 29 February: only in leap years, as Google does.
    for (let y = y0; ; y++) {
      const ymd = `${y}${start.slice(4)}`;
      if (ymd > until) break;
      if (realDay(ymd)) out.push(ymd);
    }
    return out;
  }
  // Monthly on the nth (or last) weekday.
  const weekday = weekdayOf(start);
  const n = nthOf(start);
  for (let i = 0; ; i++) {
    const y = y0 + Math.floor((m0 - 1 + i) / 12);
    const m = ((m0 - 1 + i) % 12) + 1;
    const firstWd = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    let d = 1 + ((weekday - firstWd + 7) % 7) + 7 * (n === 5 ? 0 : n - 1);
    if (n === 5) while (d + 7 <= daysInMonth(y, m)) d += 7;
    const ymd = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    if (ymd > until) break;
    out.push(ymd);
  }
  return out;
}

/**
 * The days a (possibly repeating) absence takes, as runs of days: each repeat lasts as long as the
 * first, and runs that touch or overlap are joined (a daily one is one long run, every weekday one
 * run a week). Or the message to show if it can't be saved.
 */
export function absenceRanges(input: AbsenceInput): { ranges: DayRange[]; repeat: Repeat; label: string | null } | { error: string } {
  const clean = cleanAbsence(input);
  if ("error" in clean) return clean;
  const repeat: Repeat = REPEATS.includes(input.repeat as Repeat) ? (input.repeat as Repeat) : "none";
  if (repeat === "none" || input.id) return { ranges: [{ startsOn: clean.startsOn, endsOn: clean.endsOn }], repeat: "none", label: null };
  const until = String(input.until ?? "");
  if (!realDay(until)) return { error: "Choose when it stops repeating." };
  if (until < clean.startsOn) return { error: "It has to stop repeating after it starts." };
  if (dayNumber(until) - dayNumber(clean.startsOn) > repeatLimitDays(repeat)) {
    return { error: repeat === "yearly" ? "Repeat it for up to ten years." : "Repeat it for up to two years." };
  }
  const span = dayNumber(clean.endsOn) - dayNumber(clean.startsOn);
  const runs: DayRange[] = [];
  for (const s of repeatStarts(repeat, clean.startsOn, until)) {
    const e = toDay(dayNumber(s) + span);
    const last = runs[runs.length - 1];
    if (last && dayNumber(s) <= dayNumber(last.endsOn) + 1) {
      if (e > last.endsOn) last.endsOn = e;
    } else runs.push({ startsOn: s, endsOn: e });
  }
  if (!runs.length) return { error: "It never falls on a day it repeats on. Pick another start date." };
  const [y, m, d] = until.split("-").map(Number);
  const label = `${repeatLabel(repeat, clean.startsOn)}, until ${d} ${MONTHS[m! - 1]!.slice(0, 3)} ${y}`;
  return { ranges: runs, repeat, label };
}

/** Whether a day falls in any of these runs. */
export const inRanges = (ranges: DayRange[], ymd: string | null | undefined) => Boolean(ymd) && ranges.some((r) => r.startsOn <= ymd! && ymd! <= r.endsOn);
