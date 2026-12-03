import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { asFont, asTextSize } from "@/lib/prefs";
import { SettingsSubpage, card } from "@/components/settings/settings-subpage";
import { FontPicker, TextSizePicker } from "@/components/settings/text-size-picker";

export const metadata: Metadata = { title: "Font Size and Type · Brighton Serving" };

async function TextSize() {
  const user = await requireUser("any");
  const { data } = await createAdminClient().from("profiles").select("text_size, font").eq("id", user.id).maybeSingle();
  return (
    <>
      <section className={card}>
        <h2 className="text-base font-semibold">Text size</h2>
        <TextSizePicker initial={asTextSize(data?.text_size)} canSave={!user.viewingAsPerson} />
      </section>
      <section className={card}>
        <h2 className="text-base font-semibold">Font type</h2>
        <FontPicker initial={asFont(data?.font)} canSave={!user.viewingAsPerson} />
      </section>
    </>
  );
}

export default function TextSizePage() {
  return (
    <SettingsSubpage title="Font Size and Type" intro="The app's text size and font, on every device you log in on.">
      <TextSize />
    </SettingsSubpage>
  );
}
