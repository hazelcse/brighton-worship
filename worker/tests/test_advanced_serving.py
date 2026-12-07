"""Advanced config: where someone can serve, per instrument and per service type (Person.serving)."""

from worship_worker.roster_engine import Person, Session, check_assignments, solve

QUARTER = ("2026-10-01", "2026-12-31")


def _sunday(ministry="em", parts=None):
    return Session("sun", "2026-11-15", f"{ministry.upper()} Sunday Service", ministry, 1.0,
                   parts or {"worship leader": 1}, f"{ministry}_sunday")


def _pnp(ministry="em", parts=None):
    return Session("pnp", "2026-11-20", f"{ministry.upper()} PnP", ministry, 0.6,
                   parts or {"worship leader": 1}, f"{ministry}_pnp")


def test_an_instrument_with_pnp_off_is_never_rostered_at_a_pnp():
    # Ann leads worship at Sundays only, but sings at P&Ps; Ben does either.
    ann = Person("ann", "Ann", ["worship leader", "vocalist"], 100, "both",
                 serving={"worship leader": {"sunday": 100}, "vocalist": {"pnp": 100}})
    ben = Person("ben", "Ben", ["worship leader", "vocalist"], 100)
    parts = {"worship leader": 1, "vocalist": 1}
    r = solve([_sunday(parts=parts), _pnp(parts=parts)], [ann, ben], [], QUARTER, time_limit=5)
    at_pnp = {a["member"]: a["role"] for a in r.assignments["pnp"]}
    assert at_pnp == {"ann": "vocalist", "ben": "worship leader"}


def test_a_slider_at_cm_only_keeps_them_off_em_for_that_instrument():
    ann = Person("ann", "Ann", ["keys"], 50, "both", serving={"keys": {"sunday": 0}})
    ben = Person("ben", "Ben", ["keys"], 50)
    r = solve([_sunday("em", {"keys": 1})], [ann, ben], [], QUARTER, time_limit=5)
    assert [a["member"] for a in r.assignments["sun"]] == ["ben"]


def test_an_instrument_not_listed_is_not_rostered():
    ann = Person("ann", "Ann", ["keys"], None, "both", serving={})
    r = solve([_sunday("em", {"keys": 1})], [ann], [], QUARTER, time_limit=5)
    assert r.unfilled


def test_hand_edits_past_the_advanced_settings_are_fine():
    ann = Person("ann", "Ann", ["keys", "bass"], 50, "both",
                 serving={"keys": {"sunday": 0}, "bass": {"sunday": 100}})
    sessions = [_sunday("em", {"keys": 1}), _pnp("em", {"bass": 1})]
    issues, _ = check_assignments(sessions, [ann], {
        "sun": [{"member": "ann", "role": "keys", "also": []}],  # keys at CM only
        "pnp": [{"member": "ann", "role": "bass", "also": []}],  # bass not at P&Ps
    })
    assert issues == []


def test_hand_edit_past_the_em_cm_share_is_fine():
    ann = Person("ann", "Ann", ["keys"], 0)  # CM only
    issues, _ = check_assignments([_sunday("em", {"keys": 1})], [ann], {"sun": [{"member": "ann", "role": "keys", "also": []}]})
    assert issues == []


def test_hand_edits_only_flag_parts_they_cant_play():
    # Ann plays keys and guitar but is only rostered for keys, and only at Sundays.
    ann = Person("ann", "Ann", ["keys"], None, "sunday", plays=["keys", "acoustic guitar"])
    sessions = [_sunday("em", {"acoustic guitar": 1}), _pnp("em", {"bass": 1})]
    issues, _ = check_assignments(sessions, [ann], {
        "sun": [{"member": "ann", "role": "acoustic guitar", "also": []}],
        "pnp": [{"member": "ann", "role": "bass", "also": []}],
    })
    assert [(i["session"], i["kind"]) for i in issues] == [("pnp", "skill")]


def test_advanced_hand_edit_of_an_instrument_not_rostered_is_fine():
    ann = Person("ann", "Ann", ["keys"], None, "both", serving={}, plays=["keys"])
    issues, _ = check_assignments([_pnp("cm", {"keys": 1})], [ann], {"pnp": [{"member": "ann", "role": "keys", "also": []}]})
    assert issues == []


def test_each_slider_is_balanced_on_its_own():
    # Ann plays keys only at EM Sundays (100) and bass at EM or CM (50/50): her bass turns split.
    sessions = []
    for i, day in enumerate(["2026-10-04", "2026-10-11", "2026-10-18", "2026-10-25"]):
        for ministry in ("em", "cm"):
            sessions.append(Session(f"{ministry}{i}", day, f"{ministry} Sunday", ministry, 1.0, {"bass": 1}, f"{ministry}_sunday"))
    ann = Person("ann", "Ann", ["bass"], 50, "both", serving={"bass": {"sunday": 50}})
    ben = Person("ben", "Ben", ["bass"], 50)
    r = solve(sessions, [ann, ben], [], QUARTER, time_limit=10)
    mine = [sid for sid, lst in r.assignments.items() if any(a["member"] == "ann" for a in lst)]
    em = sum(1 for sid in mine if sid.startswith("em"))
    assert mine and abs(2 * em - len(mine)) <= 1
