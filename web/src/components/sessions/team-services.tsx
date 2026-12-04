import { ServiceCard } from "@/components/sessions/service-card";
import { STICKY_DAY_PAGE } from "@/components/sessions/sticky-day";
import { formatDate } from "@/lib/roster";
import { loadTeamServices } from "@/lib/sessions";
import type { Team } from "@/lib/teams";

/** How far ahead a team's Services page looks (as root's). */
const SERVICE_DAYS = 28;

/**
 * A team's Services page (worship leads under Sessions; everyone on a media team): the services it
 * serves at in the next four weeks, by date, each as root sees it (coloured header, session, band,
 * media crew). Its standard services with whoever else serves at them, and its own ad hoc services
 * (linked or not); other teams' ad hoc services only once they're linked to one of its own.
 */
export async function TeamServices({
  userId,
  team,
  opensPlans,
  detailBase,
}: {
  userId: string;
  team: Team;
  opensPlans: boolean;
  /** The lead's: cards open the service (its teams, the session and linking) under this path. */
  detailBase?: string;
}) {
  const services = await loadTeamServices(userId, team, SERVICE_DAYS);
  // One section per date, media and worship alike (media's "Week 3 of November" sections went,
  // owner's request, 4 Dec 2026).
  const groups = new Map<string, typeof services>();
  for (const s of services) groups.set(s.date, [...(groups.get(s.date) ?? []), s]);
  const heading = (d: string) => formatDate(d, { weekday: "long", day: "numeric", month: "long" });
  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl font-semibold">Services</h1>
      {groups.size ? (
        [...groups].map(([date, onDay]) => (
          <section key={date} aria-label={heading(date)} className="space-y-3">
            <h2 className={`${STICKY_DAY_PAGE} text-sm font-medium text-muted`}>{heading(date)}</h2>
            <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
              {onDay.map((s) => (
                <ServiceCard key={s.session.rosterSessionId} service={s} showDate={false} ownTeam={{ id: team.id, slug: team.slug, opensPlans, detailBase }} />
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
