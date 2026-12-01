"""Chord-grid line handling: deciding what is a chord line, and rewriting one
without disturbing the bar alignment.

Pure module, like `chords`. Operates on the text of a single paragraph.

Three layouts are handled, and the thing that separates them is **which edge of a
chord is not allowed to move**::

    ||     D →|       ~ →|      G2 →|      ~ →||     bar grid    (→ = tab)

    G           C        D                         above lyrics
    Amazing grace how sweet the sound

    [G]Amazing [C]grace how [D]sweet the sound     inline

In a **bar grid** the chord is padded up against its barline, so its *right* edge
is the fixed point. Bars are tab-delimited and snap to Word's default 0.75" tab
stops, and a bar of 11pt Times is only about one character narrower than that
stop -- so a chord growing by a single character ("G2" -> "Bb2") can tip its bar
onto the next stop and shift it visibly.

**Above lyrics** pulls the opposite way: the chord's *left* edge sits over a
syllable, so absorbing a width change on the left would walk every chord
rightwards off its word.

**Inline** chords need no alignment at all; the brackets hold their own position.
"""

from __future__ import annotations

import re

from .chords import is_chord, is_distinctive_chord, transpose_chord

# Repeat-bar and beat marks that must survive untouched.
#
# The backslash is a held beat, exactly as the dash is: "|  G  | \ \ \ D/F#  |"
# is G, then three beats before the change. Compound-metre charts lean on it --
# a 6/8 bar has six of them to account for -- and without it here the line scores
# four chords against ten tokens, falls under the threshold, and is handled as
# prose instead of as a grid. The damage that does is not a line left alone: cue
# handling then moves the *distinctive* chords and leaves the bare ones, so
# "G | \ \ \ D/F# | Em" comes back as "G | \ \ \ F/A | Gm" -- half the bar in the
# new key and half in the old, on the same line.
#
# A bare "/" is the same idea again: "| A  /  /   A/C# ||" is A held for three
# beats. It cannot be confused with a slash chord's "/" -- that one is glued to
# the letters either side with no space, so it never appears as its own token --
# and it is exactly the shape that already breaks section headings like
# "Verse 1 / 2:" apart, which is unaffected since none of those words is a chord.
REPEAT_TOKENS = {"~", "%", "-", "—", "–", "\\", "/"}

# Notation that shares the grid with chords but is not one. These must not count
# against a line's chord ratio: "2/4  |  D  |" is a bar of D in 2/4 time, and
# scoring it one chord out of two tokens sinks it below the threshold, leaving the
# whole bar untransposed.
# The English charts also write it with a dot, mid-row: "| 2.4 C | 4.4 D ||" is
# a bar of C in 2/4 then one of D in 4/4 (13 charts).
_TIME_SIGNATURE = re.compile(r"^\d+[/.]\d+$")
_REPEAT_COUNT = re.compile(r"^\(?[xX]\s?\d+\)?$")
# First/second-ending markers: "1. |  A  |  E/G#  |". A short ending would
# otherwise score one non-chord against two chords and be skipped entirely.
# "V1." / "V2." are the verse-numbered kind; V is not a note, so no chord is
# ever mistaken for one.
_ENDING = re.compile(r"^[Vv]?\d{1,2}$")

# A repeat count with a space before the digit -- "x 4" rather than "x4" or
# "(x4)" -- splits into two tokens under `.split()` before `_REPEAT_COUNT` ever
# sees it, and the bare "x" that is left over matches nothing. One chart writes
# it this way: "|| D | G || x 4" scored two chords against three tokens, fell
# under the threshold, and was handled as prose -- twice, silently, since the
# line repeats. "x" is not a valid chord root, so treating it as furniture on
# its own can never misread a real chord.
_BARE_REPEAT_X = re.compile(r"^[xX]$")

# The sign in a chord-spelling note: "Bbm9 = Fm/Bb". Counted as a word it left
# that note below the threshold, and only its first chord moved.
_EQUALS = {"=", "＝"}

# Words a grid puts in a bar instead of a chord: "| G | F | turnaround |". Only
# counted as such on a line with barlines, so a lyric that happens to say
# "turnaround" is never read as a line of chords.
BAR_WORDS = {"riff", "turnaround"}


def is_structural(token: str) -> bool:
    """Grid furniture: repeat marks, time signatures, repeat counts."""
    return (
        token in REPEAT_TOKENS
        or token in _EQUALS
        or _TIME_SIGNATURE.match(token) is not None
        or _REPEAT_COUNT.match(token) is not None
        or _ENDING.match(token) is not None
        or _BARE_REPEAT_X.match(token) is not None
    )

# Marks that sit flush against a chord and are not part of it: barlines ("A/C#|"),
# and footnote markers ("G/B*", which points at a cue elsewhere on the page). Left
# attached, "G/B*" fails to parse and stays in the old key while the bar around it
# moves -- a silent half-transposition, in two charts here.
# "＊" is the full-width asterisk a Chinese keyboard types: "|| A＊ | Bm7 D |".
# Curly quotes open and close a quoted riff: "“E D C – . G A C D E G E".
_BAR_CHARS = "|:‖.*†‡＊“”"

# Lines recording the artist's original recording key. That key is a fact about
# the recording and does not move when the chart is transposed.
_METADATA_GUARD = re.compile(r"\b(original\s+key|artist|tempo|bpm|capo)\b", re.IGNORECASE)

# Split while keeping the whitespace runs, so padding can be adjusted afterwards.
_WS_SPLIT = re.compile(r"(\s+)")

_TOKEN_PARTS = re.compile(rf"^(?P<pre>[{_BAR_CHARS}]*)(?P<core>.*?)(?P<post>[{_BAR_CHARS}]*)$")

