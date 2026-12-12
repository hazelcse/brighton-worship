/** The app's pages for the nav bar (desktop) and the bottom bar (phones). Shared by the server and the client. */

export type NavLink = { href: string; label: string };
export type NavItem = NavLink & { children?: readonly NavLink[] };

/** Someone on a media team: their home, and whether their team uses the Schedule and Team pages. */
export type NavMedia = { home: string; teamPages: boolean };

const NAV_ITEMS: readonly NavItem[] = [
  {
    href: "/roster",
    label: "Schedule",
    children: [
      { href: "/roster", label: "Sessions" },
      { href: "/roster/absences", label: "Absences" },
    ],
  },
  { href: "/team", label: "Team" },
  { href: "/sessions", label: "Setlists" },
  { href: "/songs", label: "Songs" },
];

/**
 * The lead also gets Services (the team's services) and Tracking (past sessions) under Setlists. Root (on no team) gets no Songs, and
 * Team lists every team instead of one team's members.
 */
export function navItemsFor(isLead: boolean, isRoot: boolean, isObserver = false, seesAbsences = false, media?: NavMedia): readonly NavItem[] {
  // A media team: Schedule (Sessions, Absences) and Team, if their team uses them, Services (the
  // services they serve at, with the band and session) and Projection (the worship team's published
  // plans); no Setlists or Songs. The lead's Services is a dropdown holding Projection.
  if (media) {
    const teamPages = media.teamPages ? NAV_ITEMS.filter((item) => item.href === "/roster" || item.href === "/team") : [];
    if (!isLead) return [...teamPages, { href: "/services", label: "Services" }, { href: "/projection", label: "Projection" }];
    return [
      ...teamPages,
      {
        href: "/services",
        label: "Services",
        children: [
          { href: "/services", label: "Services" },
          { href: "/projection", label: "Projection" },
          { href: "/services/tracking", label: "Tracking" },
        ],
      },
    ];
  }
  // An observer: no Songs, and Services (its group's sessions, bands and media crews) for Setlists.
  // One that can't see absences gets "Calendar" for Absences (its page shows only the services).
  if (isObserver)
    return NAV_ITEMS.filter((item) => item.href !== "/songs").map((item) =>
      item.href === "/sessions"
        ? { ...item, label: "Services" }
        : item.children && !seesAbsences
          ? { ...item, children: item.children.map((c) => (c.href === "/roster/absences" ? { ...c, label: "Calendar" } : c)) }
          : item,
    );
  if (!isLead) return NAV_ITEMS;
  // Root: no Songs, and Team is one link to the Teams overview (each team's page opens its members).
  const items = isRoot
    ? NAV_ITEMS.filter((item) => item.href !== "/songs").map((item) => (item.href === "/team" ? { href: "/teams", label: "Team" } : item))
    : NAV_ITEMS;
  // Root sees services (every team's: session, band, media crew), not one team's sessions.
  const sessionsLabel = isRoot ? "Services" : "Setlists";
  return items.map((item) =>
    item.href === "/sessions"
      ? {
          ...item,
          label: sessionsLabel,
          // A team's lead also gets Services: the team's services with the other teams serving at them.
          children: [
            { href: "/sessions", label: sessionsLabel },
            ...(isRoot ? [] : [{ href: "/sessions/services", label: "Services" }]),
            { href: "/sessions/tracking", label: "Tracking" },
          ],
        }
      : item,
  );
}

/** The landing pages: someone's Home is one of these, depending on the team they're in. */
const HOMES = ["/home", "/media", "/serving"];

/**
 * Every page as one list (a dropdown's links instead of the dropdown), for the bottom bar: Home (their
 * landing page, `home`) first, then the nav's pages.
 */
export function navPages(items: readonly NavItem[], home: string): NavLink[] {
  return [{ href: home, label: "Home" }, ...items.flatMap((item) => item.children ?? [item])];
}

/** How many pages someone can put in the phone's bottom bar (the Pages and profile buttons are always there too). */
export const BOTTOM_NAV_MAX = 3;

/** The bottom bar before someone picks their own: these pages first, in this order, as far as they have them. */
const DEFAULT_ORDER = ["/roster", "/sessions", "/services", "/songs", "/roster/absences", "/projection", "/team", "/teams"];
const LEAD_DEFAULT_ORDER = ["/roster", "/sessions", "/services", "/songs", "/team", "/teams", "/projection", "/roster/absences"];

/** The pages in someone's bottom bar: the ones they chose (that they still have), or the defaults. */
export function bottomNavPages(pages: readonly NavLink[], chosen: readonly string[] | null | undefined, isLead: boolean): NavLink[] {
  const byHref = new Map(pages.map((p) => [p.href, p]));
  // Home was saved as whichever landing page they had then; it means their Home now.
  const home = pages.find((p) => p.label === "Home");
  const picked = (chosen ?? []).map((h) => (HOMES.includes(h) ? home : byHref.get(h))).filter((p): p is NavLink => Boolean(p));
  if (picked.length) return picked.slice(0, BOTTOM_NAV_MAX);
  const order = isLead ? LEAD_DEFAULT_ORDER : DEFAULT_ORDER;
  const first = order.map((h) => byHref.get(h)).filter((p): p is NavLink => Boolean(p));
  const rest = pages.filter((p) => !first.includes(p));
  return [...first, ...rest].slice(0, BOTTOM_NAV_MAX);
}
