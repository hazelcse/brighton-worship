import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { SessionLoader } from "@/components/session-loader";
import { after } from "next/server";
import { requireUser } from "@/lib/auth";
import { purgeExpiredUploads } from "@/lib/session-uploads";
import { formatDate } from "@/lib/roster";
import { buildsAnySession, loadBuildableSessions, loadNewlyPublished, loadPersonalSessions, loadServices, loadUpcomingPlans, loadWorshipLeaders } from "@/lib/sessions";
import { ServiceCard } from "@/components/sessions/service-card";
import { STICKY_DAY_PAGE } from "@/components/sessions/sticky-day";
import { MarkSessionsSeen } from "@/components/sessions/mark-sessions-seen";
import { AutoRefresh } from "@/components/auto-refresh";
import { GROUP_LABEL, type TeamGroup } from "@/lib/team-config";
import { NewSessionButton } from "@/components/sessions/new-session-button";
import { SessionCardMenu } from "@/components/sessions/session-card-menu";
import { StartSessionButton } from "@/components/sessions/start-session-button";

export const metadata: Metadata = { title: "Sessions · Brighton Worship" };

/** A small status pill in a card's top right corner: 14px tall. */
function Pill({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span className={`rounded-full px-1.5 text-[9px] leading-[14px] font-semibold normal-case tracking-normal ring-1 ${className}`}>
      {children}
    </span>
  );
}

/** Two arrows pointing opposite ways: switches between the viewer's sessions and everyone's. */
function SwitchIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M2.5 5h10M10 2.5 12.5 5 10 7.5" />
      <path d="M13.5 11h-10M6 8.5 3.5 11 6 13.5" />
    </svg>
  );
}

type View = { view?: string };

/** Phones: a card's top: the service name over its date, with any badges in the top right corner. */
function CardHead({ name, date, badges, menu = true }: { name: string; date?: string; badges?: ReactNode; menu?: boolean }) {
  return (
    <div className={`flex items-start justify-between gap-3 sm:hidden ${menu ? "pr-7" : ""}`}>
      <div className="min-w-0">
        <p className="font-semibold">{name}</p>
        {date && (
          <p className="text-xs font-medium uppercase tracking-wider text-muted">
            {formatDate(date, { weekday: "short", day: "numeric", month: "short" })}
          </p>
        )}
      </div>
      {badges && <div className="flex h-6 shrink-0 items-center gap-1.5">{badges}</div>}
    </div>
  );
}

