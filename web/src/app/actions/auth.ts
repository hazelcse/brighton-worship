"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { TEAM_HOME, VIEW_AS_COOKIE, getSessionUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { TEAM_COOKIE, loginTeam, membership, teamBySlug } from "@/lib/teams";

export type LoginState = { error: string | null; email: string };

export async function signIn(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    return { error: "Enter your email and password.", email };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    return { error: "That email and password don't match an account.", email };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("is_root, is_developer, must_change_password, observer_group, landing_kind")
    .eq("id", data.user.id)
    .single();
  // Inactive members still sign in (inactive only keeps them off new rosters and team emails).
  if (!profile) {
    await supabase.auth.signOut({ scope: "local" });
    return { error: "That email and password don't match an account.", email };
  }
  const jar = await cookies();
  jar.delete(VIEW_AS_COOKIE); // "view as" names a group or person in the last team

  // Root and observers oversee more than one team: they open Brighton Serving,
  // their own view outside every team (no team cookie).
  if (profile.is_root || (profile.observer_group && !profile.is_developer)) {
    jar.delete(TEAM_COOKIE);
    redirect(profile.must_change_password ? "/change-password" : "/home");
  }

  // Everyone else: their own team (whatever the title was showing). Someone on both a worship and
  // a media team gets the one they chose in Settings. Developers aren't on any team.
  const landingKind = profile.landing_kind === "media" || profile.landing_kind === "worship" ? profile.landing_kind : null;
  const team = await loginTeam(data.user.id, { isDeveloper: Boolean(profile.is_developer), landingKind });
  if (!team) {
    await supabase.auth.signOut({ scope: "local" });
    return { error: "You're not on a team yet. Ask a team lead to add you.", email };
  }
  jar.set(TEAM_COOKIE, team.slug, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  // Straight to their team's own home: going via /home would show the worship loader before it
  // redirected a media team to /media.
  redirect(profile.must_change_password ? "/change-password" : TEAM_HOME[team.kind]);
}

export type ChangePasswordState = { error: string | null };

/** First login: replace the default password with one the member chooses. */
export async function changePassword(_prev: ChangePasswordState, formData: FormData): Promise<ChangePasswordState> {
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub as string | undefined;
  if (!userId) return { error: "You are signed out. Please log in again." };

  if (password.length < 8) return { error: "Use at least 8 characters." };
  if (password !== confirm) return { error: "The two passwords don't match." };
  if (password === process.env.DEFAULT_MEMBER_PASSWORD) return { error: "Choose a password that isn't the default one." };

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    return { error: /different from the old/i.test(error.message) ? "Choose a password that isn't the default one." : error.message };
  }
  await createAdminClient().from("profiles").update({ must_change_password: false }).eq("id", userId);
  await createAdminClient().from("audit_log").insert({ actor_id: userId, action: "password.change", target: userId });

  redirect("/home");
}

export async function signOut() {
  const supabase = await createClient();
  // Only this browser. The default ("global") would also end the account's sessions on every
  // other device, e.g. a phone, or other people sharing a developer account.
  await supabase.auth.signOut({ scope: "local" });
  (await cookies()).delete(VIEW_AS_COOKIE); // a developer's "view as" ends with the session
  redirect("/");
}

/**
 * Someone on more than one team (e.g. Main Worship and Youth Worship): switch to another of their
 * teams from the profile menu. Opens that team's home (the media app for a media team).
 */
export async function switchTeam(formData: FormData): Promise<void> {
  const user = await getSessionUser();
  if (!user) redirect("/");
  const realId = user.viewingAsPerson?.realId ?? user.id;
  const team = await teamBySlug(String(formData.get("team") ?? ""));
  // Only a team they're on (root and developers switch from the Teams page instead).
  if (!team || !(await membership(team.id, realId))) redirect(user.team ? TEAM_HOME[user.team.kind] : "/home");
  const jar = await cookies();
  jar.set(TEAM_COOKIE, team.slug, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  jar.delete(VIEW_AS_COOKIE); // "view as" names a group or person in the last team
  redirect(TEAM_HOME[team.kind]);
}
