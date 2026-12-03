import { ATTACHED_ROLES, ROLES } from "@/lib/roster";

/** A personal session (someone's own: no date, not on a roster): its name until they give it one. */
export const UNTITLED_SESSION = "Untitled session";

/** How many one person can have at a time (ones they made). The database checks it too (personal_session_limit). */
export const MAX_PERSONAL_SESSIONS = 5;

/** Its band is typed in: names, not members. */
export type PersonalBandMember = { role: string; name: string };

/** The parts a personal session's band can have. */
export const PERSONAL_PARTS = ROLES.filter((r) => !ATTACHED_ROLES.includes(r.value) && r.value !== "adult mentor");

/** A band as stored or sent from the browser, tidied: in part order, without blanks. */
export function cleanPersonalBand(raw: unknown): PersonalBandMember[] {
  const all = (Array.isArray(raw) ? raw : []).map((m) => ({
    role: typeof m?.role === "string" ? m.role : "",
    name: typeof m?.name === "string" ? m.name.trim().slice(0, 80) : "",
  }));
  return PERSONAL_PARTS.flatMap((p) => all.filter((m) => m.role === p.value && m.name)).slice(0, 60);
}
