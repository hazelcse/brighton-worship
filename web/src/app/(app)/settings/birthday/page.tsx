import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { ActionForm } from "@/components/action-form";
import { BirthdayField } from "@/components/birthday-field";
import { SettingsSubpage, card } from "@/components/settings/settings-subpage";
import { setOwnBirthday } from "../actions";

export const metadata: Metadata = { title: "Birthday · Brighton Serving" };

/** Their own birthday (month and day): the same one their team lead can set on the member form. */
async function Birthday() {
  const user = await requireUser("any");
  if (user.viewingAsPerson) {
    return <p className={`${card} text-sm text-muted`}>Developers can&apos;t change someone else&apos;s birthday.</p>;
  }
  const { data } = await createAdminClient().from("profiles").select("birthday").eq("id", user.id).maybeSingle();
  return (
    <section className={card}>
      <div>
        <h2 className="text-base font-semibold">Birthday</h2>
        <p className="mt-1 text-xs text-muted">Just the day and month, no year. On the day, your home page wishes you a happy birthday. Leave both blank to remove it.</p>
      </div>
      <ActionForm action={setOwnBirthday} submitLabel="Save" align="end-phone" className="space-y-3">
        <BirthdayField birthday={(data?.birthday as string | null) ?? null} legend={false} />
      </ActionForm>
    </section>
  );
}

export default function BirthdayPage() {
  return (
    <SettingsSubpage title="Birthday">
      <Birthday />
    </SettingsSubpage>
  );
}
