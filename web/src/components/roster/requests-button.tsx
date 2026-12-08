import Link from "next/link";

/** An open envelope with a sheet standing out of it, a question mark on the sheet. */
export function RequestsIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {/* The sheet */}
      <path d="M6 12V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v8" />
      <path d="M10.6 6.6a1.5 1.5 0 1 1 2.1 1.4c-.5.25-.7.6-.7 1.1" />
      <path d="M12 11h.01" />
      {/* The open envelope */}
      <path d="M6 7.5 3 10v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-9l-3-2.5" />
      <path d="m3 10 9 6 9-6" />
    </svg>
  );
}

/**
 * Phones only (below 640px): the Roster page's Requests / Actionables box is a page of its own, opened
 * by this round black button at the bottom right (above the bottom bar), like the absences page's +.
 * count: how many things there wait on them (requests to confirm or answer). While there are any, the
 * envelope shakes left, right, left every two seconds (2 Dec 2026, at the owner's request), and a
 * small orange dot at its top right shows the number (8 Dec 2026, at the owner's request).
 */
export function RequestsButton({ title, count = 0 }: { title: string; count?: number }) {
  return (
    <Link
      href="/roster/requests"
      aria-label={count ? `${title}, ${count} waiting on you` : title}
      title={title}
      className="fixed bottom-[calc(1.25rem+var(--bottom-nav))] right-5 z-20 flex size-14 items-center justify-center rounded-full bg-ink text-ink-foreground shadow-lg hover:bg-ink/90 sm:hidden"
    >
      <span className={count ? "envelope-shake" : undefined}>
        <RequestsIcon />
      </span>
      {count > 0 && (
        <span aria-hidden className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-orange-500 px-1 text-center text-[11px] font-semibold leading-5 text-white">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}
