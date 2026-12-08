import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { PRESENTATION_NAVS, TEXT_SIZES, asPresentationNav, asTextSize, asTheme } from "@/lib/prefs";
import { KIND_TITLE, memberKinds } from "@/lib/teams";
import { DarkModeRow, SettingsGroup, SettingsLink } from "@/components/settings/settings-list";
import { birthdayLabel } from "@/lib/birthday";

export const metadata: Metadata = { title: "Settings · Brighton Serving" };

/** Three groups in one box like the Requests box: Display, Profile, then Login. Each row opens its own page, except Dark Mode's switch. */
async function SettingsView() {
  const user = await requireUser("any");
  const [kinds, { data: profile }] = await Promise.all([
    memberKinds(user.id),
    createAdminClient().from("profiles").select("landing_kind, theme, text_size, birthday, presentation_nav").eq("id", user.id).maybeSingle(),
  ]);
  const both = kinds.has("worship") && kinds.has("media");
  const size = asTextSize(profile?.text_size);
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface">
      <SettingsGroup label="Display">
        <SettingsLink href="/settings/text-size" label="Font Size and Type" value={TEXT_SIZES.find((s) => s.value === size)?.label} />
        <DarkModeRow initial={asTheme(profile?.theme)} canSave={!user.viewingAsPerson} />
        <SettingsLink href="/settings/navbar" label="Mobile Navbar" />
        <SettingsLink
          href="/settings/presentation"
          label="Presentation Mode"
          value={PRESENTATION_NAVS.find((n) => n.value === asPresentationNav(profile?.presentation_nav))?.label}
        />
      </SettingsGroup>
      <SettingsGroup label="Profile">
        <SettingsLink href="/settings/birthday" label="Birthday" value={profile?.birthday ? birthdayLabel(profile.birthday as string) : "Not set"} />
      </SettingsGroup>
      <SettingsGroup label="Login">
        <SettingsLink href="/settings/account" label="Change Email or Password" />
        <SettingsLink
          href="/settings/landing"
          label="Multi-Team Landing Page"
          value={both ? KIND_TITLE[profile?.landing_kind === "media" ? "media" : "worship"] : undefined}
        />
      </SettingsGroup>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="font-display text-xl font-semibold sm:text-2xl">Settings</h1>
      <Suspense fallback={<div className="h-72 animate-pulse rounded-xl border border-border bg-surface" />}>
        <SettingsView />
      </Suspense>
    </div>
  );
}
