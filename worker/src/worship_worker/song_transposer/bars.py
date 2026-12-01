"""Turning a chord sequence into a bar grid.

This is the one genuinely lossy step in the whole project, and it is worth being
precise about why. A chords-above-lyrics sheet records *order* and *roughly where
a change falls against a syllable*. A bar grid records *duration*. Duration is
strictly more information, and it is not in the source, so it cannot be recovered
-- only guessed.

The guess made here is the plainest one available: one chord per bar, four bars
to a row. That is right often enough to be a useful starting point and wrong
often enough that the result must be presented as a draft, never as a finished
chart. Where the source *stated* a grid, it is used verbatim and nothing here
runs at all.

Pure module: strings in, strings out, no Word.
"""

from __future__ import annotations

import re

from . import grid
from .chords import is_chord

# Four bars to a row, measured from the corpus: of 202 bar-grid lines across the
# 19 charts, 103 split into five tab-delimited segments -- four bars and a
# closing barline -- more than the next two groupings combined.
BARS_PER_ROW = 4

# A space of Times New Roman Bold 11pt, in twips (1/1440in): the chart's unit of
# width. The grid is set with single spaces around each barline and between
# chords, so a row is only as long as its chords, and the box around the grid
# is only as wide as its widest row (builder.GRID_COLUMN_WIDTH is the most it
# may be). Rows used to be padded to tab stops so their barlines lined up in
# columns; the team preferred the narrower box and more room for the lyrics
# (2026-11-20).
SPACE_TWIPS = 55.0

REPEAT = "~"


def collapse_repeats(symbols: list[str]) -> list[str]:
    """Replace a chord repeated from the previous bar with the repeat mark.

    This is how the charts are actually written -- "|  D  |  ~  |" rather than
    "|  D  |  D  |" -- and it is what makes a held chord visible at a glance.
    """
    out: list[str] = []
    for symbol in symbols:
        previous = next((s for s in reversed(out) if s != REPEAT), None)
        out.append(REPEAT if symbol == previous and out else symbol)
    return out


def rows(bars: list[str], per_row: int = BARS_PER_ROW) -> list[list[str]]:
    """Group bars into rows, keeping a short final row rather than padding it."""
    return [bars[i : i + per_row] for i in range(0, len(bars), per_row)]


# What a row says *after* its final barline: how many times to play it, or what
# to do next. 154 of the corpus's 1838 grid lines carry one -- "x4", "(x3)",
# "(going Verse)", "[repeat for pre-chorus 2]", "...". A grid is split on its
# barlines, so this text arrives looking like one more bar, and rendering it as
# one invents a bar the song does not have.
_REPEAT_COUNT_ONLY = re.compile(r"^\(?\s*[xX]\s*\d+\s*\)?$")


def is_trailing_note(bar: str) -> bool:
    """Whether a row's final piece is an annotation rather than a bar.

    Positive shapes only, so the things that legitimately make a bar on their own
    keep doing so: a held bar ("~"), a time signature, a bar left unclosed at the
    end of a row ("| G | D"). What is left is an instruction -- which
    `strip_asides` reduces to nothing, being exactly what it is for -- or a
    repeat count.
    """
    text = bar.strip()
    if not text:
        return False
    return not grid.strip_asides(text).strip() or bool(_REPEAT_COUNT_ONLY.match(text))


# What a chart writes before a row's opening barline -- an ending ("1. | Bm |"),
# a time signature ("2/4 | A |"), a label ("(A) || D |") -- travels as the row's
# first item, marked with this character so it is never mistaken for a bar: a
# bar of "2/4" on its own is a real thing. A control character nobody types, and
# never printed: `render_row` writes the lead before the barline, unmarked.
LEAD_MARK = "\x1f"


def lead(text: str) -> str:
    """A row's lead item, ready to go first in its list of bars."""
    return LEAD_MARK + text


