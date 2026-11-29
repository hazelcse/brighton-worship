"""Youth Worship's adult mentor: a part of its own, never also singing, playing or BL/TB that session."""

from datetime import date, timedelta

from worship_worker.roster_engine import Person, Rule, Session, solve

QUARTER = ("2026-10-01", "2026-12-31")
BAND = {"worship leader": 1, "vocalist": 1, "acoustic guitar": 1, "band leader": 1, "adult mentor": 1}


def test_mentor_is_rostered_and_does_nothing_else_that_day():
    sessions = [Session(f"s{i}", f"2026-11-{7 + 7 * i:02d}", "Saturday Service", "any", 1.0, BAND, "saturday") for i in range(3)]
    people = [
        # Mentors who also sing and play: on a day they mentor they do nothing else.
        Person("m1", "M1", ["adult mentor", "worship leader", "acoustic guitar", "band leader"], None),
        Person("m2", "M2", ["adult mentor", "vocalist", "acoustic guitar", "band leader"], None),
        Person("wl", "WL", ["worship leader"], None),
        Person("v", "V", ["vocalist"], None),
        Person("ag", "AG", ["acoustic guitar", "band leader"], None),
    ]
    r = solve(sessions, people, [], QUARTER, time_limit=10)
    assert not r.unfilled
    for s in sessions:
        rows = r.assignments[s.id]
        mentors = [x for x in rows if x["role"] == "adult mentor"]
        assert len(mentors) == 1
        mentor = mentors[0]
        assert not mentor["also"]  # not BL/TB
        assert sum(1 for x in rows if x["member"] == mentor["member"]) == 1  # no other part that day


def test_mentoring_is_not_load():
    """A mentor who also leads worship gets as many WL turns as a WL who doesn't mentor: mentoring
    isn't counted in their load. Mentor turns are shared among the mentors on their own."""
    band = {"worship leader": 1, "adult mentor": 1}
    sessions = [Session(f"s{i}", (date(2026, 10, 3) + timedelta(weeks=i)).isoformat(), "Saturday Service", "any", 1.0, band, "saturday") for i in range(6)]
    people = [
        Person("both", "Both", ["worship leader", "adult mentor"], None),
        Person("wl", "WL", ["worship leader"], None),
        Person("m", "M", ["adult mentor"], None),
    ]
    r = solve(sessions, people, [], QUARTER, time_limit=10)
    assert not r.unfilled
    rows = [x for s in sessions for x in r.assignments[s.id]]
    wl = [x["member"] for x in rows if x["role"] == "worship leader"]
    mentor = [x["member"] for x in rows if x["role"] == "adult mentor"]
    assert wl.count("both") == 3 and wl.count("wl") == 3
    assert mentor.count("both") == 3 and mentor.count("m") == 3
    load = {x["member"]: x for x in r.loads}
    assert load["both"]["services"] == 3  # mentoring isn't in the load


def test_kept_apart_ignores_mentoring():
    """Two people who should never serve together can still be there the same day when one of them
    only mentors: one leads worship while the other mentors."""
    band = {"worship leader": 1, "adult mentor": 1}
    sessions = [Session("s0", "2026-10-03", "Saturday Service", "any", 1.0, band, "saturday")]
    people = [Person("a", "A", ["worship leader"], None), Person("b", "B", ["adult mentor"], None)]
    apart = Rule("r", True, 1.0, "pair", {"a": "a", "b": "b", "polarity": "should_not"})
    r = solve(sessions, people, [apart], QUARTER, time_limit=10)
    assert not r.unfilled and not r.hard_broken
