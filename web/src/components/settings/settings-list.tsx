"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { applyPref, type Theme } from "@/lib/prefs";
import { setDisplayPref } from "@/app/(app)/settings/actions";

/** A group of settings, headed like a section of the Requests box (small grey capitals on a tint). */
export function SettingsGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <h2 className="bg-background px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted">{label}</h2>
      <ul className="divide-y divide-border">{children}</ul>
    </div>
  );
}

function Chevron() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0 text-muted">
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}

/** A setting that opens its own page: its name, what it's set to (grey, right) and an arrow. */
export function SettingsLink({ href, label, value }: { href: string; label: string; value?: string }) {
  return (
    <li>
      <Link href={href} className="flex min-h-12 items-center gap-3 px-4 py-3 text-sm transition hover:bg-background">
        <span className="flex-1 font-medium">{label}</span>
        {value && <span className="truncate text-muted">{value}</span>}
        <Chevron />
      </Link>
    </li>
  );
}

/** Dark mode: a switch on the right. It changes at once; the choice is saved to their profile. */
export function DarkModeRow({ initial, canSave }: { initial: Theme; canSave: boolean }) {
  const [dark, setDark] = useState(initial === "dark");
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  const toggle = () => {
    const next = !dark;
    setDark(next);
    setError(null);
    applyPref("theme", next ? "dark" : "light");
    if (canSave)
      start(async () => {
        const r = await setDisplayPref("theme", next ? "dark" : "light");
        if (!r.ok) setError(r.message);
      });
  };
  return (
    <li className="px-4 py-3 text-sm">
      <div className="flex min-h-6 items-center gap-3">
        <span id="dark-mode-label" className="flex-1 font-medium">
          Dark Mode
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={dark}
          aria-labelledby="dark-mode-label"
          onClick={toggle}
          className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full bg-border transition aria-checked:bg-accent"
        >
          <span className={`inline-block h-5 w-5 rounded-full bg-surface shadow transition ${dark ? "translate-x-[1.375rem]" : "translate-x-0.5"}`} />
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-1 text-xs text-danger">
          {error}
        </p>
      )}
    </li>
  );
}