def render_row(bars: list[str], first: bool = False, last: bool = False) -> str:
    """Render one row of bars as a chart line: "||: D | Em7 | G D - - :||".

    One space either side of each barline and between chords, nothing else: no
    tabs, no padding. A chord that gets longer in another key simply makes the
    row longer, and the box is sized for the longest key it can be in.
    """
    opening = "||" if first else "|"
    closing = "||" if last else "|"

    bars = list(bars)
    if bars and bars[0].startswith(LEAD_MARK):
        text = bars.pop(0)[len(LEAD_MARK):].strip()
        line = render_row(bars, first, last) if bars else ""
        return f"{text} {line}".rstrip()
    # "|| E7  | A7  ||  x4" -- the count belongs after the closing barline, not
    # in a bar of its own. Taken off first, so the repeat sign below still reads
    # the real last bar.
    note = bars.pop().strip() if len(bars) > 1 and is_trailing_note(bars[-1]) else ""

    # A stated grid's repeat signs -- "||:  Dm  |  ...  |  Am  :||" -- arrive
    # as a colon on the edge of the first and last bars, since the bars are what
    # the grid is made of. They belong on the barlines, so they go back there.
    if bars[0].startswith(":"):
        opening += ":"
        bars[0] = bars[0][1:].strip() or REPEAT
    if bars[-1].endswith(":"):
        closing = ":" + closing
        bars[-1] = bars[-1][:-1].strip() or REPEAT

    parts = [f"{opening} {bars[0]}"] + [f"| {bar}" for bar in bars[1:]]
    parts.append(f"{closing} {note}" if note else closing)
    return " ".join(parts)


def line_width(line: str) -> float:
    """How wide a rendered row is, in twips, set in the grid's font."""
    return grid.width_in_spaces(line, grid._SPACE_WIDTHS) * SPACE_TWIPS


# A rendered row: its opening barline, bars between "|"s, its closing barline and
# any note after it ("||: D | G :|| (x4)"). The bars are what is split on.
_ROW = re.compile(r"^(\|\|?:?) (.+) (:?\|\|?)(?: ([^|]+))?$")


