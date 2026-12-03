"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { NavIcon } from "@/components/nav-icons";
import type { NavLink } from "@/lib/nav";

/**
 * Phones (below 768px) get these instead of the dark nav bar: a light top bar (+ on the left, the
 * team's name in the middle, the inbox on the right), on the landing page only, and a black bottom
 * bar: up to three pages the person chose in Settings, a Pages button in the middle (the rest of
 * their pages) and their profile at the end, each icon with its name beneath.
 * See PAGE-LAYOUTS.md ("Phones: top and bottom bars").
 */

export function ProfileIcon({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <path d="M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0" />
      <path d="M12 10m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0" />
      <path d="M6.168 18.849a4 4 0 0 1 3.832 -2.849h4a4 4 0 0 1 3.834 2.855" />
    </svg>
  );
}

/** Only on the landing page (the home page). */
export function MobileTopBar({ menu, brand, inbox }: { /** The + at the left. */ menu?: React.ReactNode; brand?: React.ReactNode; inbox?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-30 bg-surface text-foreground md:hidden">
      <div className="grid h-14 grid-cols-[1fr_auto_1fr] items-center gap-2 px-4">
        <div className="justify-self-start">{menu}</div>
        <div className="min-w-0 truncate text-sm font-medium">{brand}</div>
        <div className="justify-self-end">{inbox}</div>
      </div>
    </header>
  );
}

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** The link matching the page: the most specific one wins (Absences over Roster on /roster/absences). */
function activeHref(pathname: string, hrefs: string[]): string | undefined {
  return hrefs.filter((h) => isActive(pathname, h)).sort((a, b) => b.length - a.length)[0];
}

/** The bar's middle button: always there, it opens the list of the pages not in the bar. */
export function PagesIcon({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <path d="M4 4m0 1a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z" />
      <path d="M14 4m0 1a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z" />
      <path d="M4 14m0 1a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z" />
      <path d="M14 14m0 1a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z" />
    </svg>
  );
}

function CountBadge({ n }: { n?: number }) {
  if (!n) return null;
  return (
    <span className="absolute -right-2 -top-1 min-w-4 rounded-full bg-accent px-1 text-center text-[10px] font-semibold leading-4 text-white">
      {n > 99 ? "99+" : n}
    </span>
  );
}

/** One slot in the bar: the icon with its name beneath. */
const SLOT =
  "flex h-full w-full flex-col items-center justify-center gap-0.5 text-[11px] leading-none text-ink-foreground/55 transition hover:text-ink-foreground aria-[current=page]:text-ink-foreground aria-expanded:text-ink-foreground";

type Sheet = "pages" | "profile" | null;

export function BottomNav({
  pages,
  allPages,
  badges,
  pathname,
  profile,
}: {
  /** The pages in the bar (up to three, chosen in Settings). */
  pages: NavLink[];
  /** All their pages (which one is current; the rest go in the Pages sheet). */
  allPages: NavLink[];
  badges?: Record<string, number>;
  pathname: string;
  /** The profile sheet's contents (the account menu). */
  profile: React.ReactNode;
}) {
  const [sheet, setSheet] = useState<Sheet>(null);
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setSheet(null);
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSheet(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const current = activeHref(pathname, allPages.map((p) => p.href));
  const inBar = new Set(pages.map((p) => p.href));
  const others = allPages.filter((p) => !inBar.has(p.href));
  const othersBadge = others.reduce((n, p) => n + (badges?.[p.href] ?? 0), 0);
  // The Pages button sits in the middle: half the chosen pages (rounded up) to its left.
  const left = pages.slice(0, Math.ceil(pages.length / 2));
  const right = pages.slice(left.length);
  const toggle = (s: Exclude<Sheet, null>) => setSheet((o) => (o === s ? null : s));

  const pageSlot = (p: NavLink) => (
    <li key={p.href} className="h-full flex-1">
      <Link href={p.href} aria-current={current === p.href && !sheet ? "page" : undefined} className={SLOT}>
        <span className="relative">
          <NavIcon label={p.label} size={22} />
          <CountBadge n={badges?.[p.href]} />
        </span>
        {p.label}
      </Link>
    </li>
  );

  const sheetClass = (open: boolean) =>
    `fixed inset-x-0 bottom-[var(--bottom-nav)] z-[45] max-h-[calc(100dvh-var(--bottom-nav)-4rem)] overflow-y-auto rounded-t-2xl border border-b-0 border-border bg-surface text-foreground shadow-[0_-8px_24px_rgba(0,0,0,0.12)] transition-transform duration-200 md:hidden ${
      open ? "translate-y-0" : "pointer-events-none translate-y-[calc(100%+var(--bottom-nav))]"
    }`;

  return (
    <>
      <div
        aria-hidden
        onClick={() => setSheet(null)}
        className={`fixed inset-0 z-[45] bg-black/40 transition-opacity md:hidden ${sheet ? "opacity-100" : "pointer-events-none opacity-0"}`}
      />
      {/* z-45: over the session song bank sheet (z-40); the bar is z-46 so the sheets slide up from behind it. */}
      {/* The Pages sheet: every page that isn't in the bar. */}
      <nav id="pages-sheet" aria-label="Other pages" inert={sheet !== "pages"} className={sheetClass(sheet === "pages")}>
        <p className="px-4 pb-1 pt-3 text-xs uppercase tracking-wider text-muted">Pages</p>
        <ul className="pb-1">
          {others.map((p) => (
            <li key={p.href}>
              <Link
                href={p.href}
                aria-current={current === p.href ? "page" : undefined}
                className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-background aria-[current=page]:font-medium aria-[current=page]:text-accent"
              >
                <NavIcon label={p.label} size={20} />
                {p.label}
                {!!badges?.[p.href] && <span className="ml-auto rounded-full bg-accent px-1.5 text-[10px] font-semibold leading-4 text-white">{badges[p.href]}</span>}
              </Link>
            </li>
          ))}
          {!others.length && <li className="px-4 py-2.5 text-sm text-muted">All your pages are in the bar.</li>}
        </ul>
      </nav>
      {/* The profile sheet: the account menu. */}
      <div id="profile-sheet" role="dialog" aria-label="Profile" inert={sheet !== "profile"} className={sheetClass(sheet === "profile")}>
        {profile}
      </div>

      <nav aria-label="Quick links" className="fixed inset-x-0 bottom-0 z-[46] bg-ink pb-[env(safe-area-inset-bottom)] text-ink-foreground md:hidden">
        <ul className="flex h-14 items-stretch px-1">
          {left.map(pageSlot)}
          <li className="h-full flex-1">
            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={sheet === "pages"}
              aria-controls="pages-sheet"
              onClick={() => toggle("pages")}
              // Lit up when the page you're on is one of these.
              aria-current={current && !inBar.has(current) && !sheet ? "page" : undefined}
              className={SLOT}
            >
              <span className="relative">
                <PagesIcon size={22} />
                <CountBadge n={othersBadge} />
              </span>
              Pages
            </button>
          </li>
          {right.map(pageSlot)}
          <li className="h-full flex-1">
            <button type="button" aria-haspopup="dialog" aria-expanded={sheet === "profile"} aria-controls="profile-sheet" onClick={() => toggle("profile")} className={SLOT}>
              <ProfileIcon size={22} />
              Profile
            </button>
          </li>
        </ul>
      </nav>
    </>
  );
}
