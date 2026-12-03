"use client";

import { useState } from "react";
import { ActionForm } from "@/components/action-form";
import { NavIcon } from "@/components/nav-icons";
import { PagesIcon, ProfileIcon } from "@/components/bottom-nav";
import { BOTTOM_NAV_MAX, type NavLink } from "@/lib/nav";
import type { ActionResult } from "@/app/(app)/team/permissions/actions";

/**
 * Settings › Bottom bar: tick up to three pages; they sit in the bar in the order they were ticked,
 * either side of the Pages button, with the profile button always last. A preview of the bar sits above the list.
 */
export function BottomNavPicker({
  pages,
  initial,
  action,
}: {
  pages: NavLink[];
  initial: string[];
  action: (prev: ActionResult, formData: FormData) => Promise<ActionResult>;
}) {
  const [chosen, setChosen] = useState<string[]>(initial);
  const full = chosen.length >= BOTTOM_NAV_MAX;
  const label = (href: string) => pages.find((p) => p.href === href)?.label ?? "";

  const toggle = (href: string) =>
    setChosen((c) => (c.includes(href) ? c.filter((h) => h !== href) : c.length < BOTTOM_NAV_MAX ? [...c, href] : c));

  return (
    <ActionForm action={action} submitLabel="Save" className="space-y-3">
      {chosen.map((h) => (
        <input key={h} type="hidden" name="page" value={h} />
      ))}
      {/* Like the bar: the chosen pages either side of Pages (half, rounded up, on its left), then Profile. */}
      <div aria-label="Preview" className="flex h-14 items-stretch rounded-lg bg-ink px-1 text-ink-foreground/70">
        {[
          ...chosen.slice(0, Math.ceil(chosen.length / 2)).map((h) => ({ key: h, icon: <NavIcon label={label(h)} size={22} />, name: label(h) })),
          { key: "pages", icon: <PagesIcon size={22} />, name: "Pages" },
          ...chosen.slice(Math.ceil(chosen.length / 2)).map((h) => ({ key: h, icon: <NavIcon label={label(h)} size={22} />, name: label(h) })),
          { key: "profile", icon: <ProfileIcon size={22} />, name: "Profile" },
        ].map((s) => (
          <span key={s.key} className="flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] leading-none">
            {s.icon}
            {s.name}
          </span>
        ))}
      </div>
      <p className="text-xs text-muted">
        {chosen.length} of {BOTTOM_NAV_MAX} chosen. They appear in the order you tick them.
      </p>
      <ul className="space-y-2">
        {pages.map((p) => {
          const on = chosen.includes(p.href);
          return (
            <li key={p.href}>
              {/* A toggle button, not a checkbox: the form resets its checkboxes after saving. */}
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                aria-disabled={!on && full}
                onClick={() => toggle(p.href)}
                className={`flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left text-sm ${
                  on ? "border-accent bg-accent/5" : "border-border"
                } ${!on && full ? "cursor-default opacity-50" : ""}`}
              >
                <span
                  aria-hidden
                  className={`flex size-4 items-center justify-center rounded border text-[10px] leading-none text-white ${on ? "border-accent bg-accent" : "border-muted/60"}`}
                >
                  {on && "✓"}
                </span>
                <NavIcon label={p.label} size={20} className="text-foreground/70" />
                <span className="flex-1">{p.label}</span>
                {on && <span className="text-xs text-muted">{chosen.indexOf(p.href) + 1}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </ActionForm>
  );
}
