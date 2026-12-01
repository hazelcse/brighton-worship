"""Chord parsing and transposition.

Pure module: no file I/O, no Word, no knowledge of any document format. Everything
here operates on plain strings, which is what makes it exhaustively unit-testable.
"""

from __future__ import annotations

import re

# Unicode accidentals occasionally paste in from song sites; normalise on input.
_UNICODE_ACCIDENTALS = {"♯": "#", "♭": "b"}

PITCH_CLASS = {
    "C": 0, "B#": 0,
    "C#": 1, "Db": 1,
    "D": 2,
    "D#": 3, "Eb": 3,
    "E": 4, "Fb": 4,
    "F": 5, "E#": 5,
    "F#": 6, "Gb": 6,
    "G": 7,
    "G#": 8, "Ab": 8,
    "A": 9,
    "A#": 10, "Bb": 10,
    "B": 11, "Cb": 11,
}

SHARP_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
FLAT_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]

# Keys whose accidentals are written as flats. Anything else is spelled with sharps.
# This is the whole reason a transposed chart reads as "Bb" rather than "A#".
#
# C has no key signature either way, so it has to be assigned. Flats, because the
# chromatic chord that actually turns up is the flat-seventh: two real charts here
# use a bVII (F in G, D in E), and moved to C both become Bb -- which is how the
# C-Bb-F-G progression is universally written. A sharp root in C is far rarer.
FLAT_KEYS = {"C", "F", "Bb", "Eb", "Ab", "Db", "Gb", "Cb"}

# One name per pitch class, spelled the way a worship chart writes it. This list
# is **indexed by pitch class**, so it must stay twelve long and in chromatic
# order: `source.apply_capo` reads `COMMON_KEYS[sounding]` to name the key a capo
# puts a song in, and `key_warning` scores each candidate exactly once. Offering
# both spellings here would score every key twice and break that indexing.
COMMON_KEYS = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]

# What the key picker offers: both spellings of every black key, kept beside each
# other. D# and Eb are the same pitch and transpose by the same interval -- what
# differs is how every chord in the chart is then spelled, since `_spell` reads
# the target key to decide (`FLAT_KEYS`). Picking Eb gives "Eb | Cm | Ab | Bb";
# picking D# gives "D# | Cm | G# | A#". Both are right, and which one a band
# wants to read is not something this tool should decide for them.
#
# Deliberately not offered: Cb, B#, Fb and E#. They are real spellings, and
# `is_valid_key` still accepts them, but no chord chart is written in them --
# they would be four more buttons nobody presses.
SELECTABLE_KEYS = [
    "C", "Db", "C#", "D", "Eb", "D#", "E", "F", "F#", "Gb",
    "G", "Ab", "G#", "A", "Bb", "A#", "B",
]

# Quality suffix atoms. A whitelist (rather than a permissive ".*") is what stops
# ordinary English words being read as chords: "Add" would parse as root A + "dd",
# and "dd" matches nothing here, so it is correctly rejected. Longer alternatives
# must precede their prefixes -- "maj" before "m", "add"/"aug" before nothing.
# "ma" is here for "Gma7", a shorthand for Gmaj7 that one chart uses, and it must
# be followed by a digit -- that is the only way it is ever written. Without that
# guard "Emma" parses as a chord (m + ma), quietly weakening the whole defence
# against reading English as chord names.
# "no"/"omit" likewise only before a digit: "Bb2(no3)", a chord without its third.
# Unparsed, it stayed in the old key while the F bars around it moved.
# "-" and "," likewise only before a digit: "Em7-5" (half-diminished, 7 charts)
# and "Dadd4,9". Unparsed, both stayed in the old key; a bare "-" is a held beat
# and "A," a word in a sentence, and neither is followed by a digit.
# A letter "o" is diminished typed without the degree sign: "C#o" (4 charts).
# Only straight after a sharp or flat, or before a digit, so "Go" and "Do" are
# still words, never chords.
_QUAL_ATOM = (
    r"(?:maj|Maj|MAJ|(?:ma|Ma|MA|mi|Mi|no|omit|-|,)(?=\d)|min|Min|dim|Dim|aug|Aug|sus|Sus"
    r"|(?<=[#b])o(?![a-z])|o(?=\d)"
    r"|add|Add|alt|m|M|\d+|#|b|\+|\(|\)|°|ø|Δ)"
)

# Root-greedy, so "B7b9" is root B with quality "7b9" (not root Bb), and "Bbm7b5"
# is root Bb with quality "m7b5".
#
# A second accidental is accepted only when a digit does not follow it. That admits
# the occasional typo -- one chart writes "G7/Bb#", where flat-then-sharp cancels to
# B natural, correctly, since B is the third of G7 -- without misreading "Bbb9" as a
# double-flat root when it plainly means Bb with a flat ninth. Getting this wrong is
# not cosmetic: an unparsed chord is left in the old key while everything around it
# moves.
_NOTE = r"[A-G][#b]?(?:[#b](?!\d))?"

