"use server";

import { revalidatePath } from "next/cache";
import { getSessionUser } from "@/lib/auth";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/env";
import { asFont, asPresentationNav, asTextSize, asTheme, type PrefName } from "@/lib/prefs";
import { memberKinds } from "@/lib/teams";
import { BOTTOM_NAV_MAX } from "@/lib/nav";
import { navPagesForUser } from "@/lib/nav-server";
import type { ActionResult } from "@/app/(app)/team/permissions/actions";
import { birthdayOf } from "@/lib/birthday";

/** The pages in the phone's bottom bar: up to three of the pages they have (Home included), in the order given. */
export async function setBottomNav(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false, message: "You are signed out. Please log in again." };
  if (user.viewingAsPerson) return { ok: false, message: "Developers can't change someone else's settings." };
  const allowed = new Set(navPagesForUser(user).map((p) => p.href));
  const chosen = [...new Set(formData.getAll("page").map(String))];
  if (!chosen.length) return { ok: false, message: "Choose at least one page." };
  if (chosen.length > BOTTOM_NAV_MAX) return { ok: false, message: `Choose up to ${BOTTOM_NAV_MAX} pages.` };
  if (chosen.some((h) => !allowed.has(h))) return { ok: false, message: "One of those pages isn't yours to choose." };
  const { error } = await createAdminClient().from("profiles").update({ bottom_nav: chosen }).eq("id", user.id);
  if (error) return { ok: false, message: error.message };
  revalidatePath("/", "layout");
  return { ok: true, message: "Saved." };
}

/** Someone on both a worship and a media team: which one they land on when they log in. */
export async function setLandingKind(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false, message: "You are signed out. Please log in again." };
  if (user.viewingAsPerson) return { ok: false, message: "Developers can't change someone else's settings." };
  const kind = formData.get("landing");
  if (kind !== "worship" && kind !== "media") return { ok: false, message: "Choose where to land." };
  const kinds = await memberKinds(user.id);
  if (!kinds.has("worship") || !kinds.has("media")) return { ok: false, message: "You're only on one kind of team." };
  const { error } = await createAdminClient().from("profiles").update({ landing_kind: kind }).eq("id", user.id);
  if (error) return { ok: false, message: error.message };
  revalidatePath("/settings");
  return { ok: true, message: "Saved." };
}

/** Settings › Display: light or dark mode, the text size, the font and how presentation mode moves. The page has already applied them. */
export async function setDisplayPref(name: PrefName | "presentationNav", value: string): Promise<ActionResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false, message: "You are signed out. Please log in again." };
  if (user.viewingAsPerson) return { ok: false, message: "Developers can't change someone else's settings." };
  const update =
    name === "theme"
      ? { theme: asTheme(value) }
      : name === "font"
        ? { font: asFont(value) }
        : name === "presentationNav"
          ? { presentation_nav: asPresentationNav(value) }
          : { text_size: asTextSize(value) };
  const { error } = await createAdminClient().from("profiles").update(update).eq("id", user.id);
  if (error) return { ok: false, message: error.message };
  return { ok: true, message: "Saved." };
}

/** Settings › Birthday: their own birthday (month and day), or none. */
export async function setOwnBirthday(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false, message: "You are signed out. Please log in again." };
  if (user.viewingAsPerson) return { ok: false, message: "Developers can't change someone else's settings." };
  const month = formData.get("birthday_month");
  const day = formData.get("birthday_day");
  if (Boolean(month) !== Boolean(day)) return { ok: false, message: "Pick both the day and the month, or neither." };
  const birthday = month ? birthdayOf(month, day) : null;
  if (month && !birthday) return { ok: false, message: "That day isn't in that month." };
  const { error } = await createAdminClient().from("profiles").update({ birthday }).eq("id", user.id);
  if (error) return { ok: false, message: error.message };
  revalidatePath("/settings");
  revalidatePath("/home");
  return { ok: true, message: birthday ? "Saved." : "Removed." };
}

/** Check someone's current password without touching this browser's session. */
async function passwordMatches(email: string, password: string): Promise<boolean> {
  const client = createSupabaseClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  return !error;
}

/** Settings › Login › Change email: the email they log in with (also their email on every team). */
export async function changeEmail(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false, message: "You are signed out. Please log in again." };
  if (user.viewingAsPerson) return { ok: false, message: "Developers can't change someone else's settings." };
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  // No current password asked for (the browser filled it in anyway, at the owner's request 2 Dec 2026).
  if (!/^\S+@\S+\.\S+$/.test(email)) return { ok: false, message: "Enter a valid email." };
  if (email === user.email.toLowerCase()) return { ok: false, message: "That's already your email." };
  const db = createAdminClient();
  const { data: taken } = await db.from("profiles").select("id").eq("email", email).neq("id", user.id).maybeSingle();
  if (taken) return { ok: false, message: "That email already belongs to another account." };
  const { error } = await db.auth.admin.updateUserById(user.id, { email, email_confirm: true });
  if (error) return { ok: false, message: error.message };
  await db.from("profiles").update({ email }).eq("id", user.id);
  await db.from("audit_log").insert({ actor_id: user.id, action: "email.change", target: user.id, details: { from: user.email, to: email } });
  revalidatePath("/", "layout");
  return { ok: true, message: `Saved. Log in with ${email} from now on.` };
}

/** Settings › Login › Change password. */
export async function changeOwnPassword(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false, message: "You are signed out. Please log in again." };
  if (user.viewingAsPerson) return { ok: false, message: "Developers can't change someone else's settings." };
  const current = String(formData.get("current") ?? "");
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (password.length < 8) return { ok: false, message: "Use at least 8 characters." };
  if (password !== confirm) return { ok: false, message: "The two new passwords don't match." };
  if (password === process.env.DEFAULT_MEMBER_PASSWORD) return { ok: false, message: "Choose a password that isn't the default one." };
  if (!(await passwordMatches(user.email, current))) return { ok: false, message: "Your current password isn't right." };
  const { error } = await createAdminClient().auth.admin.updateUserById(user.id, { password });
  if (error) return { ok: false, message: error.message };
  await createAdminClient().from("audit_log").insert({ actor_id: user.id, action: "password.change", target: user.id });
  return { ok: true, message: "Saved. Use your new password next time you log in." };
}
