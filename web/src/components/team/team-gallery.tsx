"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { createMember } from "@/app/(app)/team/actions";
import { MemberForm } from "@/components/team/member-form";
import { MultiFilterMenu } from "@/components/filter-menu";
import { GroupPill } from "@/components/team/group-pill";
import { useCloseOnLeave } from "@/lib/use-close-on-leave";
import { ROLE_LABEL, rolesNoun, splitsMinistry, teamRoles, type TeamConfig } from "@/lib/team-config";

type Member = {
  id: string;
  uid: number | null;
  name: string;
  email: string;
  instruments: string[];
  emPercent: number | null;
  gender: "male" | "female" | null;
  serves: "both" | "sunday" | "pnp";
  isLead: boolean;
  isDeveloper?: boolean;
  isActive: boolean;
  /** An observer account (root only sees it): not on the team, so not counted. */
  isObserver?: boolean;
  groups: string[];
};

const LABEL = ROLE_LABEL;
const MINISTRIES = [["EM", "EM"], ["CM", "CM"]] as const;

/** Which ministries a member serves: EM/CM members serve both. */
function serves(em: number | null): string[] {
  if (em === null) return [];
  return [...(em > 0 ? ["EM"] : []), ...(em < 100 ? ["CM"] : [])];
}

function ministry(em: number | null): string | null {
  if (em === null) return null;
  return em >= 100 ? "EM" : em <= 0 ? "CM" : "EM/CM";
}
const MINISTRY_STYLE: Record<string, string> = {
  EM: "bg-sky-100 text-sky-800",
  CM: "bg-rose-100 text-rose-800",
  "EM/CM": "bg-violet-100 text-violet-800",
};

/** Phones only, root: a black "+" dropdown holding "New user" and "Manage permissions". */
function MobileActions({ onNewUser }: { onNewUser: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  const item = "flex w-full items-center px-3 py-2.5 text-left text-sm hover:bg-background";
  return (
    <div ref={ref} className="relative shrink-0 sm:hidden">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Add user or manage permissions"
        onClick={() => setOpen((o) => !o)}
        className="flex h-10 items-center gap-1.5 rounded-lg bg-ink px-3 text-ink-foreground hover:bg-ink/90"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden>
          <path d="M12 5v14M5 12h14" />
        </svg>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`shrink-0 transition ${open ? "rotate-180" : ""}`}>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-20 mt-2 w-52 overflow-hidden rounded-xl border border-border bg-surface py-1 shadow-lg">
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onNewUser();
            }}
            className={item}
          >
            + New user
          </button>
          <Link href="/team/permissions" role="menuitem" onClick={() => setOpen(false)} className={item}>
            Manage permissions
          </Link>
        </div>
      )}
    </div>
  );
}

