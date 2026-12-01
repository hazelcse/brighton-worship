import io

import pytest
from docx import Document
from docx.shared import Pt

from worship_worker.scanner import scan_docx
from worship_worker.transpose import transpose_docx


def house(title="A Made Up Song (A)", info="78 BPM | 6/8 | Some Artist | https://youtu.be/abcdefghijk",
          grid=("Intro:", "|| D | A/C# | Bm | E ||", "Verse/Chorus:", "| D | E | D | E (E7) ||"),
          sequence=(), details=("Theme: Praise", "Original Key: B (Male)"), small=()) -> bytes:
    d = Document()
    for text, size in [(title, 16), (info, 11), ("Verse 1:", 13), ("A made up line", 12), ("Chorus:", 13),
                       ("Another made up line", 12), *[(s, 11) for s in small]]:
        d.add_paragraph().add_run(text).font.size = Pt(size)
    t = d.add_table(2, 2)
    t.cell(0, 0).text = "\n".join(["Sequence", *sequence])
    t.cell(0, 1).text = "\n".join(grid)
    t.cell(1, 0).merge(t.cell(1, 1)).text = "\n".join(details)
    out = io.BytesIO()
    d.save(out)
    return out.getvalue()


@pytest.fixture(autouse=True)
def new(monkeypatch):
    monkeypatch.setenv("SHEET_READER", "new")
    monkeypatch.setenv("TRANSPOSER_ENGINE", "new")


def test_every_field_is_read_from_its_place():
    r = scan_docx(house(small=["Keys: play softly"]))
    assert (r.title, r.key_display, r.bpm, r.time_signature) == ("A Made Up Song", "A", 78, "6/8")
    assert (r.artist, r.original_key) == ("Some Artist", "B (Male)")
    assert r.sections == ["Intro", "Verse 1", "Chorus"]
    assert r.lyrics == "A made up line\nAnother made up line"  # no headings, details or small print
    assert r.youtube_links == ["https://youtu.be/abcdefghijk"] and not r.issues


def test_an_empty_sequence_column_is_no_sequence():
    """The old scanner ran on into the grid and saved "Intro" as the song's sequence."""
    assert scan_docx(house()).sequence == []


@pytest.mark.parametrize("lines", [["Intro", "Chorus x2"], ["Intro", "Chorus (2x)"], ["Intro > Chorus > Chorus"],
                                   ["Intro – Chorus –", "Chorus"]])
def test_sequence(lines):
    assert scan_docx(house(sequence=lines)).sequence == ["Intro", "Chorus", "Chorus"]


def test_a_song_that_changes_key():
    assert scan_docx(house("Song (F)", "Key: F - G | 64 BPM")).key_display == "F→G"


def test_a_second_copy_in_another_key():
    grid = ("Verse:", "| A | D | E | A |", "D Major", "Verse:", "| D | G | A | D |")
    assert scan_docx(house(grid=grid)).alternate_keys == ["D"]


def test_another_layout_is_flagged_not_trusted():
    d = Document()
    for line in ("Old Song (G)", "Verse:", "| G | C | D | G |"):
        d.add_paragraph(line)
    out = io.BytesIO()
    d.save(out)
    assert "not_house_format" in [i.code for i in scan_docx(out.getvalue()).issues]


def test_transposing_starts_from_the_key_in_the_title():
    """These chords lean to another key; guessing it gave a sheet titled G with chords in another key."""
    out, rep = transpose_docx(house(), target_key="G")
    assert (rep.from_key, rep.semitones, rep.chords_changed) == ("A", -2, 9)
    r = scan_docx(out)
    assert r.key_display == "G" and r.original_key == "B (Male)"
    assert "| C | D | C | D (D7) ||" in Document(io.BytesIO(out)).tables[0].cell(0, 1).text


def test_a_confirmed_key_still_wins():
    out, rep = transpose_docx(house(), target_key="G", from_key="D")
    assert rep.from_key == "D" and any("confirmed key" in w for w in rep.warnings)