CHORD_RE = re.compile(
    rf"^(?P<root>{_NOTE})(?P<qual>{_QUAL_ATOM}*)(?:/(?P<bass>{_NOTE}))?$"
)


_LETTER = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def pitch_of(note: str) -> int:
    """Pitch class of a note name, however many accidentals it carries."""
    pitch = _LETTER[note[0]]
    for accidental in note[1:]:
        pitch += 1 if accidental == "#" else -1
    return pitch % 12


# A slash chord typed with a backslash: "C\E" for "C/E". One chart writes it that
# way in a bar that spells "D/F#" and "G/B" correctly two tokens later, so it is a
# slip of the finger rather than notation. It matters because the alternative is
# silence: an unparsed chord is left in the old key while the bar around it moves.
#
# Deliberately anchored to the exact shape of a slash chord, so it cannot touch a
# lone backslash, which is a held beat and must survive untouched (grid.py).
_BACKSLASH_BASS = re.compile(r"^([A-G][#b]{0,2})\\([A-G][#b]{0,2})$")


def normalise(token: str) -> str:
    """Fold unicode sharp/flat signs down to ASCII, and a slash chord's slash."""
    for uni, ascii_ in _UNICODE_ACCIDENTALS.items():
        token = token.replace(uni, ascii_)
    return _BACKSLASH_BASS.sub(r"\1/\2", token)


def is_chord(token: str) -> bool:
    """True if the token is a playable chord symbol."""
    return CHORD_RE.match(normalise(token)) is not None


def semitones_between(from_key: str, to_key: str) -> int:
    """Upward interval in semitones from one key to another (0-11)."""
    a = pitch_of(normalise(from_key))
    b = pitch_of(normalise(to_key))
    return (b - a) % 12


def _plain(pitch: int, target_key: str) -> str:
    """The key's own sharp or flat name for a pitch: the fallback spelling."""
    names = FLAT_NAMES if normalise(target_key) in FLAT_KEYS else SHARP_NAMES
    return names[pitch % 12]


_LETTERS = "CDEFGAB"

# Semitones above the tonic -> letters above the tonic's letter. The chromatic
# degrees follow how worship charts write borrowed chords: b2, b3, #4, b6, b7.
# One table per key ("G uses sharps") wrote the bIII and bVI of G as A# and D#,
# and the #4 of C (the D/F# that walks to G) as Gb: same pitch, wrong name, and
# exactly the kind a sight-reader stumbles on. 319 chords in the cleaned-up
# charts, moved to G, A, C, D and F.
_DEGREE_STEPS = {0: 0, 1: 1, 2: 1, 3: 2, 4: 2, 5: 3, 6: 3, 7: 4, 8: 5, 9: 5, 10: 6, 11: 6}

# A bass that is one of the chord's own notes takes its letter from the chord's
# root: the 3rd of B is D#, not Eb, wherever B appears. Semitones above the root
# -> letters above the root's letter.
_CHORD_TONE_STEPS = {3: 2, 4: 2, 7: 4, 10: 6, 11: 6}


def _named(letter: str, pitch: int) -> str | None:
    """The letter with the accidental that makes it this pitch, if one will do."""
    diff = (pitch - _LETTER[letter] + 6) % 12 - 6
    if diff not in (-1, 0, 1):
        return None  # would need a double sharp or flat
    name = letter + {0: "", 1: "#", -1: "b"}[diff]
    # E#, B#, Fb and Cb are correct but read as typos on a chord chart.
    return {"E#": "F", "B#": "C", "Fb": "E", "Cb": "B"}.get(name, name)


def _spell(pitch: int, target_key: str) -> str:
    """Spell a note by its scale degree in the target key: Bb (not A#) in G."""
    pitch %= 12
    key = normalise(target_key)
    tonic = pitch_of(key)
    letter = _LETTERS[(_LETTERS.index(key[0]) + _DEGREE_STEPS[(pitch - tonic) % 12]) % 7]
    return _named(letter, pitch) or _plain(pitch, target_key)


def _spell_bass(pitch: int, root: str, target_key: str) -> str:
    """A slash chord's bass: a chord tone is named from the root (B/D#, D/F#)."""
    pitch %= 12
    steps = _CHORD_TONE_STEPS.get((pitch - pitch_of(root)) % 12)
    if steps is not None:
        name = _named(_LETTERS[(_LETTERS.index(root[0]) + steps) % 7], pitch)
        if name:
            return name
    return _spell(pitch, target_key)


# Scale degrees of a major key, and which of them are normally minor chords.
_MAJOR_DEGREES = {0, 2, 4, 5, 7, 9, 11}
_MINOR_DEGREES = {2, 4, 9, 11}  # ii, iii, vi, vii


def _is_minor(quality: str) -> bool:
    return quality[:1] in ("m", "-") and not quality.startswith("maj")


