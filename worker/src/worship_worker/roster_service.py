"""Load a roster from the database, run the engine, and save the result.

generate  optimise a draft, replace its assignments, and keep a snapshot of what was generated
evaluate  check the draft's current (possibly hand-edited) assignments for hard problems (no
          scoring) and save them in rosters.check
"""

from __future__ import annotations

from dataclasses import asdict
from datetime import UTC, date, datetime, timedelta

from supabase import Client

from .roster_engine import OTHER_ROLES, RULE_UNIT, Person, Rule, Session, check_assignments, solve

SCORE_WARN_POINTS = 1.0  # warn when hand edits cost this much (1 point = one miss of a weight-1 soft rule)
PART_WARN_PCT = 10  # ... or one part of it (fairness, spacing, EM/CM split)
SOFT_KINDS = ("soft_rule", "fairness", "split", "spacing", "variety")


def _member_fields(db: Client, team_id: str) -> tuple[bool, bool, bool]:
    """Whether the team uses each person's EM/CM share, "serves at" and personal rule
    (teams.config.memberFields; see web/src/lib/team-config.ts). They're on each member's team
    profile (team_members); a team that doesn't use one ignores whatever is saved there.
    Missing config: all used."""
    team = db.table("teams").select("config").eq("id", team_id).single().execute().data or {}
    fields = (team.get("config") or {}).get("memberFields") or {}
    return bool(fields.get("ministry", True)), bool(fields.get("serves", True)), bool(fields.get("rules", True))


DEFAULT_RULE_FIELDS = ("id", "hard", "weight", "enabled", "permanent", "template", "params", "created_at")


def _default_rules(db: Client, team_id: str) -> list[dict]:
    """The team's default rules as they are now (switched-off ones too), as kept in rosters.default_rules."""
    rows = (db.table("roster_rules").select(", ".join(DEFAULT_RULE_FIELDS)).eq("team_id", team_id)
            .is_("roster_id", "null").order("permanent", desc=True).order("created_at").execute().data)
    return [{k: r[k] for k in DEFAULT_RULE_FIELDS} for r in rows]


def _load(db: Client, roster_id: str, live_defaults: bool = False, with_inactive: bool = False):
    """live_defaults: use the team's default rules as they are now (generating) rather than the
    copy the roster kept when it was generated (checking), so later changes to the defaults don't
    reach rosters already generated. A roster without a copy uses the current defaults.
    with_inactive: include inactive members too (checking a roster they're already on: they stay
    in their places). Generating leaves them out, so they're never put on a new roster."""
    roster = db.table("rosters").select("*").eq("id", roster_id).single().execute().data
    sess_rows = (db.table("roster_sessions").select("*").eq("roster_id", roster_id)
                 .eq("cancelled", False).order("date").execute().data)
    sessions = [
        Session(s["id"], s["date"], s["name"], s["ministry"], float(s["weight"]),
                {k: int(v) for k, v in (s["composition"] or {}).items() if int(v) > 0},
                s.get("kind") or "custom", s.get("rehearsal_date"))
        for s in sess_rows
    ]
    team_id = roster["team_id"]
    use_ministry, use_serves, use_rules = _member_fields(db, team_id)
    # Absences are personal: one absence counts for every team they're on.
    # From the earliest rehearsal, which can be before the quarter starts.
    absent = _absent_dates(db, min([roster["starts_on"], *(s.rehearsal for s in sessions if s.rehearsal)]), roster["ends_on"])
    # Each member's profile on this team (what they play here, EM/CM, serves at, personal rule).
    team_profiles = {r["user_id"]: r for r in db.table("team_members")
                     .select("user_id, instruments, no_roster_roles, em_percent, serves, advanced, advanced_serving")
                     .eq("team_id", team_id).execute().data}
    elsewhere = _serving_elsewhere(db, team_id, roster["starts_on"], roster["ends_on"])
    kept = roster.get("default_rules")
    defaults = _default_rules(db, team_id) if live_defaults or kept is None else kept
    roster["default_rules"] = defaults
    own = (db.table("roster_rules").select("*").eq("team_id", team_id).eq("roster_id", roster_id)
           .order("created_at").execute().data)
    rules = [
        Rule(r["id"], r["hard"], float(r["weight"]), r["template"], r["params"])
        # this team's defaults (roster_id null) plus this roster's own rules
        for r in [*defaults, *own]
        if r["enabled"]
    ]
    before = _served_before(db, team_id, roster["starts_on"], _lookback_weeks(rules))
    people = [
        # A personal rule can keep someone off parts they play: the generator treats those as not theirs.
        Person(p["id"], p["full_name"] or p["email"],
               [i for i in (t["instruments"] or []) if i not in (t.get("no_roster_roles") or [] if use_rules else [])],
               t["em_percent"] if use_ministry else None,
               (t.get("serves") or "both") if use_serves else "both",
               absent.get(p["id"], set()), p.get("gender"), elsewhere.get(p["id"], {}), before.get(p["id"], []),
               _advanced_serving(t, use_ministry, use_serves), list(t["instruments"] or []))
        # only this team's members; developer accounts are never rostered
        for p in (_team_people(db, list(team_profiles), with_inactive) if team_profiles else [])
        for t in [team_profiles[p["id"]]]
    ]
    return roster, sessions, people, rules


