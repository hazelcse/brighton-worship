import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CalendarLoader } from "@/components/calendar-loader";
import { requireTeamUser } from "@/lib/auth";
import { formatRange, nextQuarter, quarterOf, todayYmd } from "@/lib/roster";
import { loadAssignments, loadRoster, publishedRosterFor } from "@/lib/roster-data";
import { loadServeStatuses } from "@/lib/serving";
import { revisionOf } from "@/lib/roster-revision";
import { EditPublishedButton } from "@/components/roster/revision-controls";
import { FilteredRosterTable } from "@/components/roster/roster-filter";
import { AutoRefresh } from "@/components/auto-refresh";
import { WidePage } from "@/components/wide-page";
import { splitsMinistry } from "@/lib/team-config";

export const metadata: Metadata = { title: "This quarter's roster · Brighton Worship" };

type Search = Promise<{ quarter?: string }>;

/**
 * The published roster for today's quarter, with who has and hasn't confirmed.
 * `?quarter=next` shows next quarter's instead, once it's been published.
 */
async function CurrentRoster({ searchParams }: { searchParams: Search }) {
  const user = await requireTeamUser("/roster/current", "team");
  if (!user.can("roster.view")) notFound();
  const { quarter } = await searchParams;
  const today = todayYmd();
  const published = await publishedRosterFor(quarter === "next" ? nextQuarter(quarterOf(today)).start : today, user.team.id);
  if (!published) notFound();
  const data = await loadRoster(published.id, user.team.id);
  if (!data) notFound();
  const { roster, sessions } = data;
  const [assignments, statuses, revisionId] = await Promise.all([
    loadAssignments(sessions.map((s) => s.id)),
    loadServeStatuses(roster.id),
    user.isLead ? revisionOf(roster.id) : Promise.resolve(null),
  ]);

  return (
    <div className="space-y-6">
      {/* The whole window wide (still with the page's side padding), at the owner's request. */}
      <WidePage full />
      <Link href="/roster" className="text-sm text-muted hover:text-foreground">
        ← Sessions
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {/* Root and observers aren't on the team: say whose roster this is. */}
          <p className="text-sm text-muted">
            {(user.isRoot || user.isObserver) && <span className="sm:hidden">{user.team.name}</span>}
            <span className="hidden sm:inline">
              {(user.isRoot || user.isObserver) && `${user.team.name} · `}
              {quarterOf(roster.starts_on).label}
            </span>
          </p>
          {/* Phones: the quarter (Q4 2026) is the title, the dates small beneath it. From 640px the
              dates are the title, the quarter small above. */}
          {/* Phones: a small pencil beside the quarter instead of the Edit / Continue editing button. */}
          <div className="flex items-center gap-2">
            <h1 className="font-display text-4xl font-semibold">
              <span className="sm:hidden">{quarterOf(roster.starts_on).label}</span>
              <span className="hidden sm:inline">{formatRange(roster.starts_on, roster.ends_on)}</span>
            </h1>
            {user.isLead && (
              <span className="sm:hidden">
                <EditPublishedButton rosterId={roster.id} revisionId={revisionId} compact />
              </span>
            )}
          </div>
          <p className="text-sm text-muted sm:hidden">{formatRange(roster.starts_on, roster.ends_on)}</p>
        </div>
        {user.isLead && (
          <div className="hidden sm:block">
            <EditPublishedButton rosterId={roster.id} revisionId={revisionId} />
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="inline-block size-3 rounded bg-[var(--hl-pending)] ring-1 ring-[var(--hl-pending-ring)]" /> Not confirmed yet
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="inline-block size-3 rounded bg-[var(--hl-declined)] ring-1 ring-[var(--hl-declined-ring)]" /> Can&apos;t serve, looking for cover
        </span>
      </div>
      <FilteredRosterTable splitsMinistry={splitsMinistry(user.team.config)} sessions={sessions} assignments={assignments} serveStatus={statuses} thisWeekOf={todayYmd()} peopleFilter={user.isLead || user.isObserver} meId={user.id} />
    </div>
  );
}

export default function CurrentRosterPage({ searchParams }: { searchParams: Search }) {
  return (
    <>
      <AutoRefresh />
      <Suspense fallback={<CalendarLoader label="Loading the roster" className="py-24" />}>
        <CurrentRoster searchParams={searchParams} />
      </Suspense>
    </>
  );
}