/** "Ben", "Jessie & Louis", "Ben, Hubert & Michael". */
function joinNames(names: string[]): string {
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} & ${names.at(-1)}`;
}

/** The session's worship leaders: the card's last line on phones (pushed to its bottom), its first from 640px. */
function Leaders({ names, top = false }: { names: string[] | undefined; top?: boolean }) {
  return names?.length ? <p className={`text-xs text-muted ${top ? "max-sm:hidden" : "mt-auto sm:hidden"}`}>{joinNames(names)}</p> : null;
}

/**
 * From 640px: a strip of its own along the card's bottom, like a Google Docs card's: the service name
 * and badges over the date, with room at the right for the ⋮ (SessionCardMenu, over the card).
 */
function CardFoot({ name, date, badges, menu = true }: { name: string; date?: string; badges?: ReactNode; menu?: boolean }) {
  return (
    <div className={`-mx-4 -mb-4 mt-auto rounded-b-[11px] border-t border-border bg-background/60 py-3 pl-4 max-sm:hidden ${menu ? "pr-12" : "pr-4"}`}>
      {/* No date (a personal session): the name is level with the ⋮. */}
      <div className={`flex items-center gap-2 ${date ? "" : "min-h-9"}`}>
        <p className="min-w-0 truncate font-semibold" title={name}>
          {name}
        </p>
        {badges && <div className="flex shrink-0 items-center gap-1.5">{badges}</div>}
      </div>
      {date && (
        <p className="text-xs font-medium uppercase tracking-wider text-muted">
          {formatDate(date, { weekday: "short", day: "numeric", month: "short" })}
        </p>
      )}
    </div>
  );
}

/** A card's songs, numbered, with their keys. */
function SongLines({ songs }: { songs: { title: string; key: string | null }[] }) {
  return songs.length > 0 ? (
          <ol className="space-y-1 text-sm">
            {songs.map((s, i) => (
              <li key={i} className="flex items-baseline gap-2">
                <span className="w-4 shrink-0 text-right text-xs text-muted">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate">{s.title}</span>
                {s.key && <span className="shrink-0 rounded bg-background px-1.5 text-xs font-medium">{s.key}</span>}
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted">No songs yet.</p>
        );
}

/** How far ahead root's Services page looks. */
const SERVICE_DAYS = 28;

/**
 * Root's Services page (root is on no team, so it sees services, not one team's sessions): every
 * worship team's services on published rosters over the next four weeks, by date. Each is a session
 * (plan and band) and, for EM Sunday, EM PnP and YF Saturday, a media crew.
 */
async function RootServices({ userId, group }: { userId: string; group?: TeamGroup }) {
  // An observer sees only its group's services (e.g. Youth Worship's, with Youth Media's crews).
  const services = await loadServices(userId, SERVICE_DAYS, group);
  const byDate = new Map<string, typeof services>();
  for (const s of services) byDate.set(s.date, [...(byDate.get(s.date) ?? []), s]);
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-3xl font-semibold">Services</h1>
        <p className="text-sm text-muted">
          {group ? `${GROUP_LABEL[group]}` : "Every team's"} services in the next four weeks: the session, the band and, where it has one, the media crew.
        </p>
      </div>
      {byDate.size ? (
        [...byDate].map(([date, onDay]) => (
          <section key={date} aria-label={formatDate(date, { weekday: "long", day: "numeric", month: "long" })} className="space-y-3">
            <h2 className={`${STICKY_DAY_PAGE} text-sm font-medium text-muted`}>{formatDate(date, { weekday: "long", day: "numeric", month: "long" })}</h2>
            <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
              {onDay.map((s) => (
                // An observer's cards open the service page (its teams and the session), like a lead's.
                <ServiceCard key={s.session.rosterSessionId} service={s} detailBase={group ? "/sessions/services" : undefined} />
              ))}
            </div>
          </section>
        ))
      ) : (
        <p className="rounded-xl border border-dashed border-border bg-surface p-6 text-sm text-muted">
          No services on a published roster in the next four weeks.
        </p>
      )}
    </div>
  );
}

async function SessionsView({ searchParams }: { searchParams: Promise<View> }) {
  const [user, { view }] = await Promise.all([requireUser(), searchParams]);
  // Worship leaders' own songsheets go 30 days after their session (at most hourly, after the response).
  after(() => purgeExpiredUploads());
  if (user.isRoot) return <RootServices userId={user.id} />;
  if (user.observerGroup) return <RootServices userId={user.id} group={user.observerGroup} />;
  const team = user.team;
  if (!team) return <RootServices userId={user.id} />;
  const all = buildsAnySession(user);
  // The lead (and developers), and anyone with "See every published session plan" (sessions.view), can switch to every upcoming
  // published plan in the team.
  const seesAll = user.isLead || user.can("sessions.view");
  const everyone = seesAll && view === "all";
  const [plans, buildable, fresh, personal] = await Promise.all([
    loadUpcomingPlans(user.id, team.id, { all, everyone }),
    loadBuildableSessions(user.id, team.id, { all }),
    loadNewlyPublished(user.id, team.id),
    loadPersonalSessions(user.id),
  ]);
  const isNew = new Set(fresh.map((f) => f.planId));
  const isUpdated = new Set(fresh.filter((f) => f.updated).map((f) => f.planId));
  // Sessions the viewer leads (confirmed) whose plan hasn't been started show as blank drafts;
  // opening one creates its plan (default sections) and opens the session builder.
  const blank = buildable.sessions.filter((s) => s.stage === "not_started" && (all || s.involved));
  // Ones they lead but haven't confirmed: greyed-out drafts that open their requests on the roster.
  type Card =
    | { kind: "plan"; plan: (typeof plans)[number] }
    | { kind: "blank"; session: (typeof blank)[number] }
    | { kind: "unconfirmed"; session: (typeof buildable.unconfirmed)[number] };
  const at = (c: Card) => (c.kind === "plan" ? c.plan : c.session);
  const cards: Card[] = [
    ...plans.map((plan) => ({ kind: "plan" as const, plan })),
    ...blank.map((session) => ({ kind: "blank" as const, session })),
    ...buildable.unconfirmed.map((session) => ({ kind: "unconfirmed" as const, session })),
  ].sort((a, b) => at(a).date.localeCompare(at(b).date) || at(a).name.localeCompare(at(b).name));
  const leaders = await loadWorshipLeaders(cards.map((c) => (c.kind === "plan" ? c.plan.rosterSessionId : c.session.id)));
  const active = cards.filter((c) => c.kind !== "unconfirmed");
  const toConfirm = cards.filter((c) => c.kind === "unconfirmed");
  const renderCard = (c: Card) => {
    if (c.kind === "unconfirmed") {
      const s = c.session;
      return (
        <li key={`unconfirmed-${s.id}`} id={`session-${s.id}`} className={`scroll-mt-20 target:ring-2 target:ring-accent ${lift}`}>
          <Link
            href="/roster#requests"
            title="Confirm you're leading this on your requests to plan it"
            className={`flex h-full flex-col gap-3 rounded-xl border border-dashed border-muted/70 bg-background p-4 text-muted transition hover:border-muted`}
          >
            <CardHead name={s.name} date={s.date} menu={false} />
            <Leaders top names={leaders.get(s.id)} />
            <Leaders names={leaders.get(s.id)} />
            <CardFoot name={s.name} date={s.date} menu={false} />
          </Link>
        </li>
      );
    }
    if (c.kind === "blank") {
      const s = c.session;
      return (
        // The "not published yet" reminder links here (#session-<id>) for a plan not started yet.
        <li key={`blank-${s.id}`} id={`session-${s.id}`} className={`scroll-mt-20 target:ring-2 target:ring-accent ${lift}`}>
          <StartSessionButton
            rosterSessionId={s.id}
            wrapperClassName="h-full"
            className={`flex h-full w-full flex-col gap-3 rounded-xl border bg-surface p-4 text-left transition ${draftCls}`}
          >
            <CardHead name={s.name} date={s.date} badges={draftPill} />
            <Leaders top names={leaders.get(s.id)} />
            <p className="text-sm text-muted">No songs yet.</p>
            <Leaders names={leaders.get(s.id)} />
            <CardFoot name={s.name} date={s.date} badges={draftPill} />
          </StartSessionButton>
          <SessionCardMenu planId={null} name={s.name} />
        </li>
      );
    }
    const p = c.plan;
    const badges =
      p.draft || p.revised || isNew.has(p.id) ? (
        <>
          {p.revised && <Pill className="bg-emerald-50 text-emerald-800 ring-emerald-300">Published</Pill>}
          {(p.draft || p.revised) && <Pill className="bg-amber-50 text-amber-800 ring-amber-300">Draft</Pill>}
          {!p.draft && !p.revised && isNew.has(p.id) && (
            <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold normal-case tracking-normal text-accent-foreground">{isUpdated.has(p.id) ? "Updated" : "Just published"}</span>
          )}
        </>
      ) : undefined;
    return (
    <li key={p.id} className={lift}>
      <Link
        href={`/sessions/${p.id}`}
        className={`flex h-full flex-col gap-3 rounded-xl border bg-surface p-4 transition ${
          p.draft
            ? draftCls
            : `hover:border-accent/50 ${isNew.has(p.id) ? "border-accent/60" : "border-border"}`
        }`}
      >
        <CardHead name={p.name} date={p.date} badges={badges} />
        <Leaders top names={leaders.get(p.rosterSessionId)} />
        <SongLines songs={p.songs} />
        <Leaders names={leaders.get(p.rosterSessionId)} />
        <CardFoot name={p.name} date={p.date} badges={badges} />
      </Link>
      <SessionCardMenu planId={p.id} name={p.name} />
    </li>
    );
  };
  // Dark mode: a muted amber (owner's request), softer than amber-500 and its mirrored hover.
  const draftCls =
    "border-dashed border-amber-500 hover:border-amber-600 dark:border-[oklch(62%_0.08_70)] dark:hover:border-[oklch(70%_0.09_70)]";
  // The lift the app's other cards (Your Services, Songs, Team) get under the pointer.
  // On the list item, so the ⋮ lifts with its card; above its neighbours while its menu is open.
  // min-w-0: on phones the grid's one column would otherwise widen to a long song title instead of truncating it.
  const lift = "relative min-w-0 rounded-xl transition hover:-translate-y-0.5 hover:shadow-md has-[[aria-expanded=true]]:z-20 has-[[role=status]]:z-20";
  const draftPill = <Pill className="bg-amber-50 text-amber-800 ring-amber-300">Draft</Pill>;

  return (
    // Phones: room at the bottom for the round +.
    <div className="space-y-5 max-sm:pb-20">
      <MarkSessionsSeen />
      {/* Phones: the title is centred in a 56px row at the top, where the landing page has the team's name. */}
      <div className="relative max-sm:-mt-6 max-sm:h-14 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="font-display text-xl font-semibold sm:text-2xl max-sm:pointer-events-none max-sm:absolute max-sm:inset-x-0 max-sm:text-center">Sessions</h1>
          <NewSessionButton />
        </div>
        <div className="flex items-center gap-2">
          {seesAll && (
            <Link
              href={everyone ? "/sessions" : "/sessions?view=all"}
              aria-label={everyone ? "Show my sessions" : "Show all sessions"}
              title={everyone ? "Showing all sessions: switch to mine" : "Showing my sessions: switch to all"}
              className="group inline-flex h-10 items-center gap-1.5 rounded-lg px-1 text-sm font-medium"
            >
              {/* Both words show; the one in view is orange, the other muted. */}
              <span className={everyone ? "text-muted group-hover:text-foreground" : "text-accent"}>Me</span>
              <span className="inline-flex text-muted">
                <SwitchIcon />
              </span>
              <span className={everyone ? "text-accent" : "text-muted group-hover:text-foreground"}>Team</span>
            </Link>
          )}
        </div>
      </div>

      {cards.length === 0 && personal.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border bg-surface p-6 text-sm text-muted">
          No published sessions coming up yet.
        </p>
      ) : (
        <>
          {/* Drafts and published plans first; the ones still to confirm always start a row of their own below. */}
          {active.length > 0 && <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{active.map(renderCard)}</ul>}
          {personal.length > 0 && (
            <section aria-labelledby="personal" className={`space-y-3 ${active.length > 0 ? "pt-7" : ""}`}>
              <h2 id="personal" className="px-1 text-sm font-semibold uppercase tracking-wider text-muted">
                Personal
              </h2>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {personal.map((p) => (
                  <li key={p.id} className={lift}>
                    <Link href={`/sessions/${p.id}`} className="flex h-full flex-col gap-3 rounded-xl border border-border bg-surface p-4 transition hover:border-accent/50">
                      <CardHead name={p.name} />
                      {p.sharedBy && <p className="text-xs text-muted">Shared by {p.sharedBy}</p>}
                      <SongLines songs={p.songs} />
                      <CardFoot name={p.name} />
                    </Link>
                    <SessionCardMenu planId={p.id} name={p.name} personal={p.sharedBy ? "shared" : "mine"} />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {/* pt-7 on top of the page's 20px gap: a 48px break before them. */}
          {toConfirm.length > 0 && (
            <section aria-labelledby="to-confirm" className={`space-y-3 ${active.length + personal.length > 0 ? "pt-7" : ""}`}>
              <h2 id="to-confirm" className="px-1 text-sm font-semibold uppercase tracking-wider text-muted">
                To confirm
              </h2>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{toConfirm.map(renderCard)}</ul>
            </section>
          )}
        </>
      )}

    </div>
  );
}

export default function SessionsPage({ searchParams }: { searchParams: Promise<View> }) {
  return (
    <>
      <AutoRefresh />
      <Suspense fallback={<SessionLoader label="Loading sessions" className="py-24" />}>
        <SessionsView searchParams={searchParams} />
      </Suspense>
    </>
  );
}