_BAR_ONLY = re.compile(rf"^[{_BAR_CHARS}]+$")

_BAR_ONLY = re.compile(rf"^[{_BAR_CHARS}]+$")

# Fraction of real (non-structural) tokens that must parse as chords.
CHORD_LINE_THRESHOLD = 0.7

# Smallest gaps left around a chord. Measured from the charts themselves: across
# 543 gaps, two spaces is the house standard on both sides -- the most common gap
# beside a barline (48%) and between two chords (35%), with barely any at one.
#
# The floors only stop a gap being *squeezed* to nothing; a gap the author wrote
# tighter is left exactly as found.
MIN_GAP = 2
MIN_CHORD_GAP = 2

# Advance widths in units of one space, measured from Times New Roman Bold (the
# charts' font; Liberation Serif, used in the container, is metric-compatible).
#
# Counting *characters* is the wrong unit in a proportional font and quietly
# under-compensates: "Dm7" -> "F#m7" adds one character but 5.6pt, while a space is
# only 2.75pt. Give back one space and the line still creeps wider, until it tips
# past a tab stop or wraps out of its text box.
_SPACE_WIDTHS = {
    " ": 1.0, "#": 2.0, "(": 1.33, ")": 1.33, ",": 1.0, "-": 1.33,
    ".": 1.0, "/": 1.11, "0": 2.0, "1": 2.0, "2": 2.0, "3": 2.0,
    "4": 2.0, "5": 2.0, "6": 2.0, "7": 2.0, "8": 2.0, "9": 2.0,
    ":": 1.33, "A": 2.89, "B": 2.67, "C": 2.89, "D": 2.89, "E": 2.67,
    "F": 2.44, "G": 3.11, "a": 2.0, "b": 2.22, "c": 1.78, "d": 2.22,
    "e": 1.78, "f": 1.33, "g": 2.0, "i": 1.11, "j": 1.33, "l": 1.11,
    "m": 3.33, "n": 2.22, "o": 2.0, "s": 1.56, "t": 1.33, "u": 2.22,
    "v": 2.0, "x": 2.0, "|": 0.88, "~": 2.08,
}
_DEFAULT_WIDTH = 2.2  # a typical lowercase letter

# Passed instead of the table when the chart is set in a monospace font, where a
# character really is the right unit.
MONOSPACE = None


def width_in_spaces(text: str, widths: dict[str, float] | None = None) -> float:
    """Width of a string measured in spaces, so padding can be traded for glyphs."""
    if widths is None:
        return float(len(text))
    return sum(widths.get(c, _DEFAULT_WIDTH) for c in text)

# A parenthesised aside inside a bar: "|  A  |  Asus  |  (going Chorus)". It is an
# instruction, not part of the grid, and counting its words sinks the line below the
# chord threshold -- leaving the whole bar in the old key.
# Not a chord's own brackets, glued to it: "Am7(b5)/Eb", "B(add9)", "D7(#5)".
# Taken for an aside, "Am7(b5)/Eb" lost its middle and left "/Eb" stranded.
_ASIDE = re.compile(r"(?<![\w#])\([^)]*\)|\((?![#b]?\d|add|sus|maj|no|omit)[^)]*\)")

# Inline chords, ChordPro style: "[G]Amazing [C]grace". Bounded length so a stray
# bracket in the lyrics cannot swallow half a line.
_BRACKETED = re.compile(r"\[([^\[\]]{1,12})\]")

# Layouts, which differ in *which edge of a chord must not move*.
BAR_GRID = "bar_grid"  # "|  G  |  ~  |" -- the chord is right-aligned to its bar
ABOVE_LYRICS = "above_lyrics"  # the chord's left edge sits over a syllable
INLINE = "inline"  # "[G]Amazing" -- nothing to align


def layout_of(text: str) -> str:
    """Which alignment convention a chord line follows.

    This matters because the two grid layouts pull in opposite directions. In a bar
    grid the chord is padded up against its barline, so its *right* edge is the
    fixed point. Above lyrics it is the *left* edge that must stay put, because
    that is what sits over the syllable — absorbing the width change on the wrong
    side would walk every chord off its word.
    """
    # Only when a bracket holds a chord: "[x2]", "[1.]" and "[Chorus]" beside
    # bars are notes, and read as inline they left the whole bar unmoved.
    if any(is_chord(m.group(1)) for m in _BRACKETED.finditer(text)):
        return INLINE
    if any(bar in text for bar in ("|", "‖")):
        return BAR_GRID
    return ABOVE_LYRICS


# An instruction in square brackets rather than round ones: a chart writes
# "|  G  Bm  |  A  || [repeat for pre-chorus 2]". Only stripped when its contents
# are not a chord, so ChordPro's inline "[G]Amazing" is left for _BRACKETED.
_SQUARE_ASIDE = re.compile(r"\[([^\[\]]*)\]")

# An ellipsis introduces an instruction that runs until the next barline:
# "|  Am  |  F  G  |...  end with |  C  |". Everything between the two is prose.
_ELLIPSIS_ASIDE = re.compile(r"(?:…|\.\.\.)[^|‖]*")


def strip_asides(text: str) -> str:
    """Remove instructions written alongside the bars, leaving the grid itself.

    Only for deciding whether a line *is* a grid. The real text is transposed
    untouched, so a chord inside an instruction still moves -- "end with | C |"
    keeps its C.

    Three forms occur, all of them a note to the player rather than notation:
    "(to Verse)", "[repeat for pre-chorus 2]", and "... end with". Counted as
    chords they sink a real grid below the threshold, and it is then handled as
    prose -- which does not leave it alone, but half-transposes it (§5 trap 11).
    """
    text = _ASIDE.sub(" ", text)
    text = _ELLIPSIS_ASIDE.sub(" ", text)
    return _SQUARE_ASIDE.sub(
        lambda m: m.group(0) if is_chord(m.group(1).strip()) else " ", text
    )