def _team_people(db: Client, ids: list[str], with_inactive: bool) -> list[dict]:
    q = db.table("profiles").select("id, full_name, email, gender").in_("id", ids).eq("is_developer", False)
    if not with_inactive:
        q = q.eq("is_active", True)
    return q.execute().data


def _advanced_serving(t: dict, use_ministry: bool, use_serves: bool) -> dict[str, dict[str, int | None]] | None:
    """A member's advanced config (team_members.advanced_serving, see web/src/lib/advanced-serving.ts)
    when it's on and the team uses EM/CM or "serves at", else None. A team without EM/CM ignores the
    sliders; one without "serves at" lets an instrument serve both types if either is on."""
    raw = t.get("advanced_serving")
    if not t.get("advanced") or not isinstance(raw, dict) or not (use_ministry or use_serves):
        return None
    out: dict[str, dict[str, int | None]] = {}
    for role, opts in raw.items():
        opts = opts if isinstance(opts, dict) else {}
        clean = {k: (int(v) if isinstance(v, (int, float)) and use_ministry else None)
                 for k, v in opts.items() if k in ("sunday", "pnp")}
        if not use_serves and clean:
            share = next(iter(clean.values()))
            clean = {"sunday": share, "pnp": share}
        out[role] = clean
    return out


def _lookback_weeks(rules: list[Rule]) -> int:
    """How many weeks before the quarter matter: the longest "N weeks between services" rule (its
    run is N + 2 weeks at most), and at least the spacing preference's 3 weeks."""
    longest = max((int(r.params.get("weeks", 0)) for r in rules if r.template == "break"), default=0)
    return max(4, longest + 3)


def _served_before(db: Client, team_id: str, starts_on: str, weeks: int) -> dict[str, list[str]]:
    """Member id -> the dates they served on this team's previous published roster in the `weeks`
    weeks before starts_on (whole weeks from Monday). Break and spacing rules count them; adult
    mentor doesn't count (roster_engine.OTHER_ROLES)."""
    q_start = date.fromisoformat(starts_on)
    since = (q_start - timedelta(days=q_start.weekday()) - timedelta(weeks=weeks)).isoformat()
    prev = (db.table("rosters").select("id").eq("team_id", team_id).eq("status", "published")
            .lt("starts_on", starts_on).gte("ends_on", since).execute().data)
    if not prev:
        return {}
    sess = (db.table("roster_sessions").select("id, date").in_("roster_id", [r["id"] for r in prev])
            .eq("cancelled", False).gte("date", since).lt("date", starts_on).execute().data)
    if not sess:
        return {}
    date_of = {s["id"]: s["date"] for s in sess}
    out: dict[str, set[str]] = {}
    ids = list(date_of)
    for i in range(0, len(ids), 200):
        for a in (db.table("roster_assignments").select("member_id, session_id").in_("session_id", ids[i:i + 200])
                  .not_.in_("role", OTHER_ROLES).execute().data):
            out.setdefault(a["member_id"], set()).add(date_of[a["session_id"]])
    return {k: sorted(v) for k, v in out.items()}


def _serving_elsewhere(db: Client, team_id: str, starts_on: str, ends_on: str) -> dict[str, dict[str, str]]:
    """Member id -> {date: team name} for the days they serve on another team's published roster."""
    others = (db.table("rosters").select("id, teams(name)").neq("team_id", team_id).eq("status", "published")
              .lte("starts_on", ends_on).gte("ends_on", starts_on).execute().data)
    if not others:
        return {}
    team_of = {r["id"]: (r.get("teams") or {}).get("name") or "another team" for r in others}
    sess = (db.table("roster_sessions").select("id, date, roster_id").in_("roster_id", list(team_of))
            .eq("cancelled", False).gte("date", starts_on).lte("date", ends_on).execute().data)
    if not sess:
        return {}
    by_id = {s["id"]: s for s in sess}
    out: dict[str, dict[str, str]] = {}
    ids = list(by_id)
    for i in range(0, len(ids), 200):
        for a in db.table("roster_assignments").select("member_id, session_id").in_("session_id", ids[i:i + 200]).execute().data:
            s = by_id[a["session_id"]]
            out.setdefault(a["member_id"], {})[s["date"]] = team_of[s["roster_id"]]
    return out


def _absent_dates(db: Client, starts_on: str, ends_on: str) -> dict[str, set[str]]:
    """Member id -> every date from starts_on to ends_on they've marked themselves absent."""
    q_start, q_end = date.fromisoformat(starts_on), date.fromisoformat(ends_on)
    out: dict[str, set[str]] = {}
    rows = (db.table("absences").select("member_id, starts_on, ends_on")
            .lte("starts_on", ends_on).gte("ends_on", starts_on).execute().data)
    for r in rows:
        day = max(date.fromisoformat(r["starts_on"]), q_start)
        last = min(date.fromisoformat(r["ends_on"]), q_end)
        while day <= last:
            out.setdefault(r["member_id"], set()).add(day.isoformat())
            day += timedelta(days=1)
    return out


