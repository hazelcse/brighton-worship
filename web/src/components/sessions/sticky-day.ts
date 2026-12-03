/**
 * A day's heading over its service cards: it stays at the top of the screen while its cards scroll
 * under it (below the desktop nav bar), until the next day's pushes it off. Runs out through the page's
 * side padding so cards don't show beside it. Breathing room inside it, none added around it.
 */
const STICKY_DAY = "sticky z-20 -mx-4 -mt-2 !mb-1 bg-surface px-4 py-2 sm:-mx-6 sm:px-6";
/** Services pages: phones have no top bar. */
export const STICKY_DAY_PAGE = `${STICKY_DAY} top-0 md:top-14`;
/** Home: phones have the 56px top bar too. */
export const STICKY_DAY_HOME = `${STICKY_DAY} top-14`;
