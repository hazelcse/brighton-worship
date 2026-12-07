import { birthdayLabel } from "@/lib/birthday";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TeamLoader } from "@/components/team-loader";
import { requireTeamUser } from "@/lib/auth";
import { ownerTeams } from "@/lib/teams";
import { GENDER_LABEL, INSTRUMENT_LABEL, SERVES_LABEL, isPlaceholderEmail, loadMember, ministryLabel } from "@/lib/team";
import { updateMember } from "../actions";
import { MemberForm } from "@/components/team/member-form";
import { DeleteMemberButton } from "@/components/team/delete-member-button";
import { ResetPasswordButton } from "@/components/team/reset-password-button";
import { MemberRules } from "@/components/team/member-rules";
import { rolesNoun, teamPerson } from "@/lib/team-config";

async function MemberView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireTeamUser(`/team/${id}`, "team", () => ownerTeams.member(id));
  if (!user.can("team.view")) notFound();
  // Someone else's page is for leads (and root) only (2 Dec 2026): everyone else just has the
  // directory (a developer's "My profile" still opens their own).
  if (!user.isLead && id !== (user.viewingAsPerson?.realId ?? user.id)) notFound();
  const loaded = await loadMember(id, user.team.id, { includeDevelopers: user.isRoot, observerOf: user.team.group }); // developer and observer accounts: root only
  if (!loaded) notFound();
  // Only root (and developers) see a member's gender; it isn't sent to anyone else.
  // EM/CM and "serves at" read as unset in a team that doesn't use them (e.g. Youth).
  const m = teamPerson(user.isLead ? loaded : { ...loaded, gender: null }, user.team.config);
  const ministry = ministryLabel(m.emPercent);
  // Who can have their password reset or be deleted here: not the lead; developers only by a developer.
  const canManage = !m.isLead && (!m.isDeveloper || user.isDeveloper);

  return (
    <div className="space-y-6">
      <Link href="/team" className="text-sm text-muted hover:text-foreground">
        ← Team
      </Link>
      <header className="space-y-2">
        {(() => {
          const parts = [
            user.isRoot && !m.isDeveloper && !m.isObserver && user.team.name,
            m.isDeveloper && "Developer account · not on the team or the roster",
            m.isObserver && "Observer account · read-only, on no team or roster",
            // Linked profiles: the same person on another team, with their own profile there.
            user.isLead && m.otherTeams.length > 0 && `also on ${m.otherTeams.join(" and ")}`,
          ].filter(Boolean);
          return parts.length > 0 && <p className="text-sm text-muted">{parts.join(" · ")}</p>;
        })()}
        <h1 className="font-display text-4xl font-semibold">{m.name}</h1>
        <div className="flex flex-wrap gap-2 text-sm">
          {ministry && <span className="rounded-full border border-border bg-surface px-3 py-1 font-medium">{ministry}</span>}
          {m.gender && <span className="rounded-full border border-border bg-surface px-3 py-1">{GENDER_LABEL[m.gender]}</span>}
          {user.isLead && m.birthday && <span className="rounded-full border border-border bg-surface px-3 py-1">🎂 {birthdayLabel(m.birthday)}</span>}
          {m.serves !== "both" && <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-amber-900">{SERVES_LABEL[m.serves]}</span>}
          {/* Orange: rostered for it. Plain: plays it, but the roster generator leaves them off it. */}
          {m.instruments.map((i) => {
            const rostered = !user.team.config.memberFields.rules || !m.noRosterRoles.includes(i);
            return (
              <span
                key={i}
                title={rostered ? undefined : "Can play this, but not rostered for it"}
                className={`rounded-full px-3 py-1 ${rostered ? "bg-accent/10 text-accent" : "bg-background"}`}
              >
                {INSTRUMENT_LABEL[i] ?? i}
              </span>
            );
          })}
        </div>
      </header>

      {/* Root looking at the observer account: only its email and password (it's on no team, so has no profile here). */}
      {m.isObserver ? (
        <section className="space-y-2 rounded-xl border border-border bg-surface p-4 sm:p-5">
          <h2 className="text-lg font-semibold">Password</h2>
          <p className="text-sm text-muted">{m.email}</p>
          <ResetPasswordButton id={m.id} name={m.name} />
        </section>
      ) : (
      <>
      {!user.isLead && user.can("roster.edit") && <MemberRules member={m} team={user.team} />}

      {user.isLead ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <section className="space-y-4 rounded-xl border border-border bg-surface p-4 sm:p-5">
            {isPlaceholderEmail(m.email) && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                This member has a placeholder email. Replace it with their real one so they can receive emails.
              </p>
            )}
            <MemberForm
              mode="edit"
              teamConfig={user.team.config}
              action={updateMember.bind(null, m.id)}
              defaults={{ name: m.name, email: m.email, instruments: m.instruments, noRosterRoles: m.noRosterRoles, emPercent: m.emPercent, gender: m.gender, birthday: m.birthday, serves: m.serves, isActive: m.isActive, advanced: m.advanced, serving: m.serving }}
              // Delete at the bottom right, in the Save row (it confirms in a popup; for someone on
              // another team too, it only takes them off this team).
              end={canManage && <DeleteMemberButton id={m.id} name={m.name} team={user.team.name} otherTeams={m.otherTeams} />}
            />
          </section>

          <div className="flex flex-col gap-6">
            <section className="space-y-2 rounded-xl border border-border bg-surface p-4 sm:p-5">
              <h2 className="text-lg font-semibold">Permissions</h2>
              <p className="text-sm capitalize text-muted">
                {m.isLead ? "Lead: everything" : m.isDeveloper ? "Developer: everything" : m.groups.length ? `Group: ${m.groups.join(", ")}` : "No permission group"}
              </p>
              {!m.isLead && !m.isDeveloper && (
                <Link href={`/team/permissions?open=${m.id}`} className="text-sm text-accent underline-offset-2 hover:underline">
                  View or change permissions
                </Link>
              )}
            </section>
            {user.can("roster.edit") && <MemberRules member={m} team={user.team} />}
            {canManage && (
              <section className="space-y-3 rounded-xl border border-border bg-surface p-4 sm:p-5">
                <h2 className="text-lg font-semibold">Password</h2>
                <p className="text-sm text-muted">Puts their password back to the team&apos;s default.</p>
                {/* A flex row, so the button doesn't sit on a text line (which adds space below it). */}
                <div className="flex">
                  <ResetPasswordButton id={m.id} name={m.name} />
                </div>
              </section>
            )}
          </div>
        </div>
      ) : (
        <dl className="grid gap-4 rounded-xl border border-border bg-surface p-4 text-sm sm:grid-cols-2 sm:p-5">
          <div>
            <dt className="text-muted">{rolesNoun(user.team.config)}</dt>
            <dd className="mt-0.5 font-medium">{m.instruments.map((i) => INSTRUMENT_LABEL[i] ?? i).join(", ") || "—"}</dd>
          </div>
          <div>
            <dt className="text-muted">Ministry</dt>
            <dd className="mt-0.5 font-medium">{ministry ?? "—"}</dd>
          </div>
        </dl>
      )}
      </>
      )}
    </div>
  );
}

export default function MemberPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<TeamLoader label="Loading the profile" className="py-24" />}>
      <MemberView params={params} />
    </Suspense>
  );
}
