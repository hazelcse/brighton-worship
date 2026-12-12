"use client";

import { PopulateDialog } from "@/components/populate-dialog";
import { ResetAppDataDialog } from "@/components/reset-app-data";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { signOut } from "@/app/actions/auth";
import { TeamSwitcher } from "@/components/team-switcher";
import { ViewAsMenu, type ViewTeam } from "@/components/view-as";
import { Inbox } from "@/components/inbox";
import type { UpdateItem } from "@/lib/serving";
import type { TeamGroup, TeamKind } from "@/lib/team-config";
import { bottomNavPages, navItemsFor, navPages, type NavItem, type NavMedia } from "@/lib/nav";
import { BottomNav, MobileTopBar } from "@/components/bottom-nav";
import { PlusIcon } from "@/components/nav-icons";
import dynamic from "next/dynamic";

/** The phone top bar's + menu, loaded on the landing page only (it brings the roster's forms with it). */
const NewMenu = dynamic(() => import("@/components/roster/new-menu").then((m) => m.NewMenu), {
  loading: () => (
    <span className="-ml-2 flex h-10 w-10 items-center justify-center">
      <PlusIcon />
    </span>
  ),
});

type NavUser = {
  name: string;
  email: string;
  isLead: boolean;
  /** The app-wide root account. */
  isRoot?: boolean;
  /** A read-only observer of one group's teams (e.g. Youth): root's view, limited to that group. */
  isObserver?: boolean;
  /** An observer that sees absences; one that doesn't (e.g. Main's) gets "Calendar" for Absences. */
  observerSeesAbsences?: boolean;
  /** Root and developers: the Manage teams page (create teams, set their maximum permissions). */
  canManageTeams?: boolean;
  /** The name at the left of the bar: "Brighton Worship", "Brighton Media", or root's "Brighton Serving". */
  brand?: string;
  /** Youth teams: a small orange "YF" superscript after the name. */
  brandTag?: string;
  /** The teams this person is on (e.g. Main Worship, Youth Media), shown in the profile menu; with more than one, a dropdown switches between them. */
  memberOf?: { slug: string; name: string; kind: string }[];
  /** The team they're signed into now. */
  currentTeam?: string;
  /**
   * Root or an observer working in one team they opened (e.g. "Youth Media"); undefined on
   * Brighton Serving. The brand then leads back to Brighton Serving.
   */
  openTeam?: string;
  isDeveloper?: boolean;
  viewAs?: string | null;
  viewAsKey?: string | null;
  /** Developers' "View as": everyone on every team, once per team they're on. */
  people?: { id: string; name: string; team: string; teamName: string }[];
  /** Developers: every team, for View as's Team dropdown. */
  viewTeams?: ViewTeam[];
  /** Developers: each group's real observer settings (where an observer view starts). */
  realObserverPerms?: Record<TeamGroup, { managesPermissions: boolean; seesAbsences: boolean }>;
  /** A developer viewing as an observer: what the observer may do in this view. */
  observerPerms?: { managesPermissions: boolean; seesAbsences: boolean };
  /** The team the developer is working in: its group and kind are View as's current choices. */
  viewTeam?: { slug: string; group: TeamGroup; kind: TeamKind };
  profileId?: string | null;
  /** Counts shown next to top-level links, e.g. new song library updates on Songs. */
  badges?: Record<string, number>;
  /**
   * Someone signed into a media team: the bar's name leads to their home (/media), and the bar holds
   * Schedule and Team only when their team uses those pages (Main Media), otherwise nothing.
   */
  media?: NavMedia;
  /** The pages they chose for the phone's bottom bar (Settings); null: the defaults. */
  bottomNav?: string[] | null;
  /** Roster updates for the inbox; undefined: no inbox (they can't see the roster). */
  inbox?: UpdateItem[];
};

/** Profile menu icons (16px, grey, like the text beside them). */
function GearIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0 text-muted">
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function LogOutIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0 text-muted">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="m16 17 5-5-5-5" />
      <path d="M21 12H9" />
    </svg>
  );
}

