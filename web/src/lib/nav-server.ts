import { TEAM_HOME, usesTeamPages, type CurrentUser } from "@/lib/auth";
import { navItemsFor, navPages, type NavMedia } from "@/lib/nav";

/** A media team member (not root or an observer): their home, and whether their team uses Schedule and Team. */
export function navMediaFor(user: CurrentUser): NavMedia | undefined {
  return user.team?.kind === "media" && !user.isRoot && !user.isObserver
    ? { home: TEAM_HOME.media, teamPages: usesTeamPages(user.team) }
    : undefined;
}

/** Their landing page (what the bar's name leads to): Brighton Serving for an observer in a team it opened, a media team's /media, otherwise /home. */
export function navHomeFor(user: CurrentUser): string {
  if (user.team && !user.isRoot && user.observerGroup && !user.isDeveloper) return "/serving";
  return navMediaFor(user)?.home ?? "/home";
}

/** Every page for the phone's bottom bar: Home, then the nav's pages. */
export function navPagesForUser(user: CurrentUser) {
  return navPages(navItemsForUser(user), navHomeFor(user));
}

/** The nav's pages for this person, as the nav bar shows them. */
export function navItemsForUser(user: CurrentUser) {
  return navItemsFor(user.isLead, user.isRoot, user.isObserver, user.observerSeesAbsences, navMediaFor(user));
}
