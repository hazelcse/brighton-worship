import { SessionCard } from "@/components/sessions/session-card";
import { ROLE_LABEL } from "@/lib/team-config";
import type { CrewMember, Service } from "@/lib/sessions";

const heading = "mb-1.5 text-xs font-medium uppercase tracking-wider text-muted";

/** A media crew: one line per role (lined up with the band), under "team · session" when there's more than one. */
export function Crew({ crew }: { crew: CrewMember[] }) {
  const groups = new Map<string, CrewMember[]>();
  for (const c of crew) {
    const key = `${c.team} · ${c.session}`;
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  return (
    <section aria-label="Media crew">
      <p className={heading}>Media crew</p>
      {groups.size ? (
        <div className="space-y-3">
          {[...groups].map(([key, members]) => {
            const roles = new Map<string, string[]>();
            for (const c of members) roles.set(c.role, [...(roles.get(c.role) ?? []), c.name]);
            return (
              <div key={key}>
                {groups.size > 1 && <p className="mb-1 text-xs text-muted">{key}</p>}
                {/* Two columns (filled top to bottom) once the card is wide enough, like the band. */}
                <dl className="gap-x-6 text-sm @md:columns-2">
                  {[...roles].map(([role, people]) => (
                    <div key={role} className="flex break-inside-avoid gap-3 py-0.5">
                      <dt className="w-24 shrink-0 text-xs leading-5 text-muted">{ROLE_LABEL[role] ?? role}</dt>
                      <dd className="min-w-0 flex-1">{people.join(", ")}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-sm text-muted">No media crew on a published roster yet.</p>
      )}
    </section>
  );
}

/**
 * Each service's header tint: soft, low-saturation colours that sit with the warm off-white
 * background. EM is warm (sage, clay), CM cool (slate blue, lavender), ad hoc a dusty rose,
 * YF Saturday a soft straw yellow. Dark mode: the same hues, deep, so the light text reads.
 */
export const SERVICE_TINT: Record<string, string> = {
  em_sunday: "bg-[#e9ede3] dark:bg-[#2d3327]",
  cm_sunday: "bg-[#e4e9ef] dark:bg-[#272e37]",
  em_pnp: "bg-[#f1e7dc] dark:bg-[#382d22]",
  cm_pnp: "bg-[#ebe6ef] dark:bg-[#312b38]",
  custom: "bg-[#f0e3e3] dark:bg-[#3a2a2a]",
  saturday: "bg-[#f2ecd6] dark:bg-[#36301c]",
};

/**
 * The same colours, deeper, for a thin marker (e.g. the bar on the observer's Upcoming services
 * list), where the soft tints would barely show. Keep each in step with its SERVICE_TINT.
 */
export const SERVICE_BAR: Record<string, string> = {
  em_sunday: "bg-[#9cae86]",
  cm_sunday: "bg-[#8aa0b8]",
  em_pnp: "bg-[#c9a27e]",
  cm_pnp: "bg-[#a796b8]",
  custom: "bg-[#c99a9a]",
  saturday: "bg-[#cdb66a]",
};

/**
 * A service as root sees it: its session (plan and band) and, for services that have one (EM Sunday,
 * EM PnP, YF Saturday), its media crew at the bottom. Opening it opens the plan straight away: root
 * sees every team's plans without going into a team.
 */
export function ServiceCard({
  service,
  ownTeam,
  detailBase,
  showDate = false,
}: {
  service: Service;
  /** The date in the card's header: only where the heading above isn't the date (a media team's weeks). */
  showDate?: boolean;
  /** A team's own Services page; `detailBase` (its lead's): each card opens the service at `${detailBase}/<its session>`. */
  ownTeam?: { id: string; slug: string; opensPlans: boolean; detailBase?: string };
  /**
   * An observer's cards: each opens the service page (every team's card and the session, as a lead
   * sees it) at `${detailBase}/<the service's own session>`, without opening a team.
   */
  detailBase?: string;
}) {
  const plan = service.session.plan;
  if (detailBase) {
    const sessionId = service.sessionIdByTeam[service.teamIds[0]!];
    return (
      <SessionCard
        s={{ ...service.session, plan: plan && { ...plan, canOpen: false } }}
        headerTint={SERVICE_TINT[service.session.kind]}
        showDate={showDate}
        href={sessionId ? `${detailBase}/${sessionId}` : undefined}
        extra={service.crew ? <Crew crew={service.crew} /> : undefined}
      />
    );
  }
  // A team's own Services page: only its own plans open (straight, no team switch); another team's
  // session shows its songs and people without a link.
  if (ownTeam) {
    const opens = Boolean(plan) && ownTeam.opensPlans && service.teamSlug === ownTeam.slug;
    const own = service.sessionIdByTeam[ownTeam.id];
    return (
      <SessionCard
        // The lead's cards: no "You: (role)" line.
        s={{ ...service.session, role: ownTeam.detailBase ? null : service.session.role, plan: plan && { ...plan, canOpen: opens } }}
        href={ownTeam.detailBase && own ? `${ownTeam.detailBase}/${own}` : undefined}
        headerTint={SERVICE_TINT[service.session.kind]}
        showDate={showDate}
        extra={service.crew ? <Crew crew={service.crew} /> : undefined}
      />
    );
  }
  return (
    <SessionCard
      s={service.session}
      headerTint={SERVICE_TINT[service.session.kind]}
      showDate={showDate}
      href={plan ? `/sessions/${plan.id}` : undefined}
      extra={service.crew ? <Crew crew={service.crew} /> : undefined}
    />
  );
}