# The beat a chord falls on, written in a bracket glued to it: "D/F#(2+)",
# "E(‘4e’)", and "C(e" + "+)", a bracket with a space in it. Only counting
# characters, so "D7(#5)" and "B(add9)" keep their brackets, and only tried when
# the token is not a chord as it stands: "D(2)" already moves. "F#(oct)", an
# octave up, and "E(x2)", played twice, are the same kind of mark.
_BEAT_COUNT = re.compile(r"^(?P<chord>[^()]+)(?P<count>\((?:oct\)|[xX]\d+\)|[1-9ea+&‘’']+\)?))$")


def _split_token(token: str) -> tuple[str, str, str]:
    """Peel leading/trailing barline characters off a token.

    A chord written in brackets inside a grid -- "| A (G7) ||", "(Am7 G/B)",
    "E..)" -- is peeled too, but only when what is left is a chord. Left whole,
    "(G7)" is not a chord and stayed in the old key beside a bar that moved (49
    charts). A chord's own brackets are never peeled: "D7(#5)" parses as it is,
    and "(Go to Verse)" is left alone because "Go" is not a chord.
    """
    m = _TOKEN_PARTS.match(token)
    assert m is not None  # the pattern matches any string
    pre, core, post = m.group("pre"), m.group("core"), m.group("post")
    if not core or is_chord(core) or is_structural(core):
        return pre, core, post

    count = _BEAT_COUNT.match(core)
    if count and is_chord(count.group("chord")):
        return pre, count.group("chord"), count.group("count") + post

    inner, open_, close = core, "", ""
    if inner.startswith("("):
        inner, open_ = inner[1:], "("
    # A comma in a run of notes ("bass notes: C D E, F E C") and a slash chord
    # typed with a space after its slash ("| A/ C# |", 9 charts): the next token
    # is the bass, and moves on its own.
    if inner.endswith((",", "/")):
        inner, close = inner[:-1], inner[-1]
    # Only a bracket with no partner inside the token: "G/B)" closes an aside,
    # "D7(#5)" closes its own.
    if inner.endswith(")") and inner.count(")") > inner.count("("):
        inner, close = inner[:-1], ")" + close
    if not (open_ or close):
        return pre, core, post
    m = _TOKEN_PARTS.match(inner)
    assert m is not None
    if not is_chord(m.group("core")) and not joined_chords(m.group("core")):
        return pre, core, post
    return pre + open_ + m.group("pre"), m.group("core"), m.group("post") + close + post


# A riff inside a row of notes: "G B - C - C# - D - DFDFG - -". Five notes at least,
# so no word in capitals ("DAD", "FADE") is taken for one.
_RUN_OF_NOTES = re.compile(r"(?:[A-G][#b]?){5,}")


def joined_chords(core: str) -> list[str]:
    """The chords of a token that joins several: "D-Em-D/F#" is three chords in
    one beat, "G#/Cm" a chord over a chord. Empty when it is one chord, or holds
    anything else: "Em7-5" and "D/F#" are single chords, "E-Drums" is not chords.
    """
    if is_chord(core):
        return []
    if _RUN_OF_NOTES.fullmatch(core):
        return _NOTE.findall(core)
    if not re.search(r"[-/]", core):
        return []
    out = []
    for piece in core.split("-"):
        out.extend([piece] if is_chord(piece) else piece.split("/"))
    return out if all(is_chord(c) for c in out) else []


def _move(core: str, semitones: int, target_key: str) -> str:
    """A token's chord, or each of its joined chords, in the new key."""
    if not joined_chords(core):
        return transpose_chord(core, semitones, target_key)
    if _RUN_OF_NOTES.fullmatch(core):
        return _NOTE.sub(lambda m: transpose_chord(m.group(0), semitones, target_key), core)
    return "-".join(
        "/".join(transpose_chord(c, semitones, target_key)
                 for c in ([piece] if is_chord(piece) else piece.split("/")))
        for piece in core.split("-")
    )


# A colon makes it a note about bars ("*To Bridge: Play | D | D |"), handled as one.
_NOTE_LEAD = re.compile(r"^\s*\*\s*[A-Za-z][^|\u2016:]*(?=[|\u2016][^:]*[|\u2016]\s*$)")


def is_chord_line(text: str) -> bool:
    """True if this paragraph is a line of chords rather than lyrics or metadata.

    Classification is per line, never per token: "A", "Am" and "Add" are all real
    English, so a token-level test is hopeless. The lyric line "The King is in the
    room" scores zero chords and is left alone, while "|  Bm7  |  A/C#  |" scores
    two out of two.
    """
    if not text.strip():
        return False
    if _METADATA_GUARD.search(text):
        return False
    # "Bass notes: C D E, F E C" is a written bass line, moved note by note with
    # its spacing as written (`bass_notes`), never re-padded like a bar grid.
    if bass_notes(text):
        return False

    # An inline-chord line is mostly lyrics by token count, so the ratio test below
    # would reject it. The brackets are the signal instead.
    if any(is_chord(m.group(1)) for m in _BRACKETED.finditer(text)):
        return True

    real = []
    barred = "|" in text or "‖" in text
    if barred:
        # "* For interlude | G | C/G ||": a starred note in front of its bars is a
        # label, like "V2." or "1.", not a lyric -- judge the bars.
        text = _NOTE_LEAD.sub("", text, count=1)
    # Asides are annotations rather than chords; judge the bar on the bar.
    for token in strip_asides(text).split():
        _, core, _ = _split_token(token)
        if not core or is_structural(core):
            continue  # barlines, repeats and time signatures carry no key information
        if barred and core.casefold() in BAR_WORDS:
            continue  # "| G#m | ~ | Riff | Riff ||": a bar named, not a chord
        real.append(core)

    if not real:
        # A line of nothing but barlines/repeats is part of the grid, but there is
        # nothing in it to transpose either way.
        return True

    # Joined chords count only beside barlines: "A-B-A" alone names sections.
    hits = sum(1 for token in real if is_chord(token) or (barred and joined_chords(token)))
    return hits / len(real) >= CHORD_LINE_THRESHOLD


