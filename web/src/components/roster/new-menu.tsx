"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  addCover,
  mySwapServices,
  offerTakeover,
  swapCandidates,
  swapOptionsForSession,
  takeoverPeopleForMe,
  takeoverServicesOf,
} from "@/app/(app)/roster/serving-actions";
import { DirectEditor } from "@/components/roster/requests-board";
import type { Candidate, CoverCandidate, TakeoverService } from "@/lib/serving";
import { AbsenceForm } from "@/components/schedule/schedule-view";
import { adhocBandOptions, addAdhocSession, type AdhocPerson, type AdhocPick } from "@/app/(app)/roster/adhoc-actions";
import { ATTACHED_ROLES, ROLES, ROLE_LABEL, SINGING_ROLES, formatDate, todayYmd } from "@/lib/roster";
import { SessionDialog, newSessionDraft, type Draft } from "@/components/roster/session-planner";
import { PlusIcon } from "@/components/nav-icons";
import { NewBroadcastDialog } from "@/components/broadcasts";
import { ROLE_LABEL as CATALOGUE_LABEL, rolesNoun, type TeamConfig } from "@/lib/team-config";

/** Slots per part: role -> who's in each place (null = not picked; the generator fills it on a draft). */
type Picks = { slots: Record<string, (string | null)[]>; leaders: (string | null)[] };

const MAIN_ROLES = ROLES.filter((r) => !ATTACHED_ROLES.includes(r.value));

/** The parts people are picked for: the band's (worship teams) or the team's crew roles (media). */
function partsOf(config: TeamConfig | undefined): { crew: boolean; list: { value: string; label: string }[] } {
  if (!config || rolesNoun(config) === "Instruments")
    return {
      crew: false,
      // Only the parts this team has (adult mentor is Youth Worship's).
      list: MAIN_ROLES.filter((r) => !config || (config.roles as string[]).includes(r.value)).map((r) => ({ value: r.value, label: r.label })),
    };
  return { crew: true, list: config.roles.filter((r) => !ATTACHED_ROLES.includes(r)).map((r) => ({ value: r, label: CATALOGUE_LABEL[r] ?? r })) };
}
const partLabel = (role: string) => (ROLE_LABEL[role] ?? CATALOGUE_LABEL[role] ?? role).toLowerCase();

/** Why someone can't serve this session at all (same check as the generator), or null. */
function notEligible(p: AdhocPerson, ministry: string): string | null {
  if (p.serves === "pnp") return "only serves at P&Ps";
  const em = p.emPercent === null || p.emPercent > 0;
  const cm = p.emPercent === null || p.emPercent < 100;
  if (ministry === "em" && !em) return "CM only";
  if (ministry === "cm" && !cm) return "EM only";
  return null;
}

const select =
  "h-10 w-full min-w-0 rounded-lg border border-border bg-surface px-3 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/20";

