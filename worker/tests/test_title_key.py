import pytest

from worship_worker.ingest import title_key


def test_brackets_tell_songs_apart():
    assert title_key("Forever") != title_key("Forever (Sing Praise)")
    assert title_key("I Believe (Phil Wickham)") != title_key("I Believe (Charity Gayle)")


@pytest.mark.parametrize("title", ["Abide (E)", "Abide (E-F#)", "Abide (Key: G-A)", "ABIDE (Em)", "Abide"])
def test_a_key_in_brackets_is_ignored(title):
    assert title_key(title) == "abide"
