import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { asPresentationNav } from "@/lib/prefs";
import { SettingsSubpage, card } from "@/components/settings/settings-subpage";
import { PresentationNavPicker } from "@/components/settings/text-size-picker";

export const metadata: Metadata = { title: "Presentation Mode · Brighton Serving" };

async function Presentation() {
  const user = await requireUser("any");
  const { data } = await createAdminClient().from("profiles").select("presentation_nav").eq("id", user.id).maybeSingle();
  return (
    <section className={card}>
      <h2 className="text-base font-semibold">Moving through the songsheets</h2>
      <PresentationNavPicker initial={asPresentationNav(data?.presentation_nav)} canSave={!user.viewingAsPerson} />
    </section>
  );
}

export default function PresentationPage() {
  return (
    <SettingsSubpage title="Presentation Mode" intro="How presentation mode moves from one songsheet page to the next, on every device you log in on.">
      <Presentation />
    </SettingsSubpage>
  );
}