# How many real chords a rejected line needs before it is worth querying. Two,
# so a lyric with a stray pipe in it cannot fire.
_UNREAD_GRID_CHORDS = 2


def looks_like_an_unread_grid(text: str) -> bool:
    """A line that reads as a bar of chords but was not classified as one.

    This is the blind spot in the safety net. `chords_in` only gathers chords from
    lines that `is_chord_line` accepted, so a grid written with notation the
    classifier does not know is invisible to it -- and the round-trip assertion
    that is supposed to catch a skipped line passes over it in silence, because
    the chords are missing from *both* sides of the comparison.

    Worse than silence, the line does not simply go untouched: cue handling picks
    up its distinctive chords and leaves its bare ones, so half a bar moves to the
    new key and half stays behind.

    Barlines plus real chords is the signal. Measured across the corpus this fires
    on nothing; before the backslash was understood as a held beat it fired on
    exactly the seven lines that were being half-transposed.
    """
    if is_chord_line(text) or not any(bar in text for bar in ("|", "‖")):
        return False
    if _METADATA_GUARD.search(text):
        return False
    # Bars inside a sentence, and a quoted melody fill, are read; judge only
    # what is left around them.
    for span in sorted(filter(None, (embedded_bars(text), quoted_notes(text))), reverse=True):
        text = text[:span[0]] + text[span[1]:]
    cores = (_split_token(token)[1] for token in strip_asides(text).split())
    return sum(1 for core in cores if core and is_chord(core)) >= _UNREAD_GRID_CHORDS


# The bars inside a sentence: "To repeat chorus, replace last bar with | D - Asus A |",
# "*To Chorus: Play | D | A |". From the first barline to the last.
_EMBEDDED = re.compile(r"[|‖][^|‖]*(?:[|‖][^|‖]*)*[|‖]")


def embedded_bars(text: str) -> tuple[int, int] | None:
    """Where a note's own bars of chords are, as (start, end) -- or None.

    A note that names bars is about the song, and its chords must move with the
    grid: left alone, "can also play | Em7/C# F#7 |" offers chords from the old
    key. Only a stretch that is wholly a line of chords counts -- from the first
    barline to the last, with nothing but chords and grid marks between -- so
    "so | F .G - - | play the G on 2+" moves its bar and leaves the words, while
    anything less certain is left for a person (looks_like_an_unread_grid).
    """
    if is_chord_line(text):
        return None
    match = _EMBEDDED.search(text)
    if not match or match.group(0) == text.strip():
        return None
    inside = match.group(0)
    if not any(is_chord(_split_token(t)[1]) for t in inside.split()):
        return None
    return (match.start(), match.end()) if is_chord_line(inside) else None


# The words charts actually use to name a part of a song.
SECTION_WORD = re.compile(
    r"\b(intro|outro|verse|chorus|pre[-\s]?chorus|bridge|interlude|tag|ending|"
    r"turnaround|refrain|vamp|instrumental|coda|hook|breakdown)\b",
    re.IGNORECASE,
)


# A key named in a heading or a note: "Chorus (in B)", "(f# Major)", "Final Chorus
# In (a)", "(Transpose to B)", "Key: A Major", "A major". Matched tightly -- a key
# alone in brackets, or after "transpose to" / "Key:", or before "major"/"minor"
# -- so "(a cappella)" and the words of a song are never touched.
# "(Em)" is a minor key in brackets, the "m" left where it is.
# "Dmajor", run together, is one chart's heading for a section in D.
_NAMED_KEY = re.compile(
    r"(?<=\()(\s*(?:in\s+)?)([A-Ga-g][#b]?)(?=\s*(?:major|minor|maj|min|m)?\s*\))"
    r"|(\b(?:transpose|modulate)\s+(?:up\s+|down\s+)?to\s+)([A-Ga-g][#b]?)(?![#b\w])"
    r"|((?<!original )\bkey\s*(?:of\s+|:\s*|-\s*)?)([A-Ga-g][#b]?)(?![#b\w])"
    r"|(\b)([A-Ga-g][#b]?)(?=\s*(?:major|minor)\b)"
    # "Chorus in D key", "(1st two lines in C key)": a capital only, so a lyric's
    # "in a key moment" is never read as A.
    r"|(\bin\s+)((?-i:[A-G])[#b]?)(?=\s+key\b)",
    re.IGNORECASE,
)


# "Chorus In G#:" -- a section's key with no brackets round it. Only a line that
# begins with a section's name and ends with the key, so no lyric can match.
_SECTION_IN_KEY = re.compile(
    rf"^\s*(?:(?:last|final)\s+)?{SECTION_WORD.pattern}[^|‖]*?\s+in\s+"
    r"(?-i:(?P<key>[A-G][#b]?))\s*[:：]?\s*$",
    re.IGNORECASE,
)

_RECORDING = re.compile(r"youtube|recording|original|capo", re.IGNORECASE)