/** Under the band: who's in it. One dropdown per place, least loaded first; anyone who can't make it greyed out. */
function BandPicker({ s, picks, setPicks, teamConfig }: { s: Draft; picks: Picks; setPicks: (f: (p: Picks) => Picks) => void; teamConfig?: TeamConfig }) {
  const [people, setPeople] = useState<AdhocPerson[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    adhocBandOptions(s.date, s.rehearsal_date)
      .then((p) => live && (setPeople(p), setError(null)))
      .catch(() => live && setError("Couldn't load who's free that day."));
    return () => {
      live = false;
    };
  }, [s.date, s.rehearsal_date]);

  const parts = partsOf(teamConfig);
  const roles = parts.list.filter((r) => (s.composition[r.value] ?? 0) > 0);
  const leaderPlaces = s.composition["band leader"] ?? 0;
  if (!roles.length) return null;
  const byId = new Map((people ?? []).map((p) => [p.id, p]));
  // Who's picked where (only places the band still has).
  const placed = new Map<string, string>();
  for (const r of roles) (picks.slots[r.value] ?? []).slice(0, s.composition[r.value]).forEach((id) => id && placed.set(id, r.value));

  const setSlot = (role: string, i: number, id: string | null) =>
    setPicks((p) => {
      const list = [...(p.slots[role] ?? [])];
      list[i] = id;
      // Someone moved out of an instrument can't stay BL/TB.
      const stillPlaying = (x: string) => Object.entries({ ...p.slots, [role]: list }).some(([r, ids]) => !SINGING_ROLES.includes(r) && ids.includes(x));
      return { slots: { ...p.slots, [role]: list }, leaders: p.leaders.map((l) => (l && stillPlaying(l) ? l : null)) };
    });

  const why = (p: AdhocPerson, role: string, current: string | null): string | null => {
    if (p.id === current) return null;
    const elsewhere = placed.get(p.id);
    if (elsewhere) return `picked for ${partLabel(elsewhere)}`;
    return notEligible(p, s.ministry) ?? p.unavailable;
  };
  const month = formatDate(s.date, { month: "long" });

  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium">Who&apos;s in the {parts.crew ? "crew" : "band"}</legend>
      <p className="text-xs text-muted">
        The number is how much each person is serving in {month} (session weights added up), lowest first. Greyed out: can&apos;t serve that day.
        Someone on that day&apos;s Sunday or Saturday service can still be picked: an ad hoc event that day is taken to be later on.
        Places left empty stay empty on a published roster; on a draft, generating fills them.
      </p>
      {error && <p className="text-sm text-danger">{error}</p>}
      {!people && !error && <p className="text-sm text-muted">Checking who&apos;s free…</p>}
      {people && (
        <div className="grid gap-3 sm:grid-cols-2">
          {roles.map((r) => {
            const n = s.composition[r.value] ?? 0;
            const players = people.filter((p) => p.instruments.includes(r.value));
            return Array.from({ length: n }, (_, i) => {
              const current = picks.slots[r.value]?.[i] ?? null;
              const sorted = [...players].sort(
                (a, b) => Number(Boolean(why(a, r.value, current))) - Number(Boolean(why(b, r.value, current))) || a.load - b.load || a.name.localeCompare(b.name),
              );
              return (
                <label key={`${r.value}-${i}`} className="space-y-1 text-sm">
                  <span className="text-xs font-medium text-muted">
                    {r.label}
                    {n > 1 ? ` ${i + 1}` : ""}
                  </span>
                  <select value={current ?? ""} onChange={(e) => setSlot(r.value, i, e.target.value || null)} className={select}>
                    <option value="">{players.length ? "— Choose —" : "Nobody plays this"}</option>
                    {sorted.map((p) => {
                      const reason = why(p, r.value, current);
                      return (
                        <option key={p.id} value={p.id} disabled={Boolean(reason)}>
                          {p.name} · {p.load.toFixed(1)}
                          {reason ? ` · ${reason}` : p.alsoOn ? ` · also on ${p.alsoOn}` : ""}
                        </option>
                      );
                    })}
                  </select>
                </label>
              );
            });
          })}
          {Array.from({ length: leaderPlaces }, (_, i) => {
            const current = picks.leaders[i] ?? null;
            // Picked instrument players who can do BL/TB.
            const able = [...placed]
              .filter(([id, role]) => !SINGING_ROLES.includes(role) && byId.get(id)?.instruments.includes("band leader"))
              .map(([id, role]) => ({ id, role, name: byId.get(id)!.name }));
            return (
              <label key={`bl-${i}`} className="space-y-1 text-sm">
                <span className="text-xs font-medium text-muted">BL/TB{leaderPlaces > 1 ? ` ${i + 1}` : ""}</span>
                <select
                  value={current ?? ""}
                  onChange={(e) => setPicks((p) => ({ ...p, leaders: Object.assign([...p.leaders], { [i]: e.target.value || null }) }))}
                  className={select}
                >
                  <option value="">{able.length ? "— Choose —" : "Pick an instrument player who does BL/TB first"}</option>
                  {able.map((a) => (
                    <option key={a.id} value={a.id} disabled={picks.leaders.some((l, j) => j !== i && l === a.id)}>
                      {a.name} ({ROLE_LABEL[a.role]})
                    </option>
                  ))}
                </select>
              </label>
            );
          })}
        </div>
      )}
    </fieldset>
  );
}

/**
 * The lead: an ad-hoc session with its band (a media team: its crew), on whichever roster covers its
 * date. Once added, if other teams of the group have ad hoc services that day, it asks whether it's
 * the same service as one of them.
 */
