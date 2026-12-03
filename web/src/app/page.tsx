import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { formatTime } from "@/lib/roster";
import { morningServiceTonight } from "@/lib/night-owl";
import { TEAM_HOME, getSessionUser } from "@/lib/auth";
import { LoginButton } from "@/components/login-dialog";
import { TeamLanding } from "@/components/team-login";
import { KIND_TITLE, loadTeams, type TeamKind } from "@/lib/teams";

/** Sends already-signed-in users straight to the app. Streams in after the static shell. */
async function RedirectIfSignedIn() {
  const user = await getSessionUser();
  if (!user) return null;
  // Their team's own home (a media team's is /media); root and observers always get /home.
  const home = user.team && !user.isRoot && !user.isObserver ? TEAM_HOME[user.team.kind] : "/home";
  redirect(user.mustChangePassword ? "/change-password" : home);
  return null;
}

/** 12am-5am (Singapore time) before a morning Sunday service: tell them to go to bed. */
async function GoToSleep() {
  await connection(); // depends on the time right now, so never prerendered
  const service = await morningServiceTonight();
  if (!service) return null;
  return (
    <p role="status" className="mt-8 max-w-md text-sm text-muted">
      <span className="mb-1 block text-lg font-semibold text-foreground">What are you doing awake at this hour?</span>
      {service.name} is at {formatTime(service.time)}. Go to sleep!
    </p>
  );
}

/**
 * The whole screen, white and minimal. Left: "Brighton" over the cycling team word (italic),
 * large and left-aligned, with the Log in pill under it. Right: a mic (Worship) or camera (Media)
 * that follows the word. On phones the picture moves above the title.
 */
export default function LandingPage() {
  const login = (
    <div className="mt-10">
      <LoginButton />
    </div>
  );
  const below = (
    <>
      {login}
      <Suspense fallback={null}>
        <GoToSleep />
      </Suspense>
    </>
  );
  return (
    <main className="grid min-h-dvh flex-1 grid-cols-1 content-center items-center gap-12 bg-surface px-6 py-12 text-foreground sm:px-12 lg:grid-cols-[auto_auto] lg:justify-center lg:gap-x-24 lg:px-20 xl:gap-x-32 xl:px-28">
      <Suspense fallback={null}>
        <RedirectIfSignedIn />
      </Suspense>
      <Suspense fallback={<TeamLanding words={["Worship"]}>{login}</TeamLanding>}>
        <TeamTitle>{below}</TeamTitle>
      </Suspense>
    </main>
  );
}

/** Cycles through the kinds of team that exist ("Worship", "Media"). */
async function TeamTitle({ children }: { children: React.ReactNode }) {
  const teams = await loadTeams();
  const kinds = (Object.keys(KIND_TITLE) as TeamKind[]).filter((k) => teams.some((t) => t.kind === k));
  // "Brighton Worship" → "Worship"
  const words = kinds.map((k) => KIND_TITLE[k].replace(/^Brighton\s+/, ""));
  return <TeamLanding words={words.length ? words : ["Worship"]}>{children}</TeamLanding>;
}