def named_key_edits(
    text: str,
    semitones: int,
    target_key: str,
    changes: dict[str, str] | None = None,
) -> list[tuple[int, int, str]]:
    """Edits that move every key named in words by the chart's interval.

    "Chorus (F)" in a chart going from D to C must become "Chorus (Eb)" -- that
    chorus is a tone up, and stays a tone up. Moved by the interval, never
    overwritten with the new key, so a section a modulation takes elsewhere
    keeps its distance. A key letter written small, "(a)", comes back a capital.
    """
    if not semitones:
        return []
    edits = []
    for match in _NAMED_KEY.finditer(text):
        group = next(g for g in (2, 4, 6, 8, 10) if match.group(g))
        if group == 10 and _RECORDING.search(text):
            continue  # "Youtube in E key" is the recording's key, like Original Key
        name = match.group(group)
        moved = transpose_chord(name[0].upper() + name[1:], semitones, target_key)
        if moved != name:
            if changes is not None:
                changes[name] = moved
            edits.append((match.start(group), match.end(group), moved))
    heading = _SECTION_IN_KEY.match(text)
    if heading:
        name = heading.group("key")
        moved = transpose_chord(name, semitones, target_key)
        if moved != name:
            if changes is not None:
                changes[name] = moved
            edits.append((*heading.span("key"), moved))
    return edits


# "Bass notes: C D E, F E C" / "bass: C  G  Bb~C" -- a written bass line, no barlines.
# "Band Notes : C D C D ............" is the same thing for the whole band (two
# charts); the trailing dots are a "keep going", not notes.
_BASS_LINE = re.compile(
    r"^\s*(?:bass(?:\s+notes?|\s+line)?|band\s+notes?)\s*[:：]\s*(\S.*?)\s*$", re.IGNORECASE)
_BASS_GAP = re.compile(r"[^\s~\-–>→,.…]+")


def bass_notes(text: str) -> tuple[int, int] | None:
    """Where a written bass line's notes are, as (start, end) -- or None.

    Labelled "Bass notes:", "Bass:", "Bass line:" or "Band notes:", with nothing
    after the label but note names and the marks between them (spaces, commas,
    dots, ~, -, >). Kept that
    narrow on purpose: a looser "label: letters" rule would move "Sequence: A B A",
    where the letters are sections.
    """
    match = _BASS_LINE.match(text)
    if not match:
        return None
    notes = _BASS_GAP.findall(match.group(1))
    if len(notes) < 2 or not all(is_chord(n) for n in notes):
        return None
    return match.start(1), match.end(1)


def bass_note_edits(
    text: str,
    semitones: int,
    target_key: str,
    changes: dict[str, str] | None = None,
) -> list[tuple[int, int, str]]:
    """Edits that move every note of a written bass line (see `bass_notes`)."""
    span = bass_notes(text)
    if not span or not semitones:
        return []
    start, end = span
    edits = []
    for match in _BASS_GAP.finditer(text, start, end):
        moved = transpose_chord(match.group(0), semitones, target_key)
        if moved != match.group(0):
            if changes is not None:
                changes[match.group(0)] = moved
            edits.append((match.start(), match.end(), moved))
    return edits


# A melody fill written as single notes in quotes, barlines allowed:
# "“ G A B G | C” – the last note played with Cmaj7". Quoted and note names only,
# so a quoted lyric is never touched.
_QUOTED_NOTES = re.compile(
    r"[“\"]\s*((?:[A-G][#b]?(?:\s+|\s*[|‖]\s*))+[A-G][#b]?)\s*[”\"]")
_NOTE = re.compile(r"[A-G][#b]?")


def quoted_notes(text: str) -> tuple[int, int] | None:
    """Where a quoted run of single notes is, as (start, end) -- or None."""
    match = _QUOTED_NOTES.search(text)
    return match.span(1) if match else None


# A riff typed as note names run together and hyphenated: "GA-GA-GA-GA-DC". Three
# groups or more, one of them at least two notes, so "A-B-A" is never a riff.
_GLUED_RIFF = re.compile(
    r"(?<![\w#-])(?=[A-G#b-]*(?:[A-G][#b]?){2})(?:[A-G][#b]?){1,4}"
    r"(?:-(?:[A-G][#b]?){1,4}){2,}(?![\w#-])")


# A whole line of run-together notes: "GGG F#F# GGG AA", "1. BBB BBB (to verse)",
# "(Piano notes: AAGG , C#C#)". Nothing else may be on the line but a label in front
# and a bracket behind, and one group must be three notes or more: "- EG (8 bars)"
# and "EG AG" are instruments.
_RUN = r"(?:[A-G][#b]?)+(?:[-~](?:[A-G][#b]?)+)*[-~]*"
_RIFF_LINE = re.compile(
    rf"^\s*(?:\d\.\s*|\(?[A-Za-z ]*\bnotes?\s*:\s*)?"
    rf"(?P<notes>{_RUN}(?:[\s,]+{_RUN})*)\s*\)?\s*(?:\([^)]*\))?\s*$")
_LONG_RUN = re.compile(r"(?:[A-G][#b]?){3}")


def glued_riff(text: str) -> tuple[int, int] | None:
    """Where a riff of run-together notes is, as (start, end) -- or None."""
    match = _GLUED_RIFF.search(text)
    if match:
        return match.span()
    match = _RIFF_LINE.match(text)
    if match and " " in text.strip() and _LONG_RUN.search(match.group("notes")):
        return match.span("notes")
    return None