function AdhocDialog({ onClose, teamConfig }: { onClose: () => void; teamConfig?: TeamConfig }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [picks, setPicks] = useState<Picks>({ slots: {}, leaders: [] });
  const today = todayYmd();
  const parts = partsOf(teamConfig);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);

  const toSend = (s: { composition: Draft["composition"] }): AdhocPick[] => {
    const out: AdhocPick[] = [];
    for (const r of parts.list) {
      const n = s.composition[r.value] ?? 0;
      for (const id of (picks.slots[r.value] ?? []).slice(0, n)) {
        if (id) out.push({ member: id, role: r.value, bandLeader: picks.leaders.slice(0, s.composition["band leader"] ?? 0).includes(id) });
      }
    }
    return out;
  };

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="adhoc-title"
      className="m-auto w-[calc(100%-2rem)] max-w-2xl rounded-2xl bg-surface p-0 text-foreground shadow-2xl"
    >
      <div className="max-h-[88vh] space-y-4 overflow-y-auto p-6">
        <h2 id="adhoc-title" className="font-display text-2xl font-semibold">
          New ad-hoc session
        </h2>
        <p className="text-sm text-muted">
          Joins the roster for its date. If that roster is published, the {parts.crew ? "crew" : "band"} is asked to serve straight away. If not, it
          goes into that quarter&apos;s draft and the roster is generated around this {parts.crew ? "crew" : "band"}.
        </p>
        <SessionDialog
          rosterId=""
          teamConfig={teamConfig}
          draft={newSessionDraft(today)}
          quarter={{ start: today, end: "" }}
          onClose={() => ref.current?.close()}
          // Stays open after adding, to show where it went (and ask about linking).
          stay
          submit={(payload) => addAdhocSession(payload, toSend(payload))}
          extra={(s) => <BandPicker s={s} picks={picks} setPicks={setPicks} teamConfig={teamConfig} />}
        />
      </div>
    </dialog>
  );
}

/** "+ New absence": the calendar's absence form, in a popup on the Roster page itself. */
function NewAbsenceDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const today = todayYmd();
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="absence-title" className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-surface p-0 text-foreground shadow-2xl">
      <AbsenceForm
        absence={null}
        defaultStart={today}
        today={today}
        readOnly={false}
        onDone={() => {
          ref.current?.close();
          router.refresh();
        }}
      />
    </dialog>
  );
}

/** A service of the viewer's, for "+ New swap". */
export type SwapService = { rosterSessionId: string; date: string; name: string };

/**
 * "+ New swap": pick one of your coming services, then ask someone to take it, offering one of
 * their dates in return (or just asking them to take over). Sends the same direct request as the
 * Requests board's "Ask someone".
 */
