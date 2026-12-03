import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { ActionForm } from "@/components/action-form";
import { SettingsSubpage, card } from "@/components/settings/settings-subpage";
import { changeEmail, changeOwnPassword } from "../actions";

export const metadata: Metadata = { title: "Change Email or Password · Brighton Serving" };

const input =
  "block w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm font-normal outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 placeholder:text-muted sm:text-xs";

async function Account() {
  const user = await requireUser("any");
  if (user.viewingAsPerson) {
    return <p className={`${card} text-sm text-muted`}>Developers can&apos;t change someone else&apos;s email or password.</p>;
  }
  return (
    <div className="space-y-6">
      <section className={card}>
        <div>
          <h2 className="text-base font-semibold">Email</h2>
          <p className="mt-1 text-xs text-muted">
            You log in with <span className="font-medium text-foreground">{user.email}</span>. A new email works straight away, on every
            team you&apos;re on, so check it&apos;s typed right.
          </p>
        </div>
        {/* The fields' names are placeholder text in the boxes, not labels above them (2 Dec 2026). */}
        <ActionForm action={changeEmail} submitLabel="Change email" align="end-phone" className="space-y-3">
          <input name="email" type="email" autoComplete="email" required placeholder="New email" aria-label="New email" className={input} />
        </ActionForm>
      </section>
      <section className={card}>
        <h2 className="text-base font-semibold">Password</h2>
        <ActionForm action={changeOwnPassword} submitLabel="Change password" align="end-phone" className="space-y-3">
          <input name="current" type="password" autoComplete="current-password" required placeholder="Current password" aria-label="Current password" className={input} />
          {/* 16px more above the new password; new and confirm 4px apart (space-y-3 spaces with margin-bottom at zero
              specificity, so mb-1 wins). No "at least 8 characters" hint or minLength: the action says so only when it's too short. */}
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            required
            placeholder="New password"
            aria-label="New password"
            className={`${input} mb-1 mt-4`}
          />
          <input name="confirm" type="password" autoComplete="new-password" required placeholder="Confirm new password" aria-label="Confirm new password" className={input} />
        </ActionForm>
      </section>
    </div>
  );
}

export default function AccountPage() {
  return (
    <SettingsSubpage title="Change Email or Password">
      <Account />
    </SettingsSubpage>
  );
}