def glued_riff_edits(
    text: str,
    semitones: int,
    target_key: str,
    changes: dict[str, str] | None = None,
) -> list[tuple[int, int, str]]:
    """Edits that move every note of a run-together riff (see `glued_riff`)."""
    span = glued_riff(text)
    if not span or not semitones:
        return []
    edits = []
    for match in _NOTE.finditer(text, *span):
        moved = transpose_chord(match.group(0), semitones, target_key)
        if moved != match.group(0):
            if changes is not None:
                changes[match.group(0)] = moved
            edits.append((match.start(), match.end(), moved))
    return edits


def quoted_note_edits(
    text: str,
    semitones: int,
    target_key: str,
    changes: dict[str, str] | None = None,
) -> list[tuple[int, int, str]]:
    """Edits that move every note of a quoted melody fill (see `quoted_notes`)."""
    span = quoted_notes(text)
    if not span or not semitones:
        return []
    edits = []
    for match in _NOTE.finditer(text, *span):
        moved = transpose_chord(match.group(0), semitones, target_key)
        if moved != match.group(0):
            if changes is not None:
                changes[match.group(0)] = moved
            edits.append((match.start(), match.end(), moved))
    return edits


def embedded_bar_edits(
    text: str,
    semitones: int,
    target_key: str,
    changes: dict[str, str] | None = None,
) -> list[tuple[int, int, str]]:
    """Edits that move the chords of a note's own bars (see `embedded_bars`)."""
    span = embedded_bars(text)
    if not span or not semitones:
        return []
    start, end = span
    return [(start + s, start + e, new)
            for s, e, new in transpose_edits(text[start:end], semitones, target_key, changes)]


def _absorb(
    parts: list[str], token_index: int, delta: int, prefer_left: bool = True
) -> None:
    """Take up a chord's width change in the whitespace run just before it.

    Charts right-align each chord against its tab stop, so holding a chord's *right*
    edge still is what actually keeps the grid looking untouched: "G2" -> "Bb2"
    gives back one space on its left rather than pushing the rest of the bar right.
    Preserving the whole segment's width -- which is what protects the tab stop --
    then follows automatically.
    """
    # Take from the side that holds the fixed edge still: the left in a bar grid
    # (right-aligned to the barline), the right above lyrics (left edge over the
    # syllable). Fall back to the other side when the preferred one has no padding.
    i = None
    for step in ((-1, 1) if prefer_left else (1, -1)):
        candidate = token_index + step
        if 0 <= candidate < len(parts) and parts[candidate] and not parts[candidate].strip():
            i = candidate
            break
    if i is None:
        return

    if delta < 0:
        parts[i] += " " * -delta
        return

    # Trailing padding is exempt -- nothing follows it to collide with. Otherwise the
    # floor depends on what sits across the gap: a barline needs only one space, two
    # adjacent chords need two, or they read as a single symbol.
    if i == len(parts) - 1:
        floor = 0
    else:
        neighbour_index = i - 1 if i < token_index else i + 1
        neighbour = parts[neighbour_index] if 0 <= neighbour_index < len(parts) else None
        floor = MIN_GAP if neighbour is None or _BAR_ONLY.match(neighbour) else MIN_CHORD_GAP

    take = min(max(0, len(parts[i]) - floor), delta)
    parts[i] = parts[i][take:]
    # If the padding ran out the bar simply gets wider and the tab stop absorbs it.


def _transpose_segment(
    segment: str,
    offset: int,
    semitones: int,
    target_key: str,
    changes: dict[str, str],
    edits: list[tuple[int, int, str]],
    prefer_left: bool = True,
    widths: dict[str, float] | None = _SPACE_WIDTHS,
) -> None:
    """Transpose one tab-delimited bar, appending its edits (in line coordinates).

    Reporting edits as spans rather than returning a rewritten string is what lets
    the Word layer put new text into the exact runs it came from, preserving each
    run's own formatting.
    """
    parts = _WS_SPLIT.split(segment)
    out = list(parts)

    # Padding can only be moved a whole space at a time, but a chord's width change
    # is fractional. Carrying the rounding error forward lets it cancel along the
    # bar rather than compounding into a visible drift.
    residual = 0.0

    for i, part in enumerate(parts):
        if not part or not part.strip():
            continue

        pre, core, post = _split_token(part)
        if not core or is_structural(core):
            continue

        new_core = _move(core, semitones, target_key)
        if new_core == core:
            continue

        changes[core] = new_core
        # In spaces, not characters: that is the unit the padding is made of.
        exact = width_in_spaces(new_core, widths) - width_in_spaces(core, widths) + residual
        delta = round(exact)
        residual = exact - delta
        has_left_padding = i > 0 and parts[i - 1] and not parts[i - 1].strip()

        # A bracket is not a barline: "(Db)" -> "(A)" closes up, never "(  A)".
        if prefer_left and delta < 0 and pre and not pre.endswith("(") and not has_left_padding:
            # The chord is flush against its barline, so there is no whitespace run
            # on its left to hand the space back to. Reopen the gap the chord closed
            # when it grew, turning "|Bm7" back into "| Bm7" rather than letting the
            # space leak out to the right of the chord.
            out[i] = pre + " " * -delta + new_core + post
            continue

        out[i] = pre + new_core + post
        if delta:
            _absorb(out, i, delta, prefer_left)

    # Each part is a contiguous span of the original, so a changed part is an edit.
    pos = offset
    for original, replacement in zip(parts, out, strict=True):
        if original != replacement:
            edits.append((pos, pos + len(original), replacement))
        pos += len(original)


