import Link from "next/link";
import { Suspense } from "react";

/** A settings page opened from /settings: "← Settings", its title (and a line under it), then its cards. */
export function SettingsSubpage({ title, intro, children }: { title: string; intro?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link href="/settings" className="text-sm text-muted hover:text-foreground">
        ← Settings
      </Link>
      <div>
        <h1 className="font-display text-xl font-semibold sm:text-2xl">{title}</h1>
        {intro && <p className="mt-1 text-sm text-muted">{intro}</p>}
      </div>
      <Suspense fallback={<div className="h-40 animate-pulse rounded-xl border border-border bg-surface" />}>{children}</Suspense>
    </div>
  );
}

export const card = "space-y-4 rounded-xl border border-border bg-surface p-4 sm:p-5";
