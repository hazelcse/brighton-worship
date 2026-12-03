import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CalendarLoader } from "@/components/calendar-loader";
import { requireUser } from "@/lib/auth";
import { loadRequestsBoard } from "@/lib/serving";
import { RequestsBoard } from "@/components/roster/requests-board";
import { BroadcastActionables } from "@/components/broadcasts";
import { loadBroadcastActionables } from "@/lib/broadcasts";
import { AutoRefresh } from "@/components/auto-refresh";

export const metadata: Metadata = { title: "Requests · Brighton Worship" };

/**
 * The Roster page's Requests (a lead's Actionables) on a page of its own, for phones: the Roster
 * page's round envelope button opens it. Same board as the Roster page's box; a back arrow returns to
 * the Roster page.
 */
async function RequestsView() {
  const user = await requireUser("team");
  if (!user.can("roster.view") || !user.team || user.isRoot || user.isObserver) notFound();
  const [board, broadcasts] = await Promise.all([
    loadRequestsBoard(user.id),
    user.isLead ? loadBroadcastActionables(user.team.id) : Promise.resolve([]),
  ]);
  const title = user.isLead ? "Actionables" : "Requests";
  return (
    // A short top bar: pulled up into the page's top padding, 32px tall.
    <div className="-mt-3 flex flex-col gap-2">
      <div className="flex h-8 items-center gap-1.5">
        <Link href="/roster" aria-label="Back to the roster" className="-ml-1.5 flex size-8 items-center justify-center rounded-full hover:bg-foreground/5">
          {/* A ← arrow (Tabler's arrow-left). */}
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M5 12l14 0" />
            <path d="M5 12l6 6" />
            <path d="M5 12l6 -6" />
          </svg>
        </Link>
        <h1 className="text-lg font-semibold">{title}</h1>
      </div>
      {/* No card: edge to edge (cancels the page's 16px side padding); rows keep 16px inside. */}
      <section aria-label={title} className="-mx-4 border-y border-border sm:-mx-6">
        <RequestsBoard board={board} before={broadcasts.length > 0 && <BroadcastActionables items={broadcasts} />} />
      </section>
    </div>
  );
}

export default function RequestsPage() {
  return (
    <>
      <AutoRefresh />
      <Suspense fallback={<CalendarLoader label="Loading requests" className="py-24" />}>
        <RequestsView />
      </Suspense>
    </>
  );
}