def transpose_edits(
    text: str,
    semitones: int,
    target_key: str,
    changes: dict[str, str] | None = None,
    widths: dict[str, float] | None = _SPACE_WIDTHS,
) -> list[tuple[int, int, str]]:
    """Edits needed to transpose a chord line, as (start, end, replacement) spans.

    `changes` accumulates the distinct chord substitutions made, for display.
    """
    if changes is None:
        changes = {}

    edits: list[tuple[int, int, str]] = []
    layout = layout_of(text)

    if layout == INLINE:
        # "[G]Amazing [C]grace": the brackets hold position on their own, so the
        # chord is simply swapped and the lyrics are never touched.
        for match in _BRACKETED.finditer(text):
            core = match.group(1)
            if not is_chord(core):
                continue
            new_core = transpose_chord(core, semitones, target_key)
            if new_core != core:
                changes[core] = new_core
                edits.append((match.start(1), match.end(1), new_core))
        return edits

    prefer_left = layout == BAR_GRID
    offset = 0
    for segment in text.split("\t"):
        _transpose_segment(
            segment, offset, semitones, target_key, changes, edits, prefer_left, widths
        )
        offset += len(segment) + 1  # +1 for the tab that delimited it
    return edits


def paragraph_edits(
    text: str,
    semitones: int,
    target_key: str,
    changes: dict[str, str] | None = None,
    widths: dict[str, float] | None = _SPACE_WIDTHS,
) -> list[tuple[int, int, str]]:
    """Edits for a whole paragraph, which may hold several lines.

    Word joins lines with a break rather than a new paragraph often enough that
    classifying the paragraph as a whole is wrong: one chart puts "Last Chorus &
    repeat last line:" in the same paragraph as its bars, and those six heading
    words drag the chord ratio under the threshold, leaving every chord on that
    line in the old key. Each line is therefore judged on its own.
    """
    edits: list[tuple[int, int, str]] = []
    offset = 0
    for line in text.split("\n"):
        if is_chord_line(line):
            edits.extend(
                (start + offset, end + offset, replacement)
                for start, end, replacement in transpose_edits(
                    line, semitones, target_key, changes, widths
                )
            )
        offset += len(line) + 1  # +1 for the break that delimited it
    return edits


def chord_lines_in(text: str) -> list[str]:
    """The lines of a paragraph that are chord lines."""
    return [line for line in text.split("\n") if is_chord_line(line)]


def apply_edits(text: str, edits: list[tuple[int, int, str]]) -> str:
    """Apply edit spans to a string, right to left so offsets stay valid."""
    for start, end, replacement in sorted(edits, reverse=True):
        text = text[:start] + replacement + text[end:]
    return text


def transpose_line(
    text: str,
    semitones: int,
    target_key: str,
    changes: dict[str, str] | None = None,
    widths: dict[str, float] | None = _SPACE_WIDTHS,
) -> str:
    """Transpose one chord line, holding each bar's rendered width steady."""
    return apply_edits(text, transpose_edits(text, semitones, target_key, changes, widths))


def first_chord(text: str) -> str | None:
    """The first chord symbol on a line, used as a last-resort key guess."""
    for token in text.split():
        _, core, _ = _split_token(token)
        if core and not is_structural(core) and is_chord(core):
            return core
    return None


def transpose_token(token: str, semitones: int, target_key: str) -> str:
    """One grid token moved to the new key, keeping the marks clinging to it.

    "A/C#" -> "B/D#", and crucially ".D" -> ".E". A dot marks the beat a chord
    falls on and is not part of the chord, so a token left whole does not parse
    as one and is returned untouched -- which reads as a bar half in the new key
    and half in the old, the quietest wrong answer this project can give. The
    same peeling `transpose_line` does for the Word path (trap 13), so a stated
    grid rebuilt from a source behaves the same as one edited in place.
    """
    pre, core, post = _split_token(token)
    if not core or is_structural(core):
        return token
    return pre + _move(core, semitones, target_key) + post


def chord_tokens(text: str) -> list[str]:
    """Every chord symbol on a line, in order, stripped of barlines and dots."""
    out = []
    for token in text.split():
        _, core, _ = _split_token(token)
        if core and not is_structural(core):
            out.extend([core] if is_chord(core) else joined_chords(core))
    return out


# Punctuation that can cling to a chord inside a sentence.
# Quotes too: "skip last bar of “C”" names the chord C, and it stayed behind.
_CUE_TRIM = "|:.,;*()[]!?“”\""

# Words that mark a line as an instruction rather than a lyric. A bare letter is
# only worth querying inside one of these: "extra 4/4 bar of G" is a cue about a
# chord, while "A passion for Your name" is simply a line of the song.
_INSTRUCTION = re.compile(
    r"\b(play|playing|bar|bars|beat|beats|repeat|skip|hold|extra|times|straight|cue|"
    r"watch|going|goes|omit|without|only|instead|first|last|end|starts?|replace|use|using|slap)\b|"
    r"\bx\s?\d\b|n\.?c\.?",
    re.IGNORECASE,
)


def section_abbreviations(headings: list[str]) -> set[str]:
    """Shorthand for a chart's own sections: "Chorus 3" -> C3, "Verse 1/2" -> V1, V2.

    Derived from the document rather than guessed, because the shorthand collides
    head-on with chord names: in one chart "C3" means Chorus 3 while "C2" is a real
    chord in the bars -- the same two characters, one a section and one a chord.

    The initial comes from the section *word*, not the first word of the line, so
    "Last Chorus & repeat" yields C rather than L, and a metadata line like
    "YouTube Link:" yields nothing at all. Every stray letter added here would
    silently suppress a real chord reference somewhere.
    """
    out: set[str] = set()
    for heading in headings:
        # "Chorus (4/4):" is a time signature, not a fourth chorus. Left in, it
        # invents "C4" -- which is a real chord in these charts, and would then be
        # treated as a section reference and never transposed.
        heading = _ASIDE.sub(" ", heading)
        letter = ""
        for part in re.split(r"[/,&]|\band\b", heading.strip().rstrip(":")):
            part = part.strip()
            if not part:
                continue
            word = SECTION_WORD.search(part)
            if word:
                letter = word.group(1)[0].upper()
            if not letter:
                continue  # a number before any section word names nothing
            numbers = re.findall(r"\d+", part)
            for number in numbers:
                out.add(f"{letter}{number}")
            if not numbers:
                out.add(letter)
    return out