export function TeamGallery({
  members,
  isLead,
  canOpen = false,
  groups,
  groupOptions = [],
  teamConfig,
}: {
  members: Member[];
  isLead: boolean;
  /** Whether a row opens that person's page: leads and root only (2 Dec 2026); for everyone else the directory is view only. */
  canOpen?: boolean;
  groups: string[];
  /** The team's permission groups with ids (leads only), for the group pill's dropdown. */
  groupOptions?: { id: string; name: string }[];
  /** The signed-in team: Youth has no EM/CM, so no ministry filter. */
  teamConfig?: TeamConfig;
}) {
  const showMinistry = splitsMinistry(teamConfig);
  // This team's instruments (worship) or roles (media).
  const roleOptions = useMemo(() => teamRoles(teamConfig).map((r) => [r.value, r.label] as const), [teamConfig]);
  const nouns = rolesNoun(teamConfig).toLowerCase(); // "instruments" or "roles"
  const noun = nouns.slice(0, -1);
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [instruments, setInstruments] = useState<string[]>([]);
  const [ministries, setMinistries] = useState<string[]>([]);
  const dialogRef = useRef<HTMLDialogElement>(null);
  useCloseOnLeave(dialogRef);
  const clearAll = () => {
    setQuery("");
    setInstruments([]);
    setMinistries([]);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return members
      .filter(
        (m) =>
          (!q || m.name.toLowerCase().includes(q)) &&
          (instruments.length === 0 || instruments.some((i) => m.instruments.includes(i))) &&
          // Ticking EM and CM together narrows to people who serve both (EM/CM).
          (ministries.length === 0 || ministries.every((x) => serves(m.emPercent).includes(x))),
      )
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  }, [members, query, instruments, ministries]);

  return (
    <div className="space-y-5">
      {/* Like the song library's: one search box with the Filters icon inside its right end (orange
          while a filter is on), one dropdown holding the Instrument (or Role) and EM/CM tick boxes.
          Leads get "+ User" and "Manage permissions" on the right (phones: the "+" dropdown). */}
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <label className="block">
            <span className="sr-only">Search members by name</span>
            <svg className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name"
              className="h-10 w-full rounded-lg border border-border bg-surface pl-9 pr-11 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/20"
            />
          </label>
          <MultiFilterMenu
            // z-30: above the buttons after it, as on the song library.
            className="absolute right-1 top-1/2 z-30 -translate-y-1/2"
            inField
            allLabel="Everyone"
            onClearAll={query || instruments.length || ministries.length ? clearAll : undefined}
            groups={[
              { id: "role", label: noun[0].toUpperCase() + noun.slice(1), options: roleOptions.map(([value, label]) => ({ value, label })), values: instruments, onChange: setInstruments },
              ...(showMinistry ? [{ id: "ministry", label: "EM/CM", options: MINISTRIES.map(([value, label]) => ({ value, label })), values: ministries, onChange: setMinistries }] : []),
            ]}
          />
        </div>
        {isLead && <MobileActions onNewUser={() => dialogRef.current?.showModal()} />}
        {isLead && (
          // From 640px; phones get these from MobileActions.
          <div className="hidden shrink-0 gap-2 sm:flex">
            {/* A borderless person-with-a-lock icon (like the song library's bell), not a worded button. */}
            <Link
              href="/team/permissions"
              aria-label="Manage permissions"
              title="Manage permissions"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg transition hover:bg-black/5"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                {/* A person with a padlock at their bottom right. */}
                <circle cx="9" cy="7.5" r="3.5" />
                <path d="M2.5 20.5c0-3.6 2.9-6.5 6.5-6.5 1.4 0 2.7.4 3.8 1.2" />
                <rect x="14" y="15.5" width="7.5" height="5.5" rx="1" />
                <path d="M15.75 15.5v-1.75a2 2 0 0 1 4 0v1.75" />
              </svg>
            </Link>
            <button
              type="button"
              onClick={() => dialogRef.current?.showModal()}
              className="h-10 rounded-lg bg-ink px-4 text-sm font-medium text-ink-foreground hover:bg-ink/90"
            >
              + User
            </button>
          </div>
        )}
      </div>

      {/* Not on phones (below 640px), at the owner's request. */}
      <p className="hidden text-sm text-muted sm:block">
        {/* Observer accounts aren't on the team: not counted. */}
        {filtered.filter((m) => !m.isObserver).length} of {members.filter((m) => !m.isObserver).length} members
        {instruments.length > 0 && <> · {nouns === "roles" ? "doing" : "playing"} {instruments.map((i) => LABEL[i]).join(" or ")}</>}
        {ministries.length > 0 && <> · serving {ministries.length === 2 ? "both EM and CM" : ministries[0]}</>}
      </p>

      {filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted">No members match.</p>
      ) : (
        // A table like the song library (asked for 1 Dec 2026): the whole window wide, edge to edge,
        // with column headings but no column rules. #, Name, Email (leads), EM/CM (teams that split ministry),
        // Instruments (or Roles) as plain words, and for leads Permission groups as pills. The whole
        // row opens the person's page. Phones: Name (instruments under it) and EM/CM only.
        <div className="-mx-4 border-y border-border bg-surface sm:-mx-6">
          <table className="w-full table-fixed border-collapse text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted">
                <th scope="col" className="hidden w-16 py-2.5 pl-6 pr-2 text-center font-normal sm:table-cell">#</th>
                <th scope="col" className="py-2.5 pl-4 pr-3 font-normal sm:w-60 sm:px-3">Name</th>
                {/* Leads only (others aren't sent emails), from 1024px. */}
                {isLead && <th scope="col" className="hidden w-64 px-3 py-2.5 font-normal lg:table-cell">Email</th>}
                {showMinistry && <th scope="col" className="w-20 px-3 py-2.5 font-normal sm:w-24">EM/CM</th>}
                <th scope="col" className="hidden px-3 py-2.5 font-normal sm:table-cell">{noun[0].toUpperCase() + nouns.slice(1)}</th>
                {isLead && <th scope="col" className="hidden w-[24%] py-2.5 pl-3 pr-6 font-normal md:table-cell">Permission groups</th>}
              </tr>
            </thead>
            <tbody>
              {filtered.map((m, i) => {
                const min = ministry(m.emPercent);
                const meta = [!m.isActive ? "Inactive" : null, m.isObserver ? "Not on the team" : null].filter(Boolean);
                const roles = m.instruments.map((x) => LABEL[x] ?? x).join(", ");
                return (
                  <tr
                    key={m.id}
                    onClick={canOpen ? () => router.push(`/team/${m.id}`) : undefined}
                    className={canOpen ? "group cursor-pointer transition hover:bg-background" : "group"}
                  >
                    <td className="hidden py-2 pl-6 pr-2 text-center text-xs tabular-nums text-accent sm:table-cell">{i + 1}</td>
                    <td className="py-2 pl-4 pr-3 sm:px-3">
                      {/* The name, then "Inactive" / "Not on the team" small and grey beside it. */}
                      <div className="flex min-w-0 items-baseline gap-2">
                        {canOpen ? (
                          <Link
                            href={`/team/${m.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="truncate text-[13px] font-medium outline-none group-hover:text-accent focus-visible:underline"
                          >
                            {m.name}
                          </Link>
                        ) : (
                          <span className="truncate text-[13px] font-medium">{m.name}</span>
                        )}
                        {m.isObserver && <span className="shrink-0 rounded bg-sky-100 px-1.5 py-0.5 text-xs font-semibold text-sky-800">observer</span>}
                        {meta.length > 0 && <span className="min-w-0 shrink truncate text-xs text-muted">{meta.join(" · ")}</span>}
                      </div>
                      {/* Phones: the instruments under the name (their own column from 640px). */}
                      <p className="truncate text-xs text-muted sm:hidden">{roles || `no ${nouns} yet`}</p>
                    </td>
                    {isLead && (
                      <td className="hidden px-3 py-2 text-[13px] text-foreground/90 lg:table-cell">
                        {/* Placeholder addresses (imported without one) show as a dash. */}
                        {m.email && !m.email.endsWith("@placeholder.invalid") ? (
                          <p className="truncate" title={m.email}>
                            {m.email}
                          </p>
                        ) : (
                          "–"
                        )}
                      </td>
                    )}
                    {showMinistry && (
                      <td className="px-3 py-2">
                        {min && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${MINISTRY_STYLE[min]}`}>{min}</span>}
                      </td>
                    )}
                    {/* Plain words with commas, on one line ("…" when they don't fit; hover for all). */}
                    <td className="hidden px-3 py-2 text-[13px] text-foreground/90 sm:table-cell">
                      <p className="truncate" title={roles || undefined}>
                        {roles || `no ${nouns} yet`}
                      </p>
                    </td>
                    {isLead && (
                      <td className="hidden py-2 pl-3 pr-6 md:table-cell">
                        {/* One pill, "member, admin"; clicking it changes their groups (not for the lead,
                            developers or observers, who aren't in groups). */}
                        {m.isObserver ? (
                          <span className="text-xs text-muted">–</span>
                        ) : (
                          <GroupPill
                            userId={m.id}
                            groups={groupOptions}
                            selected={groupOptions.filter((g) => m.groups.includes(g.name)).map((g) => g.id)}
                            fixed={m.isLead ? "everything (lead)" : m.isDeveloper ? "everything (developer)" : undefined}
                            lead={m.isLead}
                          />
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {isLead && (
        <dialog
          ref={dialogRef}
          aria-labelledby="create-member-title"
          className="m-auto w-[calc(100%-2rem)] max-w-xl rounded-2xl bg-surface p-0 text-foreground shadow-2xl"
          onClick={(e) => e.target === dialogRef.current && dialogRef.current?.close()}
        >
          <div className="max-h-[85vh] space-y-4 overflow-y-auto p-6">
            <div className="flex items-start justify-between">
              <h2 id="create-member-title" className="font-display text-2xl font-semibold">
                Create user
              </h2>
              <button type="button" aria-label="Close" onClick={() => dialogRef.current?.close()} className="-mr-2 -mt-1 rounded-full p-2 text-muted hover:bg-background">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
            <MemberForm mode="create" action={createMember} groups={groups} teamConfig={teamConfig} />
          </div>
        </dialog>
      )}
    </div>
  );
}
