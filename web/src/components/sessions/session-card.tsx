import { StartSessionButton } from "@/components/sessions/start-session-button";
import Link from "next/link";
import { ROLE_LABEL, ROLE_SHORT, formatDate } from "@/lib/roster";
import type { SessionDetail } from "@/lib/sessions";
import { PartCues } from "@/components/sessions/part-cues";
import { BandName } from "@/components/sessions/band-name";
import { ROLE_LABEL as CATALOGUE_LABEL } from "@/lib/team-config";
import { EXTRA_SEAT_LABEL, EXTRA_SEAT_SHORT } from "@/lib/session-extras";

/** A part's name: the band's from the roster, media roles (e.g. Wide Angle Cam) from the team catalogue. */
const role = (r: string) => ROLE_LABEL[r] ?? CATALOGUE_LABEL[r] ?? r;
const heading = "mb-1.5 text-xs font-medium uppercase tracking-wider text-muted";

/** A part, with band leader / talkback as +BL / +TB like on the roster. */
function Part({ main, also }: { main: string; also: string[] }) {
  return (
    <>
      {role(main)}
      {also.map((r) => (
        <span key={r} className="ml-1 font-semibold text-accent" title={ROLE_LABEL[r]}>
          +{ROLE_SHORT[r] ?? r}
        </span>
      ))}
    </>
  );
}

/** One colour per song lead, in the order they first lead a song, so each person's songs match. */
const LEAD_COLOURS = [
  "bg-sky-100 text-sky-800",
  "bg-violet-100 text-violet-800",
  "bg-rose-100 text-rose-800",
  "bg-teal-100 text-teal-800",
  "bg-lime-100 text-lime-800",
  "bg-fuchsia-100 text-fuchsia-800",
];

/** Song leads' badge colours and the names to show: first names, unless two leads share one. */
function leadBadges(plan: NonNullable<SessionDetail["plan"]>) {
  const leads = new Map<string, string>();
  for (const sec of plan.sections) for (const song of sec.songs) if (song.lead) leads.set(song.lead.id, song.lead.name);
  const first = (name: string) => name.split(" ")[0] || name;
  const firstCount = new Map<string, number>();
  for (const name of leads.values()) firstCount.set(first(name), (firstCount.get(first(name)) ?? 0) + 1);
  return new Map(
    [...leads].map(([id, name], i) => [
      id,
      { label: firstCount.get(first(name))! > 1 ? name : first(name), colour: LEAD_COLOURS[i % LEAD_COLOURS.length]! },
    ]),
  );
}

/** The band by part, in roster order: "Vocalist — Name1, Name2", with +BL / +TB on whoever does them. */
function bandByPart(band: SessionDetail["band"]) {
  const parts = new Map<string, SessionDetail["band"]>();
  for (const m of band) parts.set(m.role, [...(parts.get(m.role) ?? []), m]);
  return [...parts];
}

/** The band's parts in short (the home page's card): the roster's short forms, but "Vox" for vocalists. */
const bandShort = (r: string) => (r === "vocalist" ? "Vox" : (ROLE_SHORT[r] ?? role(r)));

/**
 * The band's parts, one line each (two columns, filled top to bottom, once the card is wide enough).
 * `short`: parts as WL, Vox, EG, AG… in a narrower column (a media crew keeps its full role names).
 */