/** Youth teams' mark after the bar's name: a small orange superscript (same font as the name). */
export function BrandTag({ tag }: { tag: string }) {
  return <sup className="ml-0.5 text-[0.55em] tracking-normal text-orange-400">{tag}</sup>;
}

/** A small count next to a nav link (nothing when 0). */
function Badge({ n }: { n?: number }) {
  if (!n) return null;
  return (
    <span className="ml-1.5 rounded-full bg-accent px-1.5 text-[10px] font-semibold leading-4 text-white" aria-label={`${n} new`}>
      {n > 99 ? "99+" : n}
    </span>
  );
}

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** A dropdown is current when it or one of its links (e.g. Projection under Services) is. */
function itemActive(pathname: string, item: NavItem) {
  return isActive(pathname, item.href) || Boolean(item.children?.some((c) => isActive(pathname, c.href)));
}

/** A dropdown's count: its own plus its other links' (e.g. Projection's under Services). */
function itemBadge(badges: Record<string, number> | undefined, item: NavItem): number | undefined {
  const hrefs = new Set([item.href, ...(item.children ?? []).map((c) => c.href)]);
  const n = [...hrefs].reduce((sum, h) => sum + (badges?.[h] ?? 0), 0);
  return n || undefined;
}

/** The child link matching the page: the most specific href wins (Schedule over Roster). */
function activeChild(pathname: string, item: NavItem): string | undefined {
  return item.children
    ?.filter((c) => isActive(pathname, c.href))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

function ChevronIcon({ className = "" }: { className?: string }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

/** The developer tools in the Develop menu. */
function DevelopItems({ onPopulate, onReset }: { onPopulate: () => void; onReset: () => void }) {
  return (
    <>
      <button type="button" role="menuitem" onClick={onReset} className="block w-full px-4 py-2.5 text-left text-sm text-danger hover:bg-background">
        Reset app data
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={onPopulate}
        className="block w-full border-t border-border px-4 py-2.5 text-left text-sm hover:bg-background"
      >
        Populate…
      </button>
    </>
  );
}

/** Shown while the signed-in user is loading. */
export function AppNavSkeleton() {
  return (
    <>
      <header className="sticky top-0 z-30 hidden bg-ink text-ink-foreground md:block dark:bg-[#110f0d]">
        <div className="flex h-14 items-center px-4 sm:px-6">
          <span className="-ml-3 px-3 py-2 text-sm font-medium">Brighton Worship</span>
          <span className="ml-auto h-9 w-9 rounded-full bg-white/10" />
        </div>
      </header>
      {/* Phones: the bottom bar's outline. */}
      <div className="fixed inset-x-0 bottom-0 z-30 h-[var(--bottom-nav)] bg-ink md:hidden" />
    </>
  );
}

/** Fired by a page once the viewer has seen what a nav badge counts (detail: the badge's href). */
export const BADGE_SEEN_EVENT = "nav-badge-seen";

export function AppNav({ user: given }: { user: NavUser }) {
  const pathname = usePathname();
  // Badges a page has since marked as seen (the layout keeps its old counts until a reload).
  const [seen, setSeen] = useState<string[]>([]);
  useEffect(() => {
    const onSeen = (e: Event) => setSeen((s) => [...s, String((e as CustomEvent).detail)]);
    window.addEventListener(BADGE_SEEN_EVENT, onSeen);
    return () => window.removeEventListener(BADGE_SEEN_EVENT, onSeen);
  }, []);
  const user = { ...given, badges: Object.fromEntries(Object.entries(given.badges ?? {}).filter(([href]) => !seen.includes(href))) };
  const navItems = navItemsFor(user.isLead, Boolean(user.isRoot), Boolean(user.isObserver), Boolean(user.observerSeesAbsences), user.media);
  const home = user.openTeam ? "/serving" : (user.media?.home ?? "/home");
  const pages = navPages(navItems, home);
  const brand = user.brand ?? "Brighton Worship";
  const [menuOpen, setMenuOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [devOpen, setDevOpen] = useState(false);
  const [populateOpen, setPopulateOpen] = useState(false);
  const devRef = useRef<HTMLLIElement>(null);
  // Touch screens (tablets) have no hover: tapping a dropdown's name (e.g. Schedule) opens its
  // dropdown instead of following the link. This is the href of the open one.
  const [tapOpen, setTapOpen] = useState<string | null>(null);
  const [lastPath, setLastPath] = useState(pathname);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close menus after navigating.
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setMenuOpen(false);
    setDevOpen(false);
    setTapOpen(null);
  }

  // After a dropdown's link opens its page, let go of its focus so the dropdown closes (focus-within).
  useEffect(() => {
    const el = document.activeElement as HTMLElement | null;
    if (el?.closest?.("[data-nav-dropdown]")) el.blur();
  }, [pathname]);

  // Escape closes everything; clicking outside closes the account menu.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        setDevOpen(false);
        setTapOpen(null);
      }
    };
    const onPointer = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
      if (devRef.current && !devRef.current.contains(e.target as Node)) setDevOpen(false);
      if (!(e.target as Element).closest?.("[data-nav-dropdown]")) {
        setTapOpen(null);
        // The tapped name keeps focus, which would hold its dropdown open (focus-within).
        if ((document.activeElement as Element | null)?.closest?.("[data-nav-dropdown]")) (document.activeElement as HTMLElement).blur();
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, []);


  const initials = user.name
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]!.toUpperCase())
    .join("");

  // The account menu: the profile button's dropdown from 768px, the profile sheet on phones.
  const accountMenu = (
    <>
      <div className="border-b border-border px-4 py-3">
        <p className="truncate text-sm font-medium">{user.name}</p>
        <p className="truncate text-xs text-muted">
          {user.email || "developer"}
          {user.email && (user.isDeveloper ? " · developer" : user.isRoot ? " · root" : user.isObserver ? " · observer" : user.isLead && " · lead")}
        </p>
        {user.memberOf?.length === 1 && <p className="mt-1 text-xs text-muted">{user.memberOf[0].name}</p>}
        {user.openTeam && !user.isObserver && (
          <p className="mt-1 text-xs text-muted">
            In {user.openTeam} ·{" "}
            <a href="/serving" className="font-medium text-accent hover:underline">
              Back to Brighton Serving
            </a>
          </p>
        )}
        {user.memberOf && user.memberOf.length > 1 && (
          <TeamSwitcher teams={user.memberOf} current={user.currentTeam ?? user.memberOf[0].slug} className="mt-2" />
        )}
      </div>
      {user.isDeveloper && user.viewTeam && user.realObserverPerms && user.viewTeams && (
        <ViewAsMenu viewAs={user.viewAsKey ?? null} people={user.people ?? []} team={user.viewTeam} teams={user.viewTeams} observerPerms={user.observerPerms} realObserverPerms={user.realObserverPerms} onPicked={() => setMenuOpen(false)} />
      )}
      {/* Phones (the profile sheet): the links a little closer together, with more room above and below
          the group, between the lines (2 Dec 2026). */}
      <div className="max-md:py-1.5">
        {user.profileId && (
          <Link href={`/team/${user.profileId}`} className="block px-4 py-1.5 max-md:py-[5px] text-sm hover:bg-background">
            My profile
          </Link>
        )}
        {/* Settings: the phone's bottom bar, and (on a worship and a media team) which one opens at login. */}
        <Link href="/settings" onClick={() => setMenuOpen(false)} className="flex items-center gap-2.5 px-4 py-1.5 max-md:py-[5px] text-sm hover:bg-background">
          <GearIcon />
          Settings
        </Link>
        {user.canManageTeams && (
          <Link href="/teams" className="block px-4 py-1.5 max-md:py-[5px] text-sm hover:bg-background">
            Manage teams
          </Link>
        )}
        <form action={signOut}>
          <button type="submit" className="flex w-full items-center gap-2.5 px-4 py-1.5 max-md:py-[5px] text-left text-sm hover:bg-background">
            <LogOutIcon />
            Log out
          </button>
        </form>
      </div>
    </>
  );

  return (
    <>
      {/* From 768px; phones get MobileTopBar and BottomNav (below) instead. */}
      <header className="sticky top-0 z-30 hidden bg-ink text-ink-foreground md:block dark:bg-[#110f0d]">
        {/* The whole window wide: brand on the left, the pages centred, inbox and profile on the right. */}
        <nav className="grid h-14 grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 sm:px-6" aria-label="Main">
          <div className="flex min-w-0 items-center gap-2 justify-self-start">
          {/* A plain link while in a team root or an observer opened: it leaves the team for Brighton Serving. */}
          {/* Styled like the page links beside it, but medium weight and full white. */}
          <Link
            href={home}
            prefetch={!user.openTeam}
            className="whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium text-ink-foreground transition hover:bg-white/10 -ml-3"
          >
            {brand}
            {user.brandTag && <BrandTag tag={user.brandTag} />}
          </Link>
          </div>

          <ul className="hidden items-center gap-1 md:flex">
            {navItems.map((item) =>
              item.children ? (
                // Opens on hover or keyboard focus; the pt-2 bridge keeps it open while moving down.
                <li key={item.href} data-nav-dropdown className="group relative">
                  <Link
                    href={item.href}
                    aria-haspopup="true"
                    aria-expanded={tapOpen === item.href ? true : undefined}
                    onClick={(e) => {
                      // Touch screens: a tap opens (or closes) the dropdown rather than opening the page.
                      if (!window.matchMedia("(hover: none)").matches) return;
                      e.preventDefault();
                      if (tapOpen === item.href) {
                        setTapOpen(null);
                        e.currentTarget.blur();
                      } else setTapOpen(item.href);
                    }}
                    aria-current={itemActive(pathname, item) ? "page" : undefined}
                    className="flex items-center gap-1 rounded-md px-3 py-2 text-sm text-ink-foreground/70 transition group-hover:bg-white/10 group-hover:text-ink-foreground aria-[current=page]:bg-white/10 aria-[current=page]:text-ink-foreground"
                  >
                    {item.label}
                    <Badge n={itemBadge(user.badges, item)} />
                    <ChevronIcon className={`opacity-60 transition group-hover:rotate-180 ${tapOpen === item.href ? "rotate-180" : ""}`} />
                  </Link>
                  <div
                    className={`absolute left-0 top-full z-40 pt-2 transition ${
                      tapOpen === item.href
                        ? "visible opacity-100"
                        : "invisible opacity-0 group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100"
                    }`}
                  >
                    <ul className="w-44 overflow-hidden rounded-xl border border-border bg-surface py-1 text-foreground shadow-lg">
                      {item.children.map((c) => (
                        <li key={c.href}>
                          <Link
                            href={c.href}
                            aria-current={activeChild(pathname, item) === c.href ? "page" : undefined}
                            className="block px-4 py-2.5 text-sm hover:bg-background aria-[current=page]:font-medium aria-[current=page]:text-accent"
                          >
                            {c.label}
                            <Badge n={user.badges?.[c.href]} />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                </li>
              ) : (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={isActive(pathname, item.href) ? "page" : undefined}
                    className="rounded-md px-3 py-2 text-sm text-ink-foreground/70 transition hover:bg-white/10 hover:text-ink-foreground aria-[current=page]:bg-white/10 aria-[current=page]:text-ink-foreground"
                  >
                    {item.label}
                    <Badge n={user.badges?.[item.href]} />
                  </Link>
                </li>
              ),
            )}
            {user.isDeveloper && (
              <li ref={devRef} className="relative">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={devOpen}
                  onClick={() => setDevOpen((o) => !o)}
                  className="flex items-center gap-1 rounded-md px-3 py-2 text-sm text-ink-foreground/70 transition hover:bg-white/10 hover:text-ink-foreground aria-expanded:bg-white/10 aria-expanded:text-ink-foreground"
                >
                  Develop
                  <ChevronIcon className={`opacity-60 transition ${devOpen ? "rotate-180" : ""}`} />
                </button>
                {devOpen && (
                  <div role="menu" className="absolute left-0 top-full z-40 mt-2 w-56 overflow-hidden rounded-xl border border-border bg-surface py-1 text-foreground shadow-lg">
                    <DevelopItems
                      onPopulate={() => {
                        setDevOpen(false);
                        setPopulateOpen(true);
                      }}
                      onReset={() => {
                        setDevOpen(false);
                        setResetOpen(true);
                      }}
                    />
                  </div>
                )}
              </li>
            )}
          </ul>

          <div className="col-start-3 flex items-center gap-2 justify-self-end">
            {user.inbox && <Inbox updates={user.inbox} />}
            <div ref={menuRef} className="relative flex items-center gap-2">
              <button
                type="button"
                aria-label="Account menu"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((o) => !o)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-accent text-sm font-semibold text-accent-foreground"
              >
                {initials || "?"}
              </button>
              {user.isDeveloper && (
                <span
                  title={
                    user.viewAs
                      ? `${user.viewAsKey?.startsWith("person:") ? "Acting as" : "Viewing as"} ${user.viewAs}`
                      : "Developer: full access"
                  }
                  className={`max-w-40 truncate rounded-full border px-2 py-0.5 text-xs font-semibold capitalize ${user.viewAs ? "border-violet-400 bg-violet-500/15 text-violet-200" : "border-accent/70 bg-accent/10 text-orange-200"}`}
                >
                  {user.viewAs ?? "Dev"}
                </span>
              )}
              {/* Root and the observer: a pill next to the profile button, like a developer's "Dev". */}
              {!user.isDeveloper && (user.isRoot || user.isObserver) && (
                <span
                  title={user.isRoot ? "Root: every team" : "Observer: read-only"}
                  className="rounded-full border border-accent/70 bg-accent/10 px-2 py-0.5 text-xs font-semibold text-orange-200"
                >
                  {user.isRoot ? "Root" : "Observer"}
                  {/* An observer sees all its group's teams, so it isn't shown as being in one. */}
                  {user.isRoot && user.openTeam && ` · ${user.openTeam}`}
                </span>
              )}
              {menuOpen && (
                <div className="absolute right-0 top-full z-40 mt-2 w-60 overflow-hidden rounded-xl border border-border bg-surface text-foreground shadow-lg">
                  {accountMenu}
                </div>
              )}
            </div>
          </div>
        </nav>
      </header>

      {user.isDeveloper && <ResetAppDataDialog open={resetOpen} onClose={() => setResetOpen(false)} />}
      {user.isDeveloper && <PopulateDialog open={populateOpen} onClose={() => setPopulateOpen(false)} />}

      {/* Phones: a light top bar on the landing page only, and the black bottom bar. */}
      {pathname === home && (
        <MobileTopBar
          // Root and observers are on no roster: nothing to add. Without the roster, just absences.
          menu={!user.isRoot && !user.isObserver && <NewMenu isLead={false} forMember bar canSwap={Boolean(user.inbox)} />}
          brand={
            <Link href={home} prefetch={!user.openTeam}>
              {brand}
              {user.brandTag && <BrandTag tag={user.brandTag} />}
            </Link>
          }
          inbox={user.inbox && <Inbox updates={user.inbox} tone="light" />}
        />
      )}
      <BottomNav
        pages={bottomNavPages(pages, user.bottomNav, user.isLead)}
        allPages={pages}
        badges={user.badges}
        pathname={pathname}
        profile={
          <>
            {/* Developers, root and observers: the pill that sits by the profile button from 768px. */}
            {(user.isDeveloper || user.isRoot || user.isObserver) && (
              <div className="px-4 pt-3">
                <span className="rounded-full border border-accent/70 bg-accent/10 px-2 py-0.5 text-xs font-semibold text-accent">
                  {user.isDeveloper
                    ? (user.viewAs ? `${user.viewAsKey?.startsWith("person:") ? "Acting as" : "Viewing as"} ${user.viewAs}` : "Dev")
                    : user.isRoot
                      ? `Root${user.openTeam ? ` · ${user.openTeam}` : ""}`
                      : "Observer"}
                </span>
              </div>
            )}
            {accountMenu}
            {user.isDeveloper && (
              <div className="border-t border-border">
                <p className="px-4 pb-1 pt-2 text-xs uppercase tracking-wider text-muted">Develop</p>
                <DevelopItems onPopulate={() => setPopulateOpen(true)} onReset={() => setResetOpen(true)} />
              </div>
            )}
          </>
        }
      />
    </>
  );
}