function NewSwapDialog({ services, onClose }: { services: SwapService[] | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [picked, setSessionId] = useState("");
  // The first of their services until they pick another (they may still be loading: null).
  const sessionId = picked || (services?.[0]?.rosterSessionId ?? "");
  const [people, setPeople] = useState<{ for: string; list: CoverCandidate[] } | null>(null);
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  useEffect(() => {
    if (!sessionId) return;
    let live = true;
    swapCandidates(sessionId).then((list) => {
      if (live) setPeople({ for: sessionId, list });
    });
    return () => {
      live = false;
    };
  }, [sessionId]);
  const loaded = people?.for === sessionId ? people.list : null;

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="swap-title" className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-surface p-0 text-foreground shadow-2xl">
      <div className="max-h-[88vh] space-y-4 overflow-y-auto p-6">
        <h2 id="swap-title" className="font-display text-2xl font-semibold">
          New swap
        </h2>
        {!services ? (
          <p className="text-sm text-muted">Loading your services…</p>
        ) : services.length === 0 ? (
          <p className="text-sm text-muted">You&apos;re not on any confirmed services coming up, so there&apos;s nothing to swap.</p>
        ) : message?.ok ? (
          <p role="status" className="text-sm">
            Sent. You&apos;ll see their answer under Requests.
          </p>
        ) : (
          <>
            <label className="block text-sm">
              <span className="font-medium">Your service</span>
              <select
                value={sessionId}
                onChange={(e) => {
                  setSessionId(e.target.value);
                  setMessage(null);
                }}
                className="mt-1 h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm outline-none focus:border-accent"
              >
                {services.map((s) => (
                  <option key={s.rosterSessionId} value={s.rosterSessionId}>
                    {formatDate(s.date, { weekday: "short", day: "numeric", month: "short" })} · {s.name}
                  </option>
                ))}
              </select>
            </label>
            {!loaded ? (
              <p className="text-sm text-muted">Finding who could swap…</p>
            ) : loaded.length === 0 ? (
              <p className="text-sm text-muted">Nobody else on the team can take this one.</p>
            ) : (
              <DirectEditor
                key={sessionId}
                candidates={loaded}
                initialTarget={null}
                load={(id) => swapOptionsForSession(sessionId, id)}
                saveLabel="Send request"
                pending={pending}
                onCancel={() => ref.current?.close()}
                onSave={(targetId, offerSessionId) =>
                  start(async () => {
                    const r = await addCover({ sessionId, targetId, offerSessionId });
                    setMessage({ ok: r.ok, text: r.message ?? "" });
                    if (r.ok) router.refresh();
                  })
                }
              />
            )}
            {message && !message.ok && <p className="text-sm text-danger">{message.text}</p>}
          </>
        )}
        {(services?.length === 0 || message?.ok) && (
          <div className="flex justify-end">
            <button type="button" onClick={() => ref.current?.close()} className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-ink-foreground hover:bg-ink/90">
              Done
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}

/** Type to search a list of people; picking one fills the box with their name. */
function PersonSearch({ people, value, onChange }: { people: Candidate[]; value: string; onChange: (id: string) => void }) {
  const picked = people.find((p) => p.id === value);
  const [text, setText] = useState(picked?.name ?? "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const q = text.trim().toLowerCase();
  // Once someone's picked, the box shows their name: list everyone again until they type something else.
  const matches = picked && text === picked.name ? people : people.filter((p) => p.name.toLowerCase().includes(q));
  const choose = (p: Candidate) => {
    onChange(p.id);
    setText(p.name);
    setOpen(false);
  };
  return (
    <div className="relative mt-1">
      <input
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls="takeover-people"
        aria-autocomplete="list"
        autoComplete="off"
        placeholder="Search for a name…"
        value={text}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setActive(0);
          if (value) onChange("");
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setActive((i) => Math.min(i + 1, matches.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter" && open && matches[active]) {
            e.preventDefault();
            choose(matches[active]!);
          } else if (e.key === "Escape" && open) {
            // Close the list, not the dialog.
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
          }
        }}
        className="h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/20"
      />
      {open && (
        <ul id="takeover-people" role="listbox" className="absolute z-10 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-border bg-surface py-1 shadow-lg">
          {matches.length === 0 ? (
            <li className="px-3 py-2 text-sm text-muted">Nobody by that name.</li>
          ) : (
            matches.map((p, i) => (
              <li
                key={p.id}
                role="option"
                aria-selected={p.id === value}
                // mousedown, so it lands before the box loses focus and the list closes.
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(p);
                }}
                onMouseEnter={() => setActive(i)}
                className={`cursor-pointer px-3 py-2 text-sm ${i === active ? "bg-background" : ""} ${p.id === value ? "font-medium" : ""}`}
              >
                {p.name}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

/**
 * "+ New takeover": offer to take over someone else's service. Search for the person, then pick one
 * of their coming services the viewer could take over (plays the part, free that day, not already
 * serving). They're asked to agree (✓) or say no (✗) under Requests.
 */
function NewTakeoverDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [people, setPeople] = useState<Candidate[] | null>(null);
  const [personId, setPersonId] = useState("");
  const [services, setServices] = useState<{ for: string; list: TakeoverService[] } | null>(null);
  const [picked, setPicked] = useState("");
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
    takeoverPeopleForMe().then(setPeople, () => setPeople([]));
  }, []);
  useEffect(() => {
    if (!personId) return;
    let live = true;
    takeoverServicesOf(personId).then(
      (list) => live && setServices({ for: personId, list }),
      () => live && setServices({ for: personId, list: [] }),
    );
    return () => {
      live = false;
    };
  }, [personId]);
  const loaded = personId && services?.for === personId ? services.list : null;
  const free = (loaded ?? []).filter((s) => !s.offered);
  // The first one they can still offer for, until they pick another.
  const sessionId = picked && free.some((s) => s.id === picked) ? picked : (free[0]?.id ?? "");
  const name = people?.find((p) => p.id === personId)?.name ?? "";
  const field = "mt-1 h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm outline-none focus:border-accent";
  const also = free.find((s) => s.id === sessionId)?.alsoTake ?? [];

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="takeover-title" className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-surface p-0 text-foreground shadow-2xl">
      <div className="max-h-[88vh] space-y-4 overflow-y-auto p-6">
        <h2 id="takeover-title" className="font-display text-2xl font-semibold">
          New takeover
        </h2>
        {message?.ok ? (
          <p role="status" className="text-sm">
            Sent. {name} will be asked to agree; you&apos;ll see it under Requests until they answer.
          </p>
        ) : !people ? (
          <p className="text-sm text-muted">Loading…</p>
        ) : people.length === 0 ? (
          <p className="text-sm text-muted">Nobody on your team is serving in a part you play on a published roster coming up.</p>
        ) : (
          <>
            <p className="text-sm text-muted">Offer to take over someone&apos;s service. They&apos;ll be asked to agree.</p>
            <label className="block text-sm">
              <span className="font-medium">Person</span>
              <PersonSearch
                people={people}
                value={personId}
                onChange={(id) => {
                  setPersonId(id);
                  setPicked("");
                  setMessage(null);
                }}
              />
            </label>
            {personId &&
              (!loaded ? (
                <p className="text-sm text-muted">Finding {name}&apos;s services you could take over…</p>
              ) : free.length === 0 ? (
                <p className="text-sm text-muted">
                  {loaded.length
                    ? `You've already offered to take over each of ${name}'s services you could.`
                    : `${name} has no services coming up that you could take over (you need to play the part, be free that day and not already be serving).`}
                </p>
              ) : (
                <label className="block text-sm">
                  <span className="font-medium">Their service</span>
                  <select
                    value={sessionId}
                    onChange={(e) => {
                      setPicked(e.target.value);
                      setMessage(null);
                    }}
                    className={field}
                  >
                    {free.map((s) => (
                      <option key={s.id} value={s.id}>
                        {formatDate(s.date, { weekday: "short", day: "numeric", month: "short" })} · {s.name} · {ROLE_LABEL[s.role] ?? s.role}
                      </option>
                    ))}
                  </select>
                  {also.length > 0 && (
                    <span className="mt-1 block text-xs text-muted">
                      Nobody else in the band can do {also.map(partLabel).join(" or ")}, so you&apos;d take over {also.map(partLabel).join(" and ")} too.
                    </span>
                  )}
                </label>
              ))}
            {message && !message.ok && <p className="text-sm text-danger">{message.text}</p>}
          </>
        )}
        <div className="flex justify-end gap-2">
          {message?.ok || !people?.length ? (
            <button type="button" onClick={() => ref.current?.close()} className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-ink-foreground hover:bg-ink/90">
              Done
            </button>
          ) : (
            <>
              <button type="button" onClick={() => ref.current?.close()} className="rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium">
                Cancel
              </button>
              <button
                type="button"
                disabled={pending || !personId || !sessionId}
                onClick={() =>
                  start(async () => {
                    const r = await offerTakeover({ sessionId, memberId: personId });
                    setMessage({ ok: r.ok, text: r.message ?? "" });
                    if (r.ok) router.refresh();
                  })
                }
                className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-ink-foreground hover:bg-ink/90 disabled:opacity-60"
              >
                Offer to take over
              </button>
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}

function Icon({ children, size = 16 }: { children: React.ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
      {children}
    </svg>
  );
}

const CALENDAR = (
  <>
    <rect x="3" y="5" width="18" height="16" rx="2" />
    <path d="M3 10h18M8 3v4M16 3v4" />
  </>
);
const ICONS = {
  calendar: CALENDAR,
  // A calendar with a × on the day
  absence: (
    <>
      {CALENDAR}
      <path d="m10 13.5 4 4M14 13.5l-4 4" />
    </>
  ),
  // Two arrows swapping
  swap: <path d="M4 8h14l-3-3M20 16H6l3 3" />,
  // A person, and an arrow: you stepping in
  takeover: (
    <>
      <circle cx="9" cy="8" r="4" />
      <path d="M2 21a7 7 0 0 1 12-5M14 19h8M19 16l3 3-3 3" />
    </>
  ),
};

/**
 * The Roster page's menus. A calendar button for editors: a new roster, or (the lead) an ad-hoc
 * session or a broadcast. `forMember`: everyone's + button, with New absence, New swap (of their
 * `services`; left out, they're loaded when the menu opens) and New takeover (offering to take over
 * someone else's service). Editors get both.
 * `bar`: the + of the phone's top bar (a bare icon at the left, its menu opening from there).
 */
export function NewMenu({
  isLead,
  teamConfig,
  forMember = false,
  services: given,
  canSwap = true,
  bar = false,
}: {
  isLead: boolean;
  teamConfig?: TeamConfig;
  forMember?: boolean;
  services?: SwapService[];
  /** false: only New absence (they can't see the roster). */
  canSwap?: boolean;
  bar?: boolean;
}) {
  const [loaded, setLoaded] = useState<SwapService[] | null>(null);
  const services = given ?? loaded;
  const [open, setOpen] = useState(false);
  const [adhoc, setAdhoc] = useState(false);
  const [broadcast, setBroadcast] = useState(false);
  const [swap, setSwap] = useState<"swap" | "takeover" | null>(null);
  const [absence, setAbsence] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={forMember ? "New request" : "New roster or session"}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setOpen((o) => !o);
          // Fresh each time it opens: they may have handed a service over since.
          if (!open && forMember && !given && canSwap) mySwapServices().then(setLoaded, () => setLoaded([]));
        }}
        className={
          bar
            ? "-ml-2 flex h-10 w-10 items-center justify-center rounded-full hover:bg-foreground/5"
            : "inline-flex h-10 w-10 items-center justify-center rounded-lg bg-ink text-xl font-medium leading-none text-ink-foreground hover:bg-ink/90"
        }
      >
        {bar ? <PlusIcon /> : forMember ? "+" : <Icon size={18}>{ICONS.calendar}</Icon>}
      </button>
      {open && (
        <div role="menu" className={`absolute z-30 mt-2 w-48 overflow-hidden rounded-xl border border-border bg-surface py-1 shadow-lg ${bar ? "left-0" : "right-0"}`}>
          {forMember ? (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  setAbsence(true);
                }}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-background"
              >
                <Icon>{ICONS.absence}</Icon>
                New absence
              </button>
              {canSwap && (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpen(false);
                      setSwap("swap");
                    }}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-background"
                  >
                    <Icon>{ICONS.swap}</Icon>
                    New swap
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpen(false);
                      setSwap("takeover");
                    }}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-background"
                  >
                    <Icon>{ICONS.takeover}</Icon>
                    New takeover
                  </button>
                </>
              )}
            </>
          ) : (
            <Link role="menuitem" href="/roster/new" className="block px-4 py-2.5 text-sm hover:bg-background">
              + New roster
            </Link>
          )}
          {isLead && !forMember && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                setAdhoc(true);
              }}
              className="block w-full px-4 py-2.5 text-left text-sm hover:bg-background"
            >
              + New ad-hoc
            </button>
          )}
          {isLead && !forMember && (
            <>
              {/* Rosters above, messages below. */}
              <div role="separator" className="my-1 border-t border-border" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  setBroadcast(true);
                }}
                className="block w-full px-4 py-2.5 text-left text-sm hover:bg-background"
              >
                + New broadcast
              </button>
            </>
          )}
        </div>
      )}
      {adhoc && <AdhocDialog onClose={() => setAdhoc(false)} teamConfig={teamConfig} />}
      {broadcast && <NewBroadcastDialog onClose={() => setBroadcast(false)} />}
      {swap === "swap" && <NewSwapDialog services={services} onClose={() => setSwap(null)} />}
      {swap === "takeover" && <NewTakeoverDialog onClose={() => setSwap(null)} />}
      {absence && <NewAbsenceDialog onClose={() => setAbsence(false)} />}
    </div>
  );
}
