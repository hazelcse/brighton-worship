import type { TeamConfig } from "@/lib/team-config";
import { frequencyExemptions, ruleSentence, rulesAbout } from "@/lib/roster";
import { loadAllRules, loadPeople } from "@/lib/roster-data";
import type { Serves } from "@/lib/team";

/** Admin view: the roster rules that apply to this member specifically (not "everyone" rules). */
export async function MemberRules({
  member,
  team,
}: {
  member: { id: string; name: string; instruments: string[]; emPercent: number | null; serves: Serves };
  /** The signed-in team: its rules and members. */
  team: { id: string; config: TeamConfig };
}) {
  const [all, people] = await Promise.all([loadAllRules(team.id), loadPeople(team)]);
  // Defaults, plus rules of rosters still in use (not archived ones).
  const rules = all.filter((r) => r.rosterId === null || (r.roster && r.roster.status !== "archived"));
  const mine = rulesAbout(member, rules);
  const factor = mine.find((m) => m.reason === "serve-less")?.rule.params;
  const share = factor && factor.template === "fairness" ? factor.reduced?.[member.id] : undefined;

  return (
    <section aria-labelledby="member-rules-title" className="space-y-3 rounded-xl border border-border bg-surface p-4 sm:p-5">
      <h2 id="member-rules-title" className="text-lg font-semibold">
        Roster rules
      </h2>
      {mine.length === 0 ? (
        <p className="text-[13px] text-muted">No rules single out {member.name}. Only the rules for everyone apply.</p>
      ) : (
        // Just the rules, as a plain bulleted list (switched-off ones faded).
        <ul className="list-disc space-y-1.5 pl-5 text-[13px]">
          {mine.map(({ rule, reason }) => (
            <li key={rule.id} className={rule.enabled ? "" : "opacity-60"}>
              {reason === "serve-less"
                ? `${member.name} serves ${(share ?? 1) < 1 ? "less" : "more"} under “Share the load fairly” (share ${share}).`
                : ruleSentence(rule.params, people, frequencyExemptions(rule, rules, people))}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