def _current_assignments(db: Client, session_ids: list[str]) -> list[dict]:
    if not session_ids:
        return []
    return (db.table("roster_assignments").select("session_id, member_id, role, also_roles")
            .in_("session_id", session_ids).execute().data)


def _key(rows: list[dict]) -> set[tuple]:
    return {(r["session_id"], r["member_id"], r["role"], tuple(sorted(r.get("also_roles") or []))) for r in rows}


def generate(db: Client, roster_id: str, time_limit: float = 30.0) -> dict:
    roster, sessions, people, rules = _load(db, roster_id, live_defaults=True)
    if roster["status"] != "draft":
        raise ValueError("Only draft rosters can be generated.")
    if not sessions:
        raise ValueError("There are no sessions to roster.")

    res = solve(sessions, people, rules, (roster["starts_on"], roster["ends_on"]), time_limit)
    if res.status == "no_solution":
        raise RuntimeError("The optimiser couldn't find any roster in time. Try again, or remove some rules.")

    # Replace this draft's assignments.
    ids = [s.id for s in sessions] + [s["id"] for s in db.table("roster_sessions").select("id").eq("roster_id", roster_id).eq("cancelled", True).execute().data]
    db.table("roster_assignments").delete().in_("session_id", ids).execute()
    rows = [
        {"session_id": sid, "member_id": a["member"], "role": a["role"], "also_roles": a["also"]}
        for sid, lst in res.assignments.items()
        for a in lst
    ]
    for i in range(0, len(rows), 500):
        db.table("roster_assignments").insert(rows[i:i + 500]).execute()

    result = asdict(res)
    result.pop("assignments")
    now = datetime.now(UTC).isoformat()
    db.table("rosters").update({
        "result": result,
        "generated_assignments": rows,  # for "reset to generated" and to spot hand edits
        "default_rules": roster["default_rules"],  # later changes to the defaults leave this roster alone
        "check": None,
        "generated_at": now,
        "updated_at": now,
    }).eq("id", roster_id).execute()
    return {"status": res.status, "unfilled": len(res.unfilled), "hard_broken": len(res.hard_broken),
            "assigned": len(rows), "seconds": res.solve_seconds}


def _soft_score(objective: dict) -> int:
    return sum(int(objective.get(k, 0)) for k in SOFT_KINDS)


def _pct(was: float, now: float) -> int:
    return round(100 * (now - was) / was) if was else (100 if now else 0)


def evaluate(db: Client, roster_id: str, full: bool = False) -> dict | None:
    """Check the current (hand-edited) assignments for hard problems only; save and return
    rosters.check (None when nothing was edited, unless `full`: then the problems are always
    checked, since the stored generation result no longer describes a republished roster).

    No scoring: soft rules, fairness, spacing, EM/CM split and variety aren't worked out again after
    an edit (that took two full solves per edit). The side panels keep the generated roster's soft
    results; the hard ones (unfilled places, broken hard rules) and the loads are the edited roster's."""
    roster, sessions, people, rules = _load(db, roster_id, with_inactive=True)
    current = _current_assignments(db, [s.id for s in sessions])
    generated = roster.get("generated_assignments") or []
    active = {s.id for s in sessions}
    changed = _key([r for r in generated if r["session_id"] in active]) ^ _key(current)
    if not changed and not full:
        db.table("rosters").update({"check": None}).eq("id", roster_id).execute()
        return None
    edited_cells = sorted({f"{k[0]}|{k[2]}" for k in changed})

    fixed: dict[str, list[dict]] = {}
    for r in current:
        fixed.setdefault(r["session_id"], []).append({"member": r["member_id"], "role": r["role"], "also": r.get("also_roles") or []})
    issues, clean = check_assignments(sessions, people, fixed)
    quarter = (roster["starts_on"], roster["ends_on"])
    res = solve(sessions, people, rules, quarter, 10.0, fixed=clean, hard_only=True)

    hard = list(issues)
    hard += [{"kind": "unfilled", "session": u["session"], "role": u["role"], "count": u["missing"], "member": None} for u in res.unfilled]
    hard += [{"kind": "hard_rule", "rule": h["rule"], "count": h["violations"]} for h in res.hard_broken]

    # This check's hard results and loads; the soft results (rule misses, scores, spacing, variety)
    # stay as generated, since they aren't worked out again.
    result = asdict(res)
    result.pop("assignments")
    gen = roster.get("result") or {}
    for k in ("soft", "objective", "spacing", "variety", "weights"):
        if k in gen:
            result[k] = gen[k]
    check = {
        "checked_at": datetime.now(UTC).isoformat(),
        "edited_cells": edited_cells,
        "hard": hard,
        "soft": [],
        "score": {"generated": 0, "edited": 0, "change_pct": 0, "change_points": 0},
        "result": result,
    }
    db.table("rosters").update({"check": check, "updated_at": check["checked_at"]}).eq("id", roster_id).execute()
    return check
