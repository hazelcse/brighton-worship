import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { ActionForm } from "@/components/action-form";
import { KIND_TITLE, memberKinds, type TeamKind } from "@/lib/teams";
import { SettingsSubpage, card } from "@/components/settings/settings-subpage";
import { setLandingKind } from "../actions";

export const metadata: Metadata = { title: "Multi-Team Landing Page · Brighton Serving" };

async function Landing() {
  const user = await requireUser("any");
  const [kinds, { data: profile }] = await Promise.all([
    memberKinds(user.id),
    createAdminClient().from("profiles").select("landing_kind").eq("id", user.id).maybeSingle(),
  ]);
  const both = kinds.has("worship") && kinds.has("media");
  const landing: TeamKind = profile?.landing_kind === "media" ? "media" : "worship";
  return (
    <section className={card}>
      <p className="text-sm text-muted">
        {both
          ? "You're on a worship team and a media team. Choose which one opens when you log in; you can still switch from the profile menu."
          : "You're on one kind of team, so you always land on it when you log in."}
      </p>
      {both && (
        <ActionForm action={setLandingKind} submitLabel="Save" className="space-y-2">
          {(["worship", "media"] as const).map((k) => (
            <label key={k} className="flex items-center gap-3 rounded-lg border border-border px-3 py-2.5 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent/5">
              <input type="radio" name="landing" value={k} defaultChecked={landing === k} className="accent-accent" />
              {KIND_TITLE[k]}
            </label>
          ))}
        </ActionForm>
      )}
    </section>
  );
}

export default function LandingPage() {
  return (
    <SettingsSubpage title="Multi-Team Landing Page">
      <Landing />
    </SettingsSubpage>
  );
}
