import Link from "next/link";
import { ROLE_LABEL, ROLE_SHORT, formatDate } from "@/lib/roster";
import type { MyService } from "@/lib/sessions";
import { BandName } from "@/components/sessions/band-name";
import { ROLE_LABEL as CATALOGUE_LABEL } from "@/lib/team-config";
import { EXTRA_SEAT_LABEL, EXTRA_SEAT_SHORT } from "@/lib/session-extras";
import { DragScroll } from "./drag-scroll";
import { WindLeaf } from "./wind-leaf";

const CARD = "flex flex-col gap-3 rounded-xl border border-border bg-surface p-4";

/** The regular services' short names for the phone list's badges; anything else shows its name, cut short with "…". */
const SHORT_NAME: Record<string, string> = {
  em_sunday: "EM Sun",
  cm_sunday: "CM Sun",
  em_pnp: "EM PnP",
  cm_pnp: "CM PnP",
  saturday: "YF Sat",
};

/** The badge colours: the roster's EM / CM colours (sky, rose), violet for services that are neither. */
const MINISTRY_BADGE: Record<string, string> = {
  em: "bg-sky-100 text-sky-800",
  cm: "bg-rose-100 text-rose-800",
  any: "bg-violet-100 text-violet-800",
};

/** Youth Worship's pre-service or ministry time, only if the viewer is on it. */
const myExtra = (s: MyService, kind: MyService["extras"][number]["kind"]) =>
  s.extras.find((x) => x.kind === kind && x.seats.some((seat) => seat.member?.you));

type RowPerson = { key: string; short: string; title: string; member: MyService["band"][number] | null };

const seats = (x: MyService["extras"][number]): RowPerson[] =>
  x.seats.map((seat, i) => ({ key: String(i), short: EXTRA_SEAT_SHORT[seat.part], title: EXTRA_SEAT_LABEL[seat.part], member: seat.member }));

