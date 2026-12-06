/** Birthdays: month and day only, "MM-DD" (profiles.birthday). Shared by the server and the browser. */

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** The most days a month can have (February counts the 29th). */
export const daysIn = (month: number) => [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 31;

/** "MM-DD" from a month (1–12) and day, or null if either is missing or the day doesn't exist. */
export function birthdayOf(month: unknown, day: unknown): string | null {
  const m = Number(month);
  const d = Number(day);
  if (!Number.isInteger(m) || !Number.isInteger(d) || m < 1 || m > 12 || d < 1 || d > daysIn(m)) return null;
  return `${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** "14 March", for showing. */
export function birthdayLabel(b: string): string {
  const [m, d] = b.split("-").map(Number);
  return `${d} ${MONTHS[(m ?? 1) - 1]}`;
}

/** Whether `ymd` (YYYY-MM-DD, the team's today) is this birthday. A 29 February birthday is kept on the 28th in other years. */
export function isBirthday(birthday: string | null | undefined, ymd: string): boolean {
  if (!birthday) return false;
  const md = ymd.slice(5);
  if (birthday === md) return true;
  const year = Number(ymd.slice(0, 4));
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return birthday === "02-29" && !leap && md === "02-28";
}