def split_wide_line(line: str, room: float) -> list[str]:
    """A rendered row wider than `room` twips, halved at a barline until each
    part fits.

    A box is sized for the longest key a chart can be in, so this is a safety
    net: a row that still does not fit (a long chord name, a very full row) is
    split rather than left to wrap mid-bar. Lines that are not a plain row -- a
    label before the barline, a note -- are left alone.
    """
    if line_width(line) <= room:
        return [line]
    match = _ROW.match(line)
    if not match:
        return [line]
    opening, body, closing, note = match.groups()
    chords = body.split(" | ")
    if len(chords) < 2:
        return [line]
    half = -(-len(chords) // 2)
    first = f"{opening} {' | '.join(chords[:half])} |"
    second = f"| {' | '.join(chords[half:])} {closing}" + (f" {note}" if note else "")
    parts = split_wide_line(first, room) + split_wide_line(second, room)
    # A half that is mostly words ("| * For interlude | G |") is no longer a chord
    # line to the transposer, and a row it skips plays in the old key the next
    # time the chart is moved. A wrapped row is only untidy; leave it whole.
    if grid.is_chord_line(line) and not all(grid.is_chord_line(part) for part in parts):
        return [line]
    return parts


# "V1." / "V2*." and any label longer than a count or an ending ("Bridge (2x) +",
# "(Pre-Chorus 1)"); a starred note led into its bars ("* For interlude") stays with them.
_OWN_LINE_LEAD = re.compile(r"^(?:V\d+\*?\.|[^*].{8,})$")


def grid_for(symbols: list[str], stated: list[list[str]] | None = None) -> list[str]:
    """The bar grid for one section: its stated grid, or an inferred draft.

    A stated grid keeps the rows the contributor wrote, because where they chose
    to break a line is itself musical phrasing. An inferred grid has no phrasing
    to preserve, so it falls back to the house four-to-a-row.

    Returns rendered chart lines, ready to become paragraphs.
    """
    if stated is not None:
        grouped = [[b for b in row if b] for row in stated]
    else:
        grouped = rows([b for b in collapse_repeats(symbols) if b])

    grouped = [row for row in grouped if row]
    if not grouped:
        return []

    out: list[str] = []
    for i, row in enumerate(grouped):
        first, last = i == 0, i == len(grouped) - 1
        # "V1." / "V2*." tell the band what to play going back to a verse: a label
        # of its own, with the bars under it, so a full row never wraps behind it.
        if row[0].startswith(LEAD_MARK) and _OWN_LINE_LEAD.match(row[0][len(LEAD_MARK):].strip()) \
                and len(row) > 1:
            out.append(row[0][len(LEAD_MARK):].strip())
            row = row[1:]
        # A note after the closing barline that is longer than a count ("(x2)",
        # "x4") -- "(going to Chorus 2)" -- is a line of its own, so it cannot push a
        # full row past the box.
        note = ""
        if len(row) > 1 and is_trailing_note(row[-1]) and len(row[-1].strip()) > 8 \
                and not row[-1].startswith(LEAD_MARK):
            note = row[-1].strip()
            row = row[:-1]
        out.append(render_row(row, first=first, last=last))
        if note:
            out.append(note)
    return out


def is_inferred(stated: list[list[str]] | None) -> bool:
    """Whether a section's grid is a guess, and so needs checking by ear."""
    return stated is None


# --- beat marks -----------------------------------------------------------------
#
# The house format writes one chord or dash per beat (docs/HOUSE-FORMAT.md). The
# team's charts write beats other ways, told apart by how they are typed:
#   - stuck to the chord, by the legend on 爱中相遇: "\ means 2 counts and \\
#     means 1 count" -- "C\ Bb/C\\ C7\\" is 2 + 1 + 1. One Chinese chart writes
#     these as spaced "/" and "//";
#   - spaced, one beat each, as the English charts do: "D \ \ A/C#" is 3 + 1, and
#     "Bb / / Bb" is 3 + 1.

_MARKED = re.compile(r"^(?P<chord>.*[^\\])(?P<marks>\\{1,3})$")
# Three in a row are 2 + 1: "F\\\ C/E" is F for three counts, then C/E for one,
# which fills the 4/4 bar the chart writes it in (Though A Thousand Fall).
_LEGEND_COUNTS = {"\\": 2, "\\\\": 1, "\\\\\\": 3, "/": 2, "//": 1}
# A chord written flush against a barline ("|Bb\\ Adim7\\ Gm\\\\|") is a word
# with the barline in it until a space is put between them.
_GLUED_BEFORE = re.compile(r"(?<=[^\s|\u2016:])(?=[|\u2016])")
_GLUED_AFTER = re.compile(r"(?<=[|\u2016])(?=[^\s|\u2016:])")
_BARLINE = re.compile(r"[|‖]")
_HELD = re.compile(r"^(.*[^~])(~+)$")
# The legend explains marks a rebuilt chart no longer has, so readers leave it out.
BEAT_LEGEND = re.compile(r"\\\s*means\s*\d+\s*counts?", re.IGNORECASE)


def marks_to_dashes(line: str, lone_slash_is_beat: bool = False) -> str:
    """Beat marks rewritten as house dashes, one per beat, keeping every count.

    "C\\ Bb/C\\\\ C7\\\\" becomes "C - Bb/C C7", "D \\ \\ A/C#" becomes
    "D - - A/C#". Written flush, a chord and its marks are one word the
    transposer does not recognise, so the whole line was left in the old key.

    A spaced "/" counts by the legend on a line that also uses "//". Otherwise
    it is one beat when `lone_slash_is_beat` -- the English charts' "Bb / / Bb"
    -- and left alone when not, as in the Chinese charts. A slash inside a chord
    ("Bb/C") is never touched. Anything else -- three marks in a row, a mark
    inside a chord ("C\\E") -- is left as written. Lines with no barline are
    prose (the legend itself) and are left as they are.
    """
    if not _BARLINE.search(line):
        return line
    if "~" in line:
        # "B~~ Bsus4": a chord held for one more beat per tilde (a Chinese
        # chart's notation; "C#~ C#13 F#/C#" fills its 4/4 bar). A tilde on
        # its own is the house "repeat the bar", and stays.
        tokens = line.split()
        held = [f"{m.group(1)}{' -' * len(m.group(2))}"
                if (m := _HELD.match(token)) and is_chord(m.group(1)) else token
                for token in tokens]
        if held != tokens:
            line = " ".join(held)
    if "\\" not in line and "/" not in line.replace("://", ""):
        return line
    line = _GLUED_AFTER.sub(" ", _GLUED_BEFORE.sub(" ", line))
    slashes = any(token == "//" for token in line.split())
    out: list[str] = []
    bar: list[str] = []
    for token in line.split():
        if _BARLINE_TOKEN.fullmatch(token):
            out += _bar_to_dashes(bar, slashes, lone_slash_is_beat)
            bar = []
            out.append(token)
        else:
            bar.append(token)
    out += _bar_to_dashes(bar, slashes, lone_slash_is_beat)
    return " ".join(out)


_BARLINE_TOKEN = re.compile(r"[|\u2016:]+")


def _bar_to_dashes(tokens: list[str], slashes: bool, lone_slash_is_beat: bool) -> list[str]:
    """One bar's tokens with the beat marks written as dashes.

    The old charts disagree on what a backslash stuck to a chord counts for: the
    Chinese legend says "\\ means 2 counts and \\\\ means 1" ("C\\ Bb/C\\\\ C7\\\\" is
    2 + 1 + 1), while Though A Thousand Fall counts each one ("Bb\\ Adim7\\ Gm\\\\" is
    1 + 1 + 2). One rule reads both: take the reading under which the bar adds
    up to four beats, the legend's when both or neither do. Measured on every
    chart that uses them (2026-11-20): all 13 legend-style Chinese charts add up
    only under the legend, and the English one (and 你是配得) only by counting.
    """
    entries: list[list[int]] = []  # [token index, marks stuck on, marks spaced after]
    previous = None
    for i, token in enumerate(tokens):
        glued = _MARKED.match(token)
        if glued and is_chord(glued.group("chord")):
            previous = [i, len(glued.group("marks")), 0]
            entries.append(previous)
        elif token == "\\" and previous is not None:
            previous[2] += 1
        elif is_chord(token):
            previous = [i, 0, 0]
            entries.append(previous)
        else:
            previous = None
    dashes = sum(1 for token in tokens if token == "-")
    count_total = dashes + sum(max(1, e[1] + e[2]) for e in entries)
    legend_valid = all(e[1] <= 2 for e in entries)
    legend_total = dashes + sum((_LEGEND_COUNTS["\\" * e[1]] if e[1] else 1) + e[2] for e in entries)
    count_reading = (any(e[1] for e in entries) and count_total == 4
                     and not (legend_valid and legend_total == 4))

    out: list[str] = []
    if count_reading:
        beats = {e[0]: max(1, e[1] + e[2]) for e in entries}
        for i, token in enumerate(tokens):
            if i in beats:
                out.append(_MARKED.sub(r"\g<chord>", token))
                out += ["-"] * (beats[i] - 1)
            elif token != "\\":
                out.append(token)
        return out
    for token in tokens:
        glued = _MARKED.match(token)
        if glued and is_chord(glued.group("chord")):
            out.append(glued.group("chord"))
            out += ["-"] * (_LEGEND_COUNTS["\\" * len(glued.group("marks"))] - 1)
        elif token == "\\":
            out.append("-")
        elif slashes and token in ("/", "//") and out and is_chord(out[-1]):
            out += ["-"] * (_LEGEND_COUNTS[token] - 1)
        elif token == "/" and lone_slash_is_beat and not slashes:
            out.append("-")
        else:
            out.append(token)
    return out