/** A phone row's people, two columns; with a heading when the row has more than the main service. */
function RowPart({ label, people }: { label?: string; people: RowPerson[] }) {
  return (
    <div>
      {label && <p className="mb-0.5 text-[10px] font-medium uppercase tracking-wider text-muted">{label}</p>}
      <ul className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs">
        {people.map((p) => (
          <li key={p.key} className="flex min-w-0 items-baseline gap-1.5">
            <span className="w-8 shrink-0 truncate text-[10px] text-muted" title={p.title}>
              {p.short}
            </span>
            <span className="min-w-0 truncate">
              {p.member ? <BandName name={p.member.name} role={p.member.role} you={p.member.you} /> : <span className="text-muted">Nobody</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Phones (below 640px): one row per service instead of a card. Left: the date ("2 JAN") over a badge
 * with the service's short name in its ministry's colour; a line; right: who's serving, two columns
 * (Youth Worship: with pre-service / ministry time when the viewer is on it).
 */
function ServiceRow({ s }: { s: MyService }) {
  const pre = myExtra(s, "pre_service");
  const ministry = myExtra(s, "ministry_time");
  const body = (
    <>
      <div className="flex w-14 shrink-0 flex-col items-center gap-1 text-center">
        <span className="text-xs font-semibold uppercase">{formatDate(s.date, { day: "numeric", month: "short" })}</span>
        <span className={`max-w-full truncate rounded-full px-1.5 py-px text-[10px] font-medium ${MINISTRY_BADGE[s.ministry] ?? MINISTRY_BADGE.any}`} title={s.name}>
          {SHORT_NAME[s.kind] ?? s.name}
        </span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-2 border-l border-border pl-3">
        {pre && <RowPart label={pre.label} people={seats(pre)} />}
        <RowPart
          label={pre || ministry ? "Main service" : undefined}
          people={s.band.map((m) => ({
            key: `${m.id}-${m.role}`,
            short: m.role === "vocalist" ? "Vox" : (ROLE_SHORT[m.role] ?? CATALOGUE_LABEL[m.role] ?? m.role),
            title: ROLE_LABEL[m.role] ?? CATALOGUE_LABEL[m.role] ?? m.role,
            member: m,
          }))}
        />
        {ministry && <RowPart label={ministry.label} people={seats(ministry)} />}
      </div>
    </>
  );
  // Edge to edge (the list cancels the page's 16px side padding), only 12px inside at each side.
  const row = "flex items-center gap-2.5 px-3 py-3";
  return s.planId ? (
    <Link href={`/sessions/${s.planId}`} className={row}>
      {body}
    </Link>
  ) : (
    <div className={row}>{body}</div>
  );
}

const SECTION = "mb-1 text-[11px] font-medium uppercase tracking-wider text-muted";
/** Pre-service, main service and ministry time, a faint line between each. */
const PARTS = "flex flex-col divide-y divide-border/50 [&>*]:py-2.5 [&>*:first-child]:pt-0 [&>*:last-child]:pb-0";

/** Pre-service or ministry time: who's on each place (Vox, AG, Keys), from that day's band. */
function ExtraRows({ x }: { x: MyService["extras"][number] }) {
  return (
    <div>
      <p className={SECTION}>{x.label}</p>
      <ul className="space-y-0.5 text-sm">
        {x.seats.map((seat, i) => (
          <li key={i} className="flex items-baseline gap-2">
            <span className="w-12 shrink-0 text-xs text-muted" title={EXTRA_SEAT_LABEL[seat.part]}>
              {EXTRA_SEAT_SHORT[seat.part]}
            </span>
            <span className="min-w-0 flex-1 truncate">
              {seat.member ? <BandName name={seat.member.name} role={seat.member.role} you={seat.member.you} /> : <span className="text-muted">Nobody</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * One service: date, name, and the band, or a media team's crew (no songs, even once the plan is
 * published). Youth Worship's also has
 * pre-service and ministry time sections when the viewer is on them.
 */
function ServiceBody({ s }: { s: MyService }) {
  if (s.crew) return <CrewBody s={s} />;
  const pre = myExtra(s, "pre_service");
  const ministry = myExtra(s, "ministry_time");
  const band = (
    <ul className="space-y-0.5 text-sm">
      {s.band.map((m) => (
        <li key={`${m.id}-${m.role}`} className="flex items-baseline gap-2">
          <span className="w-12 shrink-0 text-xs text-muted" title={ROLE_LABEL[m.role] ?? m.role}>
            {ROLE_SHORT[m.role] ?? m.role}
          </span>
          <span className="min-w-0 flex-1 truncate">
            <BandName name={m.name} role={m.role} you={m.you} />
            {m.also.map((r) => (
              <span key={r} className="ml-1 text-xs font-semibold text-accent" title={ROLE_LABEL[r]}>
                +{ROLE_SHORT[r] ?? r}
              </span>
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <div>
        <p className="text-xs font-medium uppercase tracking-wider text-muted">
          {formatDate(s.date, { weekday: "short", day: "numeric", month: "short" })}
        </p>
        <p className="font-semibold leading-snug">{s.name}</p>
      </div>
      {pre || ministry ? (
        // Youth Worship: the main service and whichever of the others the viewer is on, with a faint line between.
        <div className={PARTS}>
          {pre && <ExtraRows x={pre} />}
          <div>
            <p className={SECTION}>Main service</p>
            {band}
          </div>
          {ministry && <ExtraRows x={ministry} />}
        </div>
      ) : (
        band
      )}
    </>
  );
}

/** A media team's service: its crew by role (full role names: there are no short ones), you highlighted in your role's colour. */
function CrewBody({ s }: { s: MyService }) {
  return (
    <>
      <div>
        <p className="text-xs font-medium uppercase tracking-wider text-muted">
          {formatDate(s.date, { weekday: "short", day: "numeric", month: "short" })}
        </p>
        <p className="font-semibold leading-snug">{s.name}</p>
      </div>
      <ul className="space-y-0.5 text-sm">
        {s.band.map((m) => (
          <li key={`${m.id}-${m.role}`} className="flex items-baseline gap-2">
            <span className="w-24 shrink-0 truncate text-xs text-muted">{CATALOGUE_LABEL[m.role] ?? m.role}</span>
            <span className="min-w-0 flex-1 truncate">
              <BandName name={m.name} role={m.role} you={m.you} />
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * Card widths: as many per row as the Songs / Team galleries (4 → 3 → 2), with a peek of the next
 * card on small phones. Extra cards are reached by scrolling / dragging the row sideways.
 */
const WIDTH =
  "w-[75%] min-[420px]:w-[calc((100%-0.75rem)/2)] lg:w-[calc((100%-1.5rem)/3)] xl:w-[calc((100%-2.25rem)/4)]";

/**
 * The viewer's confirmed upcoming services, one sideways-scrolling row, with no box around the
 * section. It takes the share of the page height the Updates box had, so Requests keeps its height
 * and the space stays when there are few (or no) services. A card opens the session once its plan
 * is published; until then it isn't a link.
 */
export function MyServices({ services }: { services: MyService[] }) {
  return (
    <section aria-label="Your Services" className="flex flex-[1_1_0px] flex-col gap-3">
      {/* Phones: the heading sits in the Sessions page (/roster)'s frozen top instead. */}
      <h2 className="hidden text-lg font-semibold sm:block">Your Services</h2>
      {services.length === 0 ? (
        <WindLeaf label="No confirmed services coming up." className="flex-1 py-6" />
      ) : (
        <>
        <ul className="-mx-4 -mt-4 divide-y divide-border sm:hidden">
          {services.map((s) => (
            <li key={s.rosterSessionId}>
              <ServiceRow s={s} />
            </li>
          ))}
        </ul>
        <DragScroll className="hidden gap-3 pb-3 pt-1 sm:flex">
          {services.map((s) => (
            <div key={s.rosterSessionId} className={`flex shrink-0 snap-start ${WIDTH}`}>
              {s.planId ? (
                <Link
                  href={`/sessions/${s.planId}`}
                  draggable={false}
                  className={`${CARD} w-full transition hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-md`}
                >
                  <ServiceBody s={s} />
                </Link>
              ) : (
                <div className={`${CARD} w-full`}>
                  <ServiceBody s={s} />
                </div>
              )}
            </div>
          ))}
        </DragScroll>
        </>
      )}
    </section>
  );
}