def _note(
    unresolved: dict[str, tuple[str, str]] | None, token: str, reason: str, line: str
) -> None:
    """Record why a chord reference was left alone, and where it was found."""
    if unresolved is not None:
        unresolved.setdefault(token, (reason, line.strip()))


# "extra bar of B": a chord, even in a chart whose Bridge is called B.
_BAR_OF = re.compile(r"\bbars?\s+of\s+[“\"(]?$", re.IGNORECASE)
# "the E note", "“C” chord": said outright, so it need not be in the bars. Not "A",
# which is the article as often ("A note to the band").
_SAID = re.compile(r"[”\"]?\s+(?:chord|note)s?\b", re.IGNORECASE)
_ARTICLE_A = re.compile(r"A\s+[a-z]")


def cue_edits(
    text: str,
    vocabulary: set[str],
    sections: set[str],
    semitones: int,
    target_key: str,
    changes: dict[str, str] | None = None,
    unresolved: dict[str, tuple[str, str]] | None = None,
    bare_letters: bool = True,
    skip: list[tuple[int, int]] | None = None,
) -> list[tuple[int, int, str]]:
    """Edits for chord references inside a sentence, e.g. a performance cue.

    `skip` holds spans another rule has already moved (a note's own bars, a key
    named in words, a bass line): words inside them are neither edited again nor
    reported as left behind.

    A cue like "Don't play G/B when going to C3" names a chord the chart really
    uses, and left alone it points at a chord that no longer exists after
    transposing. Rewriting prose is risky though, so three things must all hold:
    the token must be a distinctive chord (never a bare letter), it must actually
    appear in this chart's bars, and it must not be one of the chart's own section
    shorthands.

    Whatever fails those tests is recorded in `unresolved` with the reason, so a
    chord reference left in the old key is surfaced rather than quietly dropped.

    `bare_letters` is the caller saying how sure it is that this line is prose
    *about* the music rather than the song itself. A single letter is the whole
    risk here: the instruction words that license one -- beat, hold, play, end,
    only, first, last -- are ordinary English and common in worship lyrics, so
    "A heart that beats for You" reads as an instruction naming the chord A.
    A caller reading a document knows which paragraphs are its chart furniture
    and keeps the default; one handed every line of a song turns it off, and
    settles for the chords no English word can be mistaken for.
    """
    if changes is None:
        changes = {}
    edits: list[tuple[int, int, str]] = []

    for match in re.finditer(r"\S+", text):
        core = match.group(0).strip(_CUE_TRIM)
        if not core or not is_chord(core):
            continue
        if skip and any(match.start() < e and match.end() > s for s, e in skip):
            continue

        start = match.start() + match.group(0).index(core)
        end = start + len(core)
        said = _SAID.match(text, end) is not None and (
            core != "A" or text[:start].endswith(("“", '"')))
        bar_of = said or core in vocabulary and (
            _BAR_OF.search(text[:start]) is not None
            # "use Bb C at *": straight after a chord that is no word, so a chord too.
            or any(text[:start].rstrip().endswith(" " + c) and text[:start].endswith(" ")
                   for c in vocabulary if len(c) > 1 and c not in sections)
        )
        if core in sections and core in vocabulary and not bar_of:
            _note(unresolved, core, "section", text)
            continue
        if core in sections and not bar_of:
            continue  # purely a section reference; nothing musical about it
        # A bare note with a sharp or flat is no word either -- but "the Youtube is
        # sung in Bb" is the recording's key, and stays.
        bare_note = not is_distinctive_chord(core)
        if bare_note and len(core) > 1 and core in vocabulary:
            if re.search(r"\bin\s+$", text[:start]) and _RECORDING.search(text):
                continue
            bare_note = False
        if bare_note and not bar_of:
            # A bare letter is a word as often as a chord, so it is only even
            # considered where the line reads as an instruction -- otherwise
            # every lyric beginning with "A" would be a candidate.
            if not bare_letters or not _INSTRUCTION.search(text):
                continue
            # "A heart that beats compassion" is a lyric: a capital A opening a
            # sentence before a lowercase word is the article. A cue names its
            # chord mid-sentence ("hold A for 2 beats"), so that is unaffected.
            if core == "A" and _ARTICLE_A.match(text, start) and (
                not text[:start].strip()
                or text[:start].rstrip()[-1] in ".!?:;“\"("
            ):
                continue
            # Inside an instruction, a bare letter naming a chord the bars
            # really use is a chord reference and moves with them: "extra 4/4
            # bar of G" means that bar, and one chart's "*Replace with D to
            # transpose" is the pivot into its modulated chorus -- left behind,
            # both name a chord the transposed chart no longer contains.
            if core not in vocabulary:
                _note(unresolved, core, "bare", text)
                continue
        # "Play “Em” instead of “G”": a substitute chord need not be in the bars, and
        # one quoted in an instruction is a chord however rarely it is played.
        elif core not in vocabulary and not said and not (
            text[:start].count("“") > text[:start].count("”") and _INSTRUCTION.search(text)
        ):
            _note(unresolved, core, "unknown", text)
            continue
        new_core = transpose_chord(core, semitones, target_key)
        if new_core == core:
            continue
        changes[core] = new_core
        edits.append((start, start + len(core), new_core))
    return edits
