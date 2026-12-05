import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CalendarLoader } from "@/components/calendar-loader";
import { requireUser } from "@/lib/auth";
import { formatRange, nextQuarter, quarterOf, todayYmd } from "@/lib/roster";
import { publishedRosterFor } from "@/lib/roster-data";
import { loadRequestsBoard } from "@/lib/serving";
import { loadMyServices } from "@/lib/sessions";
import { RequestsBoard } from "@/components/roster/requests-board";
import { MyServices } from "@/components/roster/my-services";
import { AutoRefresh } from "@/components/auto-refresh";
import { NewMenu } from "@/components/roster/new-menu";
import { RequestsButton } from "@/components/roster/requests-button";
import { QuarterSwitchButton } from "@/components/roster/quarter-switch-button";
import { BroadcastActionables } from "@/components/broadcasts";
import { loadBroadcastActionables } from "@/lib/broadcasts";
import { loadTeams } from "@/lib/teams";
import type { TeamGroup } from "@/lib/team-config";

/**
 * Root's Schedule: root is on no team, so instead of one team's roster page it gets a button per
 * team for that team's roster this quarter (an observer gets the same, for its group's teams). Each switches root to the team first (root works in one
 * team at a time), then opens the roster; a team with nothing published just says so.
 */
async function RootRosters({ group }: { group?: TeamGroup }) {
  const today = todayYmd();
  // An observer: only its group's teams (e.g. Youth Worship and Youth Media).
  const teams = (await loadTeams()).filter((t) => !group || t.group === group);
  const rosters = await Promise.all(teams.map((t) => publishedRosterFor(today, t.id)));
  const open = (slug: string, next: string) => `/teams/${slug}/open?next=${encodeURIComponent(next)}`;
  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h1 className="font-display text-4xl font-semibold">Rosters</h1>
        <p className="text-sm text-muted">{quarterOf(today).label}: each team&apos;s current roster.</p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {teams.map((t, i) => {
          const r = rosters[i];
          return (
            <li key={t.id}>
              {/* Plain links (not prefetched): following one switches team. */}
              {r ? (
                <a
                  href={open(t.slug, "/roster/current")}
                  className="group flex h-full items-center justify-between gap-3 rounded-xl bg-ink px-4 py-3 text-ink-foreground transition hover:bg-ink/90"
                >
                  <span>
                    <span className="block text-xs uppercase tracking-wider text-ink-foreground/60">{t.name}</span>
                    <span className="font-medium">{formatRange(r.starts_on, r.ends_on)}</span>
                  </span>
                  <span aria-hidden className="transition group-hover:translate-x-0.5">→</span>
                </a>
              ) : (
                // Nothing to open: the same dashed card, but not a link.
                <div className="flex h-full items-center justify-between gap-3 rounded-xl border border-dashed border-border px-4 py-3">
                  <span>
                    <span className="block text-xs uppercase tracking-wider text-muted">{t.name}</span>
                    <span className="text-sm text-muted">No roster published this quarter</span>
                  </span>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export const metadata: Metadata = { title: "Roster · Brighton Worship" };

/** Requests / Actionables, from 640px. On phones it is its own page (/roster/requests), opened by RequestsButton. */
function Panel({ title, id, children }: { title: string; id?: string; children: React.ReactNode }) {
  return (
    // At least 288px: when Your Services' cards are tall (Youth Worship's pre-service and ministry
    // time), the page grows past the window and scrolls rather than squashing this box.
    <section id={id} aria-label={title} className="hidden min-h-72 flex-[1_1_0px] scroll-mt-4 flex-col overflow-hidden rounded-xl border border-border bg-surface sm:flex">
      <div className="border-b border-border px-4 py-3">
        <h2 className="text-lg font-semibold">{title}</h2>
      </div>
      {children}
    </section>
  );
}

async function RosterView() {
  const user = await requireUser("team");
  if (!user.can("roster.view")) {
    return (
      <p className="rounded-xl border border-border bg-surface p-6 text-sm text-muted">
        You don&apos;t have access to the roster yet. Ask a worship team admin.
      </p>
    );
  }
  if (user.isRoot) return <RootRosters />;
  if (user.observerGroup) return <RootRosters group={user.observerGroup} />;
  const team = user.team;
  if (!team) return <RootRosters />;
  const today = todayYmd();
  const q = quarterOf(today);
  const next = nextQuarter(q);
  // Next quarter's roster shows up here as soon as it's published, for everyone who can see rosters.
  const [roster, upcoming] = await Promise.all([publishedRosterFor(today, team.id), publishedRosterFor(next.start, team.id)]);
  const canEdit = user.can("roster.edit");
  const [services, board, broadcasts] = await Promise.all([
    loadMyServices(user.id, team.id),
    loadRequestsBoard(user.id),
    user.isLead ? loadBroadcastActionables(team.id) : Promise.resolve([]),
  ]);

  return (
    <div className="flex min-h-[calc(100dvh-8.5rem-var(--bottom-nav))] flex-col gap-4">
      {/* Phones: this top (the roster buttons, + and the "Your Services" heading) stays frozen at the top
          of the screen while the services scroll under it. */}
      <div className="flex flex-col gap-3 max-sm:sticky max-sm:top-0 max-sm:z-20 max-sm:-mx-4 max-sm:-mt-6 max-sm:bg-surface max-sm:px-4 max-sm:pb-1 max-sm:pt-6">
      {/* Every screen: roster button(s) at the left, + at the right on the same line. */}
      <div className="flex items-center justify-between gap-3">
        {/* With both rosters out, one button on every screen; hold it to flip to next quarter. */}
        {roster && upcoming && (
          <QuarterSwitchButton
            className="min-w-0 sm:max-w-xl"
            current={{ href: "/roster/current", heading: "This quarter's roster", range: formatRange(roster.starts_on, roster.ends_on) }}
            next={{ href: "/roster/current?quarter=next", heading: "Next quarter's roster", range: formatRange(upcoming.starts_on, upcoming.ends_on) }}
          />
        )}
        <div
          className={`min-w-0 flex-1 flex-col gap-2 sm:flex-row ${
            roster && upcoming ? "hidden" : "flex"
          } ${upcoming ? "sm:max-w-3xl" : "sm:max-w-xl"}`}
        >
          {roster ? (
            <Link
              href="/roster/current"
              className="group flex flex-none sm:flex-1 items-center justify-between gap-3 rounded-xl bg-ink px-4 h-10 sm:h-auto sm:py-3 text-ink-foreground transition hover:bg-ink/90 sm:max-w-xl"
            >
              {/* Phones: just the heading, one line, so it's the + button's 40px height. */}
              <span className="min-w-0">
                <span className="block truncate text-xs uppercase tracking-wider text-ink-foreground/60">This quarter&apos;s roster</span>
                <span className="hidden font-medium sm:inline">{formatRange(roster.starts_on, roster.ends_on)}</span>
              </span>
              <span aria-hidden className="transition group-hover:translate-x-0.5">→</span>
            </Link>
          ) : (
            <div className="flex flex-none flex-col justify-center rounded-xl border border-dashed border-border px-4 h-10 sm:block sm:h-auto sm:flex-1 sm:py-3 sm:max-w-xl">
              <span className="block truncate text-xs uppercase tracking-wider text-muted">This quarter&apos;s roster</span>
              <span className="hidden font-medium sm:inline">{formatRange(q.start, q.end)}</span>
            </div>
          )}
          {upcoming && (
            <Link
              href="/roster/current?quarter=next"
              className="group flex items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 h-10 sm:h-auto sm:py-3 transition hover:border-accent/50 sm:w-56 sm:flex-none"
            >
              <span className="min-w-0">
                <span className="block truncate text-xs uppercase tracking-wider text-muted">
                  <span className="sm:hidden">Next quarter&apos;s roster</span>
                  <span className="hidden sm:inline">Next quarter</span>
                </span>
                <span className="hidden font-medium sm:inline">{quarterOf(upcoming.starts_on).label}</span>
              </span>
              <span aria-hidden className="transition group-hover:translate-x-0.5">→</span>
            </Link>
          )}
        </div>
        {/* Editors: a calendar button (new roster and more). Everyone: the + (new absence, swap or takeover). */}
        <div className="flex flex-none gap-2">
          {canEdit && <NewMenu isLead={user.isLead} teamConfig={team.config} />}
          <NewMenu isLead={false} forMember services={services.map((s) => ({ rosterSessionId: s.rosterSessionId, date: s.date, name: s.name }))} />
        </div>
      </div>

        <h2 className="text-lg font-semibold sm:hidden">Your Services</h2>
      </div>

      {/* Roster updates are in the nav's inbox. */}
      <MyServices services={services} />
      <RequestsButton
        title={user.isLead ? "Actionables" : "Requests"}
        // Waiting on them: a request to confirm, someone asking them to cover, a band leader /
        // talkback handover offered to them, or a session they're away for that needs sorting.
        needsYou={board.pending.length + board.incoming.length + board.handoversIn.length + board.awayUncovered.length + board.offersIn.length > 0}
      />
      <Panel title={user.isLead ? "Actionables" : "Requests"} id="requests">
        <RequestsBoard board={board} before={broadcasts.length > 0 && <BroadcastActionables items={broadcasts} />} />
      </Panel>
    </div>
  );
}

export default function RosterPage() {
  return (
    <>
      <AutoRefresh />
      <Suspense fallback={<CalendarLoader label="Loading the roster" className="py-24" />}>
        <RosterView />
      </Suspense>
    </>
  );
}