def detect_key_from_chords(chords: list[str]) -> str | None:
    """Work out a chart's key from the chords themselves.

    The chords are the ground truth: a title and a filename can disagree with each
    other, and one of them can simply be wrong, but what the band plays cannot be.

    Each candidate tonic is scored on how well the chords fit its major scale --
    both the roots *and* their qualities, since root membership alone cannot tell E
    major from D major (both contain A, B, C# and E; only the qualities differ).
    Starting and especially ending on the tonic break the remaining ties.
    """
    parsed = _parse_all(chords)
    if not parsed:
        return None

    best = max(range(12), key=lambda tonic: _score_tonic(parsed, tonic))
    flats = sum("b" in m.group("root") for m in parsed)
    sharps = sum("#" in m.group("root") for m in parsed)
    names = FLAT_NAMES if flats > sharps else SHARP_NAMES
    return names[best]


def _parse_all(chords: list[str]) -> list[re.Match]:
    return [m for m in (CHORD_RE.match(normalise(c)) for c in chords) if m]


def _score_tonic(parsed: list[re.Match], tonic: int) -> int:
    score = 0
    for m in parsed:
        degree = (pitch_of(m.group("root")) - tonic) % 12
        if degree not in _MAJOR_DEGREES:
            score -= 2  # out of key
            continue
        score += 3
        if (degree in _MINOR_DEGREES) == _is_minor(m.group("qual")):
            score += 2  # the quality agrees with the degree too
    if pitch_of(parsed[0].group("root")) == tonic:
        score += 2
    if pitch_of(parsed[-1].group("root")) == tonic:
        score += 4  # songs overwhelmingly end on the tonic
    return score


def key_fit(chords: list[str], key: str) -> int:
    """How well a set of chords fits a given key. Higher is better.

    Used to arbitrate when a chart's title and filename claim different keys: the
    question is only which of *those two* the chords support, which is a far easier
    call than naming the key outright.
    """
    parsed = _parse_all(chords)
    if not parsed:
        return 0
    return _score_tonic(parsed, pitch_of(normalise(key)))


def transpose_chord(token: str, semitones: int, target_key: str) -> str:
    """Transpose one chord symbol. Non-chords are returned untouched.

    The quality suffix is carried across verbatim and never regenerated, so "G2",
    "A4", "Asus" and "maj7" survive exactly as the chart author wrote them.
    """
    m = CHORD_RE.match(normalise(token))
    if m is None:
        return token

    root = _spell(pitch_of(m.group("root")) + semitones, target_key)
    quality = m.group("qual")
    # "o" is read as diminished only straight after a sharp or flat ("C#o"); on a
    # natural root it is a word ("Go"). Moved onto a natural note it is spelled
    # out, so the chord is still read the next time the chart changes key.
    if re.match(r"o(?!\d)", quality) and root[-1] not in "#b":
        quality = "dim" + quality[1:]
    out = root + quality
    if m.group("bass"):
        out += "/" + _spell_bass(pitch_of(m.group("bass")) + semitones, root, target_key)
    return out


def odd_note(note: str) -> bool:
    """A note spelled with two or more accidentals, e.g. "Bb#".

    Understood (flat then sharp cancels to a natural) but almost certainly a typo,
    so it is worth showing to whoever maintains the chart.
    """
    return len(note) > 2


def chord_anomaly(token: str) -> str | None:
    """The oddly-spelled note inside a chord, if there is one."""
    m = CHORD_RE.match(normalise(token))
    if m is None:
        return None
    for part in ("root", "bass"):
        note = m.group(part)
        if note and odd_note(note):
            return note
    return None


# How musicians name the distance between two keys.
INTERVAL_NAMES = {
    0: "unison", 1: "minor 2nd", 2: "major 2nd", 3: "minor 3rd",
    4: "major 3rd", 5: "perfect 4th", 6: "tritone", 7: "perfect 5th",
    8: "minor 6th", 9: "major 6th", 10: "minor 7th", 11: "major 7th",
}


def signed_shift(semitones: int) -> int:
    """The same move expressed in the shorter direction.

    Transposing D to C is 10 semitones up, but every musician reads it as two down.
    """
    shift = semitones % 12
    return shift - 12 if shift > 6 else shift


def interval_name(semitones: int) -> str:
    return INTERVAL_NAMES[abs(semitones) % 12]


def describe_shift(semitones: int) -> str:
    """A human sentence for the move, e.g. "up 3 semitones (a minor 3rd)"."""
    shift = signed_shift(semitones)
    if shift == 0:
        return "same key"
    direction = "up" if shift > 0 else "down"
    count = abs(shift)
    plural = "" if count == 1 else "s"
    return f"{direction} {count} semitone{plural} (a {interval_name(count)})"


def is_distinctive_chord(token: str) -> bool:
    """A chord that could not be an English word or a section shorthand on its own.

    Bare letters are excluded: "A" and "C" are words and initials as often as they
    are chords, and inside prose there is nothing to disambiguate them.
    """
    m = CHORD_RE.match(normalise(token))
    return m is not None and bool(m.group("qual") or m.group("bass"))