function BandList({ band, short = false }: { band: SessionDetail["band"]; short?: boolean }) {
  return (
    <dl className="gap-x-6 text-sm @md:columns-2">
      {bandByPart(band).map(([part, members]) => (
        <div key={part} className="flex break-inside-avoid gap-3 py-0.5">
          {short ? (
            <dt className="w-12 shrink-0 text-xs leading-5 text-muted" title={role(part)}>
              {bandShort(part)}
            </dt>
          ) : (
            <dt className="w-24 shrink-0 text-xs leading-5 text-muted">{role(part)}</dt>
          )}
          <dd className="min-w-0 flex-1">
            {members.map((m, i) => (
              <span key={m.id}>
                {i > 0 && ", "}
                <BandName name={m.name} role={m.role} you={m.you} />
                {m.also.map((r) => (
                  <span key={r} className="ml-1 text-xs font-semibold text-accent" title={ROLE_LABEL[r]}>
                    +{ROLE_SHORT[r] ?? r}
                  </span>
                ))}
              </span>
            ))}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Pre-service or ministry time: who's on each place (from the band), "Nobody" where nobody could be. Parts always in short (Vox, AG, Keys); `short` only narrows their column to match the band's. */
function ExtraBlock({ x, short = false }: { x: SessionDetail["extras"][number]; short?: boolean }) {
  return (
    <div>
      <p className={heading}>{x.label}</p>
      <dl className="gap-x-6 text-sm @md:columns-2">
        {x.seats.map((seat, i) => (
          <div key={i} className="flex break-inside-avoid gap-3 py-0.5">
            <dt className={`${short ? "w-12" : "w-24"} shrink-0 text-xs leading-5 text-muted`} title={EXTRA_SEAT_LABEL[seat.part]}>
              {EXTRA_SEAT_SHORT[seat.part]}
            </dt>
            <dd className="min-w-0 flex-1">
              {seat.member ? <BandName name={seat.member.name} role={seat.member.role} you={seat.member.you} /> : <span className="text-muted">Nobody</span>}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function PlanSongs({ plan }: { plan: NonNullable<SessionDetail["plan"]> }) {
  if (!plan.sections.length) return <p className="text-sm text-muted">No songs yet.</p>;
  const badges = leadBadges(plan);
  return (
    <div className="space-y-3">
      {plan.sections.map((sec, si) => (
        <div key={si}>
          <p className={heading}>{sec.name}</p>
          <ol className="space-y-1 text-sm">
            {sec.songs.map((song, i) => {
              const badge = song.lead ? badges.get(song.lead.id) : null;
              return (
                <li key={i} className="flex items-baseline gap-2">
                  <span className="w-4 shrink-0 text-right text-xs text-muted">{i + 1}.</span>
                  <span className="min-w-0 flex-1 truncate">
                    {song.title}
                    {song.key && <span className="text-muted"> — {song.key}</span>}
                  </span>
                  {badge && (
                    <span className={`max-w-[40%] shrink-0 truncate rounded-full px-2 py-0.5 text-xs font-medium ${badge.colour}`} title={`Led by ${song.lead!.name}`}>
                      {badge.label}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      ))}
    </div>
  );
}

/**
 * A session's card: date, name, your part, the songs once the plan's published (or a note that it
 * isn't yet), and the band (a media team's session: its crew). Links to the plan when you can open it.
 * Used on the home page and in the calendar.
 */
export function SessionCard({
  s,
  href,
  extra,
  headerTint,
  songs = true,
  kicker,
  dated = true,
  showDate = true,
  start = false,
  shortParts = false,
}: {
  s: SessionDetail;
  /** Where the card links instead of the plan itself (e.g. via a team switch, or a lead's service page). */
  href?: string;
  /** false: no songs block (e.g. a team's card on a service page, beside the session itself). */
  songs?: boolean;
  /** A line above the date, e.g. the team's name. */
  kicker?: string;
  /** false: no date or session name in the header (a team's card under a service's own heading). */
  dated?: boolean;
  /** false: the session name without its date (the date is the heading over the card). */
  showDate?: boolean;
  /** Its worship leader's, with no plan yet: opening it starts the plan (as on the Sessions page). */
  start?: boolean;
  /** One more block at the bottom of the card, e.g. root's media crew for the service. */
  extra?: React.ReactNode;
  /** The header's background class instead of the default, e.g. root's per-service tint. */
  headerTint?: string;
  /** The band's parts in short (WL, Vox, EG, AG…), as on the home page. */
  shortParts?: boolean;
}) {
  // A media team's session: its crew (headed "Crew") where the band would be.
  const people = s.crew ? "crew" : "band";
  const pre = s.extras.find((x) => x.kind === "pre_service");
  const ministry = s.extras.find((x) => x.kind === "ministry_time");
  const body = (
    <>
      {/* Plain headers a shade darker than the old bg-background/60 (owner's request, 4 Dec 2026). */}
      <header className={`${headerTint ?? "bg-border/60"} px-4 py-3`}>
        {kicker && <p className="text-sm font-semibold">{kicker}</p>}
        {dated && (
          <>
            {showDate && (
              <p className="text-xs font-medium uppercase tracking-wider text-muted">
                {formatDate(s.date, { weekday: "short", day: "numeric", month: "short" })}
              </p>
            )}
            <p className="font-semibold">{s.name}</p>
          </>
        )}
        {s.role && (
          <p className="text-xs text-muted">
            You: <Part main={s.role} also={s.also} />
          </p>
        )}
      </header>
      {songs && (
      <section aria-label="Songs" className="space-y-3 p-4">
        {s.plan && <PartCues role={s.role} cues={s.plan.cues} />}
        {s.plan ? (
          <PlanSongs plan={s.plan} />
        ) : (
          <p className="rounded-lg border border-dashed border-border px-3 py-2 text-sm text-muted">
            The worship leaders haven&apos;t published the plan yet.
          </p>
        )}
      </section>
      )}
      {pre || ministry ? (
        // Youth Worship: pre-service, the main service and ministry time, always all three
        // (whichever of them the viewer is on), a faint line between each.
        <section aria-label="Band" className="flex flex-col divide-y divide-border/50 p-4 [&>*]:py-3 [&>*:first-child]:pt-0 [&>*:last-child]:pb-0">
          {pre && <ExtraBlock x={pre} short={shortParts} />}
          <div>
            <p className={heading}>Main service</p>
            <BandList band={s.band} short={shortParts} />
          </div>
          {ministry && <ExtraBlock x={ministry} short={shortParts} />}
        </section>
      ) : (
        <section aria-label={people === "crew" ? "Crew" : "Band"} className="p-4">
          <p className={heading}>{people === "crew" ? "Crew" : "Band"}</p>
          <BandList band={s.band} short={shortParts && people === "band"} />
        </section>
      )}
      {extra && <div className="p-4">{extra}</div>}
    </>
  );
  // Header, songs and band as three blocks with lines between; @container lets the band go two-column.
  const box = "@container flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface";
  const to = href ?? (s.plan?.canOpen ? `/sessions/${s.plan.id}` : null);
  if (start) {
    return (
      <StartSessionButton rosterSessionId={s.rosterSessionId} className={`${box} w-full items-stretch text-left transition hover:border-accent/50`}>
        {body}
      </StartSessionButton>
    );
  }
  return to ? (
    <Link href={to} prefetch={href ? false : undefined} className={`${box} transition hover:border-accent/50`}>
      {body}
    </Link>
  ) : (
    <div className={box}>{body}</div>
  );
}
