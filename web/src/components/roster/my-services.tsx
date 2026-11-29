import Link from "next/link";
import { ROLE_LABEL, ROLE_SHORT, formatDate } from "@/lib/roster";
import type { MyService } from "@/lib/sessions";
import { BandName } from "@/components/sessions/band-name";
import { ROLE_LABEL as CATALOGUE_LABEL } from "@/lib/team-config";
import { EXTRA_SEAT_LABEL, EXTRA_SEAT_SHORT } from "@/lib/session-extras";
import { DragScroll } from "./drag-scroll";
import { WindLeaf } from "./wind-leaf";

const CARD = "flex flex-col gap-3 rounded-xl border border-border bg-surface p-4";

const SECTION = "mb-1 text-[11px] font-medium uppercase tracking-wider text-muted";
/** Pre-service, main service and ministry time, a faint line between each. */
const PARTS = "flex flex-col divide-y divide-border/50 [&>*]:py-2.5 [&>*:first-child]:pt-0 [&>*:last-child]:pb-0";

/** Pre-service or ministry time: who's on each place (V, AG, Keys), from that day's band. */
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
 * published). Youth Worship's has three sections: pre-service, the main service and ministry time.
 */
function ServiceBody({ s }: { s: MyService }) {
  if (s.crew) return <CrewBody s={s} />;
  const pre = s.extras.find((x) => x.kind === "pre_service");
  const ministry = s.extras.find((x) => x.kind === "ministry_time");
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
        // Youth Worship: always all three, whichever of them the viewer is on, with a faint line between.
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
      <h2 className="text-lg font-semibold">Your Services</h2>
      {services.length === 0 ? (
        <WindLeaf label="No confirmed services coming up." className="flex-1 py-6" />
      ) : (
        <DragScroll className="gap-3 pb-3 pt-1">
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
      )}
    </section>
  );
}
