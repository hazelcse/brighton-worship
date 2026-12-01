"""The Word adapter: reading chords out of a .docx and writing them back in place.

Everything that knows about Word lives here; the music theory in `chords` and the
layout handling in `grid` stay format-agnostic.

Two details of these charts drive the whole module:

* **The grid is never where you expect.** One sample keeps it in a table cell,
  another in a floating text box. `Document.paragraphs` returns neither, and
  missing it is invisible: the file transposes, the title updates, and not one
  chord changes. So paragraphs are gathered by walking the XML tree instead.
* Runs are heavily fragmented -- a four-bar line came back as thirteen runs, with
  chords split from their own padding ('|  ', '  Asus', '\\t|     ', ' Em7') -- so
  matching on `run.text` cannot work. Text is concatenated across the paragraph,
  transposed as one string, then written back into the runs it came from.
"""

from __future__ import annotations

import copy
import re
from collections.abc import Iterator
from pathlib import Path

from docx.document import Document as DocxDocument
from docx.enum.text import WD_COLOR_INDEX
from docx.oxml.ns import qn
from docx.text.paragraph import Paragraph
from docx.text.run import Run

from .chords import (
    COMMON_KEYS,
    PITCH_CLASS,
    SHARP_NAMES,
    chord_anomaly,
    detect_key_from_chords,
    is_chord,
    key_fit,
    normalise,
    pitch_of,
    transpose_chord,
)
from .grid import (
    SECTION_WORD,
    _split_token,
    bass_note_edits,
    bass_notes,
    chord_lines_in,
    chord_tokens,
    cue_edits,
    embedded_bar_edits,
    embedded_bars,
    first_chord,
    glued_riff,
    glued_riff_edits,
    is_chord_line,
    is_structural,
    joined_chords,
    looks_like_an_unread_grid,
    named_key_edits,
    paragraph_edits,
    quoted_note_edits,
    quoted_notes,
    section_abbreviations,
    strip_asides,
)

# A key in parentheses, as it appears in both the title and the filename:
# "The king is in the room (D)" / "The King Is In The Room (D) 98.docx"
#
# Lowercase counts. One chart's title is literally "Give me jesus (a)" -- it only
# *looks* like "(A)" because the paragraph is formatted all-caps -- and a
# case-sensitive pattern missed it entirely, leaving the heading claiming the old
# key while every chord underneath had moved.
KEY_IN_PARENS = re.compile(r"\(([A-Ga-g][#b]?)\)")

# The chart's own key label. Two forms occur: "Key: G Major", and a bare "G Major"
# on its own line -- one real chart writes only the latter, and missing it leaves a
# chart titled (F) still claiming G Major two lines down.
# The key ends at a word boundary -- or straight after a sharp. "#" is not a word
# character, so "F#" followed by a space has no boundary after it, and `\b` alone
# made the match back off to "F": "Key: F#" read as F, a semitone out, and was
# rewritten "Key: G#" when moved to G.
_KEY_END = r"(?:\b|(?<=#))"
KEY_LABEL = re.compile(rf"\bKey\b\s*(?:of\s+)?[:\-–—]?\s*([A-G][#b]?){_KEY_END}")
BARE_KEY_LABEL = re.compile(r"^\s*([A-G][#b]?)\s+(?:Major|Minor|maj|min)\b", re.IGNORECASE)

# The second key of a label naming a range: "Key: F - G", a song that starts in
# F and modulates to G. Only ever looked for *after* a KEY_LABEL match, so the
# dash here cannot be confused with the one in "Key - G".
KEY_LABEL_RANGE = re.compile(rf"\s*[-–—]\s*([A-G][#b]?){_KEY_END}")

# ...whereas "Original Key: C# (Male)" records the artist's recording and stays put.
ORIGINAL_KEY = re.compile(r"\boriginal\s+key\b", re.IGNORECASE)


MC_FALLBACK = "{http://schemas.openxmlformats.org/markup-compatibility/2006}Fallback"


def _in_fallback(paragraph: Paragraph) -> bool:
    """Is this paragraph Word's duplicate copy of a text box?

    Word stores a text box twice — an `mc:Choice` for modern readers and an
    `mc:Fallback` for old ones. Both must be *edited*, or the two copies would
    disagree, but only one should be *counted*.
    """
    return any(ancestor.tag == MC_FALLBACK for ancestor in paragraph._p.iterancestors())


def _paragraphs_in(element, doc: DocxDocument) -> Iterator[Paragraph]:
    """Every w:p anywhere beneath an element, however deeply nested."""
    for p in element.iter(qn("w:p")):
        yield Paragraph(p, doc)


def iter_paragraphs(doc: DocxDocument) -> Iterator[Paragraph]:
    """Every paragraph in the document, wherever it hides.

    This walks the XML tree rather than python-docx's containers, because charts
    keep their chord grid in wildly different places: one sample has it in a table
    cell, another in a floating **text box** (`w:txbxContent`, inside `w:drawing`
    or the `w:pict` fallback). `Document.paragraphs` sees neither, and a
    table-only walk still misses the text box -- which looks exactly like a
    successful run that transposes nothing at all.

    A text box is anchored inside a run, so its paragraphs are nested within an
    outer paragraph. Both are yielded, but `Run.text` only reads a run's direct
    children, so the outer paragraph never sees the text box's text and no content
    is visited twice.
    """
    yield from _paragraphs_in(doc.element.body, doc)
    for section in doc.sections:
        yield from _paragraphs_in(section.header._element, doc)
        yield from _paragraphs_in(section.footer._element, doc)


def paragraph_text(paragraph: Paragraph) -> str:
    """Paragraph text assembled from its runs, with tabs as '\\t'.

    Deliberately not `Paragraph.text`: offsets must line up with the runs that will
    be written back to, so both sides have to be built the same way.
    """
    return "".join(run.text for run in paragraph.runs)


def apply_edits_to_runs(
    paragraph: Paragraph, edits: list[tuple[int, int, str]]
) -> list[tuple[int, int, int]]:
    """Write edit spans back into the runs they came from.

    Returns, for each edit, the (run index, offset within that run, length) where
    its replacement landed, so callers can reach the text they just wrote.

    The entire replacement goes into the *first* run an edit touches, and any
    further runs it covers give up their share. That keeps the first run's
    formatting -- correct here, because a chord is styled uniformly. No run is
    created, deleted or reordered, and styles.xml is never touched, which is what
    guarantees fonts, sizes and margins come through unchanged.
    """
    runs = paragraph.runs
    if not runs:
        return []

    spans: list[tuple[int, int]] = []
    position = 0
    for run in runs:
        length = len(run.text)
        spans.append((position, position + length))
        position += length

    updated = [run.text for run in runs]

    landed: list[tuple[int, int, int]] = []

    # Right to left, so offsets into each run stay valid as we rewrite it.
    for start, end, replacement in sorted(edits, reverse=True):
        first = True
        for i, (run_start, run_end) in enumerate(spans):
            if run_end <= start or run_start >= end:
                continue
            local_start = max(start, run_start) - run_start
            local_end = min(end, run_end) - run_start
            if first:
                updated[i] = updated[i][:local_start] + replacement + updated[i][local_end:]
                landed.append((i, local_start, len(replacement)))
                first = False
            else:
                updated[i] = updated[i][:local_start] + updated[i][local_end:]

    for run, text in zip(runs, updated, strict=True):
        if run.text != text:
            run.text = text

    return landed


def find_key_paragraph(doc: DocxDocument) -> tuple[Paragraph | None, re.Match | None]:
    """The paragraph carrying the chart's key in parentheses, e.g. the title.

    Chord lines are skipped so a bar can never be mistaken for the title, and
    "Original Key: Bb (Male)" cannot match because "(Male)" is not a key.

    This is also where `retitle()` finds the exact text to rewrite after a
    transposition, so it must keep returning the *title's* occurrence and
    nothing else. Whether "(X)" found here is trustworthy as the chart's actual
    key is a separate question -- see `stated_key_label` for the case where it
    is not.

    A paragraph naming a section is never the title. Charts that modulate
    annotate the part that moves -- "Chorus (G)", or a running order reading
    "> Intro > Chorus > Bridge x3 > Chorus (F) > End" -- and those keys belong
    to a *section*, not to the chart. Rewritten as if they were the title they
    come out saying the wrong thing entirely: transposing D to C turned
    "Chorus (F)" into "Chorus (C)", when that chorus had moved to Eb. Keys
    written against a section are left exactly as the author put them.
    """
    for paragraph in iter_paragraphs(doc):
        text = paragraph_text(paragraph)
        if not text.strip() or is_chord_line(text) or SECTION_WORD.search(text):
            continue
        match = KEY_IN_PARENS.search(text)
        if match:
            return paragraph, match
    return None, None


def stated_key_label(doc: DocxDocument) -> str | None:
    """The chart's key from an explicit "Key: X" body line, if it states one.

    Charts translated from Chinese sheets state their key this way instead of in
    the title -- sometimes as a range for a song that modulates, "Key: F - G" --
    and never put "(Key)" in the title at all. Where they do also carry a bare
    "(X)" somewhere in the body, it is usually not the chart's key: a modulating
    song is commonly annotated "Chorus (G)", meaning that section is now in G,
    which `find_key_paragraph`'s generic search cannot tell apart from a title.
    Read as the title there, "(G)" silently detected one real chart a major
    third away from where it actually starts, with no notice raised, because a
    match was already found and the chords were never consulted.

    A deliberate "Key:" statement does not have that ambiguity, so where one
    exists it is taken over any "(X)" found elsewhere. "Original Key: X" is
    excluded: that records the recording's key, a different fact that must
    never be transposed (`ORIGINAL_KEY`).

    A label written against a section is skipped for the same reason as in
    `find_key_paragraph`: "Verse (Key: A):" says where a modulating song goes,
    not where it starts. It used to be harmless only by position -- the chart's
    own "Key: G" line came first on the page -- and a chart rebuilt with its
    grid above everything else read as A.
    """
    for paragraph in iter_paragraphs(doc):
        text = paragraph_text(paragraph)
        if (not text.strip() or is_chord_line(text) or ORIGINAL_KEY.search(text)
                or SECTION_WORD.search(text)):
            continue
        match = KEY_LABEL.search(text)
        if match:
            return match.group(1).capitalize()
    return None


def chords_in(doc: DocxDocument) -> list[str]:
    """Every chord symbol in the chart, in reading order.

    Word's duplicate copy of a text box is skipped, so a chord is not counted twice.
    """
    out: list[str] = []
    for paragraph in iter_paragraphs(doc):
        if _in_fallback(paragraph):
            continue
        for line in chord_lines_in(paragraph_text(paragraph)):
            out.extend(chord_tokens(line))
    return out


def key_is_stated(doc: DocxDocument, filename: str = "") -> bool:
    """Does the chart say what key it is in, or must it be inferred?

    Inference from chords alone is a heuristic -- D-G-Bm fits D and G equally --
    so a chart that never states its key deserves a second look.
    """
    _, match = find_key_paragraph(doc)
    return (
        bool(match)
        or bool(KEY_IN_PARENS.search(filename))
        or stated_key_label(doc) is not None
    )


def detect_key(doc: DocxDocument, filename: str = "") -> str | None:
    """The chart's current key.

    A deliberate "Key: X" statement in the body is trusted outright, ahead of
    the title/filename arbitration below: it is how a chart translated from a
    Chinese sheet states its key, and unlike a bare "(X)" it cannot be mistaken
    for something else that merely happens to look like one (`stated_key_label`).

    Failing that, title and filename usually agree, and when they do they are
    taken at their word. When they *disagree* one of them is simply wrong, and
    the chords are the only source that cannot be — so they arbitrate. Note the
    question put to them is not "what key is this?" but "which of these two?",
    a far easier call: a chart of D, G and Bm fits D and G equally well, but
    almost nothing fits both of two conflicting labels.

    The title is not corrected here; transposing rewrites it (and the filename)
    to the resolved key anyway, so a mislabelled chart comes out right.
    """
    label_key = stated_key_label(doc)
    if label_key:
        return label_key

    _, match = find_key_paragraph(doc)
    title_key = match.group(1).capitalize() if match else None

    match = KEY_IN_PARENS.search(filename)
    file_key = match.group(1).capitalize() if match else None

    if title_key and file_key and pitch_of(normalise(title_key)) != pitch_of(
        normalise(file_key)
    ):
        chords = chords_in(doc)
        if chords:
            return max((title_key, file_key), key=lambda k: key_fit(chords, k))

    if title_key:
        return title_key
    if file_key:
        return file_key

    chords = chords_in(doc)
    return detect_key_from_chords(chords) if chords else None


def _isolate_run(paragraph: Paragraph, index: int, start: int, end: int) -> Run:
    """Split a run so that text[start:end] occupies a run of its own, and return it.

    The pieces are deep copies of the original, so every formatting property is
    carried across unchanged and only the isolated slice can then be altered.
    """
    run = paragraph.runs[index]
    text = run.text
    before, middle, after = text[:start], text[start:end], text[end:]
    if not before and not after:
        return run

    element = run._r
    head = copy.deepcopy(element) if before else None
    tail = copy.deepcopy(element) if after else None

    if tail is not None:
        element.addnext(tail)
        Run(tail, paragraph).text = after
    if head is not None:
        element.addprevious(head)
        Run(head, paragraph).text = before
    Run(element, paragraph).text = middle
    return Run(element, paragraph)


def retitle(doc: DocxDocument, new_key: str) -> bool:
    """Rewrite the key in the title, so the chart is not labelled with the old one.

    Titles are often set in all-caps, which turns a flat key into a second capital:
    "Bb" renders as "BB", reading as two B naturals rather than B flat. Where that
    happens the key is given a run of its own with all-caps switched off, so it
    reads "Bb" inside an otherwise capitalised title. Sharps need no such care --
    "F#" is unaffected by capitalisation.
    """
    paragraph, match = find_key_paragraph(doc)
    if paragraph is None or match is None:
        return False
    _write_key(paragraph, match.start(1), match.end(1), new_key)
    return True


def _write_key(paragraph: Paragraph, start: int, end: int, new_key: str) -> None:
    """Replace a key in a paragraph, keeping a flat readable under all-caps."""
    landed = apply_edits_to_runs(paragraph, [(start, end, new_key)])
    if "b" not in new_key:
        return  # capitalisation cannot garble "F#" or a natural
    for index, offset, length in landed:
        run = paragraph.runs[index]
        if run.font.all_caps or run.font.small_caps:
            key_run = _isolate_run(paragraph, index, offset, offset + length)
            key_run.font.all_caps = False
            key_run.font.small_caps = False


def relabel_key(doc: DocxDocument, new_key: str, semitones: int = 0) -> int:
    """Update every "Key: G Major" label inside the chart, returning how many changed.

    Charts often restate their key in the body. That label describes the chart, so
    it moves with the transposition -- unlike "Original Key: C# (Male)", which
    records the artist's recording and stays put. The mode ("Major"/"Minor") is
    left alone, since transposing does not change it.

    Every label is moved *by the interval*, not overwritten with the target key,
    because a chart can carry more than one and they are not all the same key:

    - "Key: F - G" names a song that starts in F and modulates to G. Overwriting
      both made it "Key: G - G". Each end moves, so it becomes "Key: G - A".
    - One chart is the same song written out twice, "Key: C" over one copy and
      "Key: D" over the other. Overwriting both claimed G for a copy that had
      moved to A.

    The first label found is the chart's own key, so it fixes the interval for
    the rest -- which also keeps a mislabelled chart being corrected outright,
    since `transpose_document` resolves the target from the chords first.
    """
    changed = 0
    shift: int | None = None
    seen_chords = False
    for paragraph in iter_paragraphs(doc):
        text = paragraph_text(paragraph)
        if ORIGINAL_KEY.search(text):
            continue
        match = KEY_LABEL.search(text) or BARE_KEY_LABEL.match(text)
        if not match:
            seen_chords = seen_chords or bool(chord_lines_in(text))
            continue

        # The first label is the one the target key was chosen against; every
        # later one keeps its distance from it. Only while no bars have gone by,
        # though: a label first met *after* chords heads a later copy or section.
        # 敬拜的心 is in E with a second copy under "D Major"; taken for the
        # chart's own label, that heading was written over with the target key
        # (F#) when the copy it heads had moved to E.
        if shift is None and not seen_chords:
            shift = semitones
            replacement = new_key
        else:
            shift = semitones if shift is None else shift
            replacement = transpose_chord(match.group(1), shift, new_key)

        edits = [(match.start(1), match.end(1), replacement)]
        # "Key: F - G": the far end of a range moves by the same interval.
        span = KEY_LABEL_RANGE.match(text, match.end(1))
        if span:
            edits.append(
                (span.start(1), span.end(1),
                 transpose_chord(span.group(1), shift, new_key))
            )

        for start, end, value in reversed(edits):
            _write_key(paragraph, start, end, value)
        changed += 1
    return changed


# The other naming convention in the corpus: the key glued to the tempo, with no
# parentheses -- "敬拜你 G073 44.docx" is G at 73bpm, and "我全然献上 D-F072 44.docx"
# starts in D and modulates to F at 72bpm. Only consulted when there is no "(Key)"
# to rewrite, so an English filename can never reach it: it needs the digits flush
# against the key letter, which "(D) 98" does not have.
FILENAME_KEY_TEMPO = re.compile(r"(?<![A-Za-z])([A-G][#b]?)(?:-([A-G][#b]?))?(\d{2,3})(?![\d])")


def transposed_filename(filename: str, new_key: str, semitones: int = 0) -> str:
    """"... (D) 98.docx" -> "... (F) 98.docx", leaving the tempo alone.

    The keyless-parenthesis convention is rewritten in place too, both ends of a
    modulating song's range moving by the same interval so the name keeps saying
    what the chart does: "我全然献上 D-F072" transposed to C becomes "C-Eb072".
    Appending "(C)" instead would leave the old keys sitting in the filename.
    """
    stem, dot, extension = filename.rpartition(".")
    if not dot:
        stem, extension = filename, ""

    if KEY_IN_PARENS.search(stem):
        stem = KEY_IN_PARENS.sub(f"({new_key})", stem, count=1)
    elif FILENAME_KEY_TEMPO.search(stem):
        def _move(match: re.Match) -> str:
            # The first key is where the chart now starts; the second keeps its
            # distance from it, so the range still describes the same modulation.
            second = match.group(2)
            tail = f"-{transpose_chord(second, semitones, new_key)}" if second else ""
            return f"{new_key}{tail}{match.group(3)}"

        stem = FILENAME_KEY_TEMPO.sub(_move, stem, count=1)
    else:
        stem = f"{stem} ({new_key})"
    return f"{stem}{dot}{extension}" if dot else stem


# "[A Major]" over a grid: reads as a chord line, but it names the key that part
# is in, and must move by the interval like "Chorus (F)".
_KEY_HEADING = re.compile(
    r"^\s*[\[(]?\s*[A-G][#b]?\s+(?:major|minor)\s*[\])]?\s*:?\s*$", re.IGNORECASE)


def _key_label_line(line: str) -> bool:
    """A "Key: G" label (moved by `relabel_key`) or an "Original Key" (never moved)."""
    return bool(KEY_LABEL.search(line) or BARE_KEY_LABEL.match(line)
                or ORIGINAL_KEY.search(line))


def _owned_elsewhere(line: str) -> bool:
    """Lines whose key is another pass's job: the title, and key labels.

    Without this the title's own "(G)" is reported as an unresolved chord reference
    on every chart, which is exactly the kind of noise that gets a warnings panel
    ignored.
    """
    return bool(
        KEY_IN_PARENS.search(line)
        or KEY_LABEL.search(line)
        or BARE_KEY_LABEL.match(line)
        or ORIGINAL_KEY.search(line)
    )


def headings_in(doc: DocxDocument) -> list[str]:
    """Lines that genuinely name a section, e.g. "Chorus 3:" or "Bridge".

    Deliberately strict. An earlier, looser rule counted any short non-chord line,
    which harvested single letters out of the lyrics and built a section set of
    A, B, C, F, G, H... Every one of those would then suppress a real chord
    reference in a cue, which is worse than having no section list at all.
    """
    out: list[str] = []
    for paragraph in iter_paragraphs(doc):
        if _in_fallback(paragraph):
            continue
        for line in paragraph_text(paragraph).split("\n"):
            stripped = line.strip()
            if not stripped or is_chord_line(line):
                continue
            # Must name a section, and be short enough not to be a sentence about
            # one -- "Verse 2 to Chorus, extra 4/4 bar of G" is a cue, not a heading.
            if len(stripped) <= 32 and SECTION_WORD.search(stripped):
                out.append(stripped)
    return out


# "Take You At Your Word (G) - 115" -> "Take You At Your Word". Everything from the
# key onwards is the key and the tempo, neither of which belongs in a song's name.
_NAME_BEFORE_KEY = re.compile(r"^(.*?)\s*\([A-G][#b]?\)")


def song_name(doc: DocxDocument, filename: str = "") -> str:
    """The song's name alone, without its key or tempo.

    Taken from the filename in preference to the chart's own heading, because the
    headings are written however the author felt that day -- ALL CAPS in some
    charts, "more like jesus" in others -- while the filenames are consistent.
    """
    stem = Path(filename).stem if filename else ""
    match = _NAME_BEFORE_KEY.match(stem)
    if match and match.group(1).strip():
        return match.group(1).strip()

    paragraph, _ = find_key_paragraph(doc)
    if paragraph is not None:
        heading = KEY_IN_PARENS.sub("", paragraph_text(paragraph)).strip()
        if heading:
            return heading
    return stem.strip(" -")


def set_title_metadata(doc: DocxDocument, filename: str, key: str) -> str:
    """Name the document after the song, so a PDF viewer says what it is showing.

    Word carries a `dc:title` property that is invisible in the body but is what a
    PDF viewer displays as the document name. A chart made by copying an older one
    inherits the original's title: three here still claimed "CAME TO MY RESCUE" or
    "Verse", so the preview announced the wrong song entirely.
    """
    title = f"{song_name(doc, filename)} ({key})"
    doc.core_properties.title = title
    return title


def transpose_document(
    doc: DocxDocument,
    semitones: int,
    target_key: str,
    unresolved: dict[str, tuple[str, str]] | None = None,
) -> dict[str, str]:
    """Transpose every chord line in the document in place.

    Returns the distinct chord substitutions made, for showing the user what changed.
    """
    changes: dict[str, str] = {}
    # A cue like "Don't play G/B when going to C3" names a chord the bars really
    # use, and left alone it points at a chord that stops existing. Rewriting prose
    # needs to know both what this chart plays and what it calls its own sections.
    vocabulary = set(chords_in(doc))
    sections = section_abbreviations(headings_in(doc))
    # The title's key is `retitle`'s to write; every other key named in words
    # ("Chorus (F)", "(Transpose to B)") moves by the interval, below.
    title, title_key = find_key_paragraph(doc)

    for paragraph in iter_paragraphs(doc):
        text = paragraph_text(paragraph)
        edits = paragraph_edits(text, semitones, target_key, changes)
        is_title = title is not None and paragraph._p is title._p

        offset = 0
        for line in text.split("\n"):
            if is_chord_line(line) and not _KEY_HEADING.match(line):
                offset += len(line) + 1
                continue
            # Keys named in a heading or note move with the chart; the "Key:"
            # labels and "Original Key" are `relabel_key`'s, or never move.
            taken: list[tuple[int, int]] = []
            if not _key_label_line(line):
                # Not added to `changes`: that lists the chord substitutions.
                for start, end, new in named_key_edits(line, semitones, target_key):
                    # The title's own "(G)" is `retitle`'s. Any other key it names
                    # moves like one in a note: "God Rest Ye Merry Gentlemen (Em) (G)".
                    if is_title and title_key is not None and (
                        start + offset < title_key.end(1) and end + offset > title_key.start(1)
                    ):
                        continue
                    edits.append((start + offset, end + offset, new))
                    taken.append((start, end))
            if not _owned_elsewhere(line):
                # A note's own bars move like the grid ("replace last bar with
                # | D - Asus A |"), and so does a written bass line ("Bass notes:
                # C D E"); the words around them are read as a cue.
                for span_of, edits_of in ((embedded_bars, embedded_bar_edits),
                                          (bass_notes, bass_note_edits),
                                          (quoted_notes, quoted_note_edits),
                                          (glued_riff, glued_riff_edits)):
                    span = span_of(line)
                    if span:
                        taken.append(span)
                        edits.extend((start + offset, end + offset, new) for start, end, new
                                     in edits_of(line, semitones, target_key, changes))
                # Already moved above: neither edited again nor reported as left.
                edits.extend(
                    (start + offset, end + offset, replacement)
                    for start, end, replacement in cue_edits(
                        line, vocabulary, sections, semitones, target_key,
                        changes, unresolved, skip=taken,
                    )
                )
            offset += len(line) + 1

        if edits:
            apply_edits_to_runs(paragraph, edits)

    # Longer chord names make lines wrap, and a fixed-height box clips whatever no
    # longer fits -- losing bars with nothing on the page to show for it.
    let_textboxes_grow(doc)
    # The house grid has no box to grow: its rows are put back in house spacing,
    # and one that got too wide is split instead.
    refit_house_grid(doc)

    # Always rewrite the labels, even at zero semitones: a chart whose title
    # disagreed with its chords needs correcting whether or not the key moved.
    retitle(doc, target_key)
    relabel_key(doc, target_key, semitones)

    # Last, so it covers the text just written as well as the text already there:
    # a chord rewritten into a white run inherits that run's colour and stays
    # invisible on the page.
    fix_invisible_colour(doc)
    return changes


def is_valid_key(key: str) -> bool:
    return key in PITCH_CLASS


def count_chord_lines(doc: DocxDocument) -> int:
    """How many lines actually carry a chord.

    The app refuses a document scoring zero rather than handing back a file that
    looks transposed but is not. Silently changing nothing is the failure mode
    these charts produce when their grid hides somewhere unexpected, and it is far
    worse than an error: nobody notices until the band is on stage.
    """
    return sum(
        1
        for paragraph in iter_paragraphs(doc)
        if not _in_fallback(paragraph)
        for line in chord_lines_in(paragraph_text(paragraph))
        if first_chord(line)
    )


# A chart whose chords fit some other key this much better than its own label is
# almost certainly mislabelled. Calibrated against the real charts: a correctly
# labelled one scores a gap of 0, a genuinely ambiguous one (D-G-Bm, which is I-IV-vi
# in D and V-I-iii in G) scores 4%, and a chart renamed without its chords being
# transposed scores 46%.
KEY_MISMATCH_RATIO = 0.2


# How much of a chart to judge its key by. A chart states the key it *starts*
# in, so that is what the claim has to be checked against.
#
# Scoring the whole document instead is what broke on a song that modulates: its
# second half genuinely belongs to another key, and summing every chord against
# one candidate scored the true starting key far below the key the second half
# fits. One real chart's stated D -- correct, and exactly what its own "Key: D"
# line says -- came fifth of twelve, 33% below the top, and fired an error on
# every transposition.
#
# Measured over the corpus, judging the opening instead: every chart scores its
# own key at a 0% gap (bar one 10-chord chart at 4%, genuinely ambiguous), while
# the median wrong key sits 78% off. Eight lines is roughly a verse and a chorus;
# anything from four to twelve gives the same answer, so the exact figure is not
# load-bearing.
OPENING_CHORD_LINES = 8


def opening_chords(doc: DocxDocument, lines: int = OPENING_CHORD_LINES) -> list[str]:
    """The chords a chart opens with, which is what its stated key describes."""
    out: list[list[str]] = []
    for paragraph in iter_paragraphs(doc):
        if _in_fallback(paragraph):
            continue
        for line in chord_lines_in(paragraph_text(paragraph)):
            tokens = chord_tokens(line)
            if tokens:
                out.append(tokens)
            if len(out) >= lines:
                return [c for row in out for c in row]
    return [c for row in out for c in row]


def key_warning(doc: DocxDocument, claimed_key: str) -> str | None:
    """Warn when a chart's stated key disagrees with the chords inside it.

    Catches the nastiest artefact there is: a chart that was renamed but never
    actually transposed, so it promises one key on the cover and plays another.

    Judged on the opening bars rather than the whole chart -- see
    OPENING_CHORD_LINES -- so a song that modulates partway through is not
    accused of being mislabelled for doing so.
    """
    chords = opening_chords(doc)
    if not chords or not claimed_key:
        return None

    best = max(COMMON_KEYS, key=lambda k: key_fit(chords, k))
    best_fit = key_fit(chords, best)
    if best_fit <= 0:
        return None

    gap = (best_fit - key_fit(chords, claimed_key)) / best_fit
    if gap < KEY_MISMATCH_RATIO:
        return None
    return (
        f"This chart is labelled {claimed_key}, but its chords look like {best}. "
        f"It was treated as {claimed_key} — check the result before using it."
    )


# A token in a chord line that starts on a note letter but does not parse. Markers
# like "x3", "2.4" and "\" never do, and are not mistakes.
_CHORD_SHAPED = re.compile(r"^[A-G][A-Za-z0-9#b/()°ø+\-]*$")


def analyse(doc: DocxDocument, filename: str = "") -> list[dict]:
    """Problems worth showing whoever maintains the chart.

    These are faults in the *source*, not in the transposition: a key stated two
    different ways, a note spelled impossibly. The tool copes with all of them, but
    silently coping means the chart stays wrong for the next person who opens it.
    """
    notices: list[dict] = []

    _, match = find_key_paragraph(doc)
    title_key = match.group(1).capitalize() if match else None
    match = KEY_IN_PARENS.search(filename)
    file_key = match.group(1).capitalize() if match else None
    resolved = detect_key(doc, filename)

    if title_key and file_key and pitch_of(normalise(title_key)) != pitch_of(
        normalise(file_key)
    ):
        notices.append({
            "kind": "label",
            "severity": "error",
            "message": (
                f"The title says ({title_key}) but the filename says ({file_key}). "
                f"The chords agree with {resolved}, so that was used."
            ),
        })

    warning = key_warning(doc, resolved)
    if warning:
        notices.append({"kind": "key", "severity": "error", "message": warning})

    # Track the last heading seen, so a problem can be reported by section rather
    # than leaving the reader to hunt for it.
    odd: dict[str, tuple[str, str, str]] = {}
    unparsed: dict[str, tuple[str, str]] = {}
    unread: dict[str, str] = {}
    section = ""
    for paragraph in iter_paragraphs(doc):
        if _in_fallback(paragraph):
            continue
        for text in paragraph_text(paragraph).split("\n"):
            if not text.strip():
                continue
            if not is_chord_line(text):
                if looks_like_an_unread_grid(text):
                    unread.setdefault(text.strip(), section)
                    continue
                section = text.strip().rstrip(":")
                continue
            # An aside is an instruction, not chord notation; its words are not
            # failed chords and must not be reported as such.
            for token in strip_asides(text).split():
                _, core, _ = _split_token(token)
                if not core or is_structural(core):
                    continue
                anomaly = chord_anomaly(core)
                if anomaly:
                    odd.setdefault(core, (anomaly, section, text.strip()))
                elif (not is_chord(core) and not joined_chords(core)
                      and _CHORD_SHAPED.match(core)):
                    unparsed.setdefault(core, (section, text.strip()))

    for chord, (note, where, line) in sorted(odd.items()):
        notices.append({
            "kind": "chord",
            "severity": "warning",
            "token": chord,
            "section": where,
            "line": line,
            "message": (
                f"“{chord}” contains “{note}”, which is not a real note. "
                f"It was read as {SHARP_NAMES[pitch_of(note)]}. Worth fixing in the chart."
            ),
        })

    for token, (where, line) in sorted(unparsed.items()):
        notices.append({
            "kind": "chord",
            "severity": "error",
            "token": token,
            "section": where,
            "line": line,
            "message": f"“{token}” sits in a chord line but is not a chord I recognise. "
                       f"It was left unchanged — check it.",
        })

    # The most serious thing this can report, because the file will look finished.
    # A grid written in notation the classifier does not know is not left alone:
    # its distinctive chords move and its bare ones stay, so the bar ends up half
    # in each key.
    for line, where in unread.items():
        notices.append({
            "kind": "layout",
            "severity": "error",
            "section": where,
            "line": line,
            "message": (
                "This line reads as a bar of chords but is written in notation I do "
                "not recognise, so it was not transposed as a grid. Some of its "
                "chords may have been left in the old key — check it, and send the "
                "chart over so the notation can be handled."
            ),
        })

    return notices


def highlight_problems(doc: DocxDocument, tokens: set[str]) -> int:
    """Paint the given chord tokens yellow, returning how many were marked.

    Used only for a marked-up *copy* shown on request. The file people download is
    never touched, so what they hand the band has no editing marks in it.
    """
    marked = 0
    for paragraph in iter_paragraphs(doc):
        text = paragraph_text(paragraph)
        if not (text.strip() and is_chord_line(text)):
            continue
        # Right to left, so isolating one run cannot invalidate an earlier offset.
        spans = []
        for match in re.finditer(r"\S+", text):
            _, core, _ = _split_token(match.group(0))
            if core and core in tokens:
                start = match.start() + match.group(0).index(core)
                spans.append((start, start + len(core)))
        for start, end in sorted(spans, reverse=True):
            landed = apply_edits_to_runs(paragraph, [(start, end, text[start:end])])
            for index, offset, length in landed:
                run = _isolate_run(paragraph, index, offset, offset + length)
                run.font.highlight_color = WD_COLOR_INDEX.YELLOW
                marked += 1
    return marked


# Word text boxes default to a fixed size that silently clips anything too tall.
_WPS = "{http://schemas.microsoft.com/office/word/2010/wordprocessingShape}"
_A = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
_V = "{urn:schemas-microsoft-com:vml}"


# Below this contrast ratio against a white page, text is not readable and on
# white it is very often not visible at all.
#
# Chosen by measuring, and the gap either side is comfortable: everything that
# actually disappears sits at 1.61 or below (white 1.00, near-white 1.01, pale
# greys 1.09-1.36, CCCCCC 1.61), while the palest colour any chart uses on
# purpose -- a green emphasis at 2.18 -- is well clear of it, as are hyperlink
# blue at 8.59 and the near-blacks the corpus is mostly set in.
MIN_TEXT_CONTRAST = 2.0

# Theme slots that resolve to the page colour. A run carrying one of these is
# white whatever w:val says, because the theme reference wins.
_BACKGROUND_THEMES = {"background1", "background2", "light1", "light2"}


def _relative_luminance(colour: str) -> float | None:
    """WCAG relative luminance of an RRGGBB string, or None if it is not one."""
    if len(colour) != 6:
        return None
    try:
        channels = [int(colour[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    except ValueError:
        return None
    linear = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in channels]
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]


def contrast_on_white(colour: str) -> float | None:
    """How far an RRGGBB colour stands out from a white page. 1.0 is invisible."""
    luminance = _relative_luminance(colour)
    return None if luminance is None else 1.05 / (luminance + 0.05)


def fix_invisible_colour(doc: DocxDocument) -> int:
    """Reset unreadably pale text to Automatic. Returns how many runs changed.

    A chart written in white text looks blank on a white page, and the chords
    transposed into it inherit that colour and stay invisible: the file opens,
    the bars are right, and the page appears empty. One real chart is 330 runs
    of white. Near-whites and pale greys fail the same way on a projector or a
    photocopy without ever looking wrong on screen.

    Only colour that cannot be read is touched. Colour chosen on purpose --
    a green emphasis, hyperlink blue, the near-blacks most charts are set in --
    is left exactly as the author set it, which is the rest of this module's
    promise about formatting.

    "Automatic" rather than a literal 000000 because that is Word's own default
    and what its colour picker calls it: black on a white page, and still right
    if the paper colour is ever changed.

    Highlighting and shading are deliberately not considered. Neither hides
    text -- both sit behind it -- and `highlight_problems` needs to be able to
    paint one.

    Paragraph marks are included as well as runs. A mark hides nothing on its
    own, having no text, but it is what the next line typed into that paragraph
    inherits -- and these charts are hand-edited after transposing, so a white
    mark means the first thing Daryl types disappears.

    Walked as XML rather than through `Run` objects, because a run's properties
    are reached the same way wherever it sits, and `Paragraph.runs` returns only
    direct children -- one real chart keeps 48 of these on paragraph marks
    inside a text box, which that route never sees.
    """
    parts = [doc.element.body]
    for section in doc.sections:
        parts.extend((section.header._element, section.footer._element))

    changed = 0
    for part in parts:
        # <w:color> as an element is always run properties; borders and shading
        # carry their colour as an attribute instead, so nothing else matches.
        for colour in part.iter(qn("w:color")):
            value = (colour.get(qn("w:val")) or "").lstrip("#")
            theme = colour.get(qn("w:themeColor"))
            contrast = contrast_on_white(value)

            invisible = theme in _BACKGROUND_THEMES or (
                contrast is not None and contrast < MIN_TEXT_CONTRAST
            )
            if not invisible:
                continue

            colour.set(qn("w:val"), "auto")
            # The theme reference wins over w:val, so it has to go as well.
            for attribute in ("w:themeColor", "w:themeTint", "w:themeShade"):
                if colour.get(qn(attribute)) is not None:
                    del colour.attrib[qn(attribute)]
            changed += 1
    return changed


# The house chart's grid and Sequence columns (builder.GRID_COLUMN_WIDTH,
# builder.SEQUENCE_WIDTH), and Word's cell
# padding when a cell states none.
HOUSE_GRID_TWIPS = 4658
HOUSE_SEQUENCE_TWIPS = 1300
_WORD_CELL_PADDING = 108


def _cell_padding(tc, side: str) -> int:
    """A cell's padding on one side, in twips: its own, else its table's."""
    for holder in (tc.find(qn("w:tcPr")), tc.getparent().getparent().find(qn("w:tblPr"))):
        if holder is None:
            continue
        margins = holder.find(qn("w:tcMar")) if holder.tag == qn("w:tcPr") else holder.find(qn("w:tblCellMar"))
        if margins is None:
            continue
        for name in (side, "start" if side == "left" else "end"):
            edge = margins.find(qn(f"w:{name}"))
            if edge is not None and edge.get(qn("w:w")):
                return int(edge.get(qn("w:w")))
    return _WORD_CELL_PADDING


def refit_house_grid(doc: DocxDocument) -> int:
    """Put a transposed house chart's grid back in house spacing. Returns the
    rows changed.

    The house grid is set with single spaces: "|| D | Em7 | G D - - ||". The
    transposer moves a chord by keeping the width of the text around it, so a
    chord that gets shorter ("Bb/C" to "G/A") leaves an extra space behind, and
    each row would drift out of spacing. Every grid row is set back to single
    spaces. A row that a longer chord name still makes too wide for the box --
    the box is sized for the longest key, so this is only a safety net -- is
    halved at a barline instead of wrapping (`bars.split_wide_line`).

    Only the house grid is touched: other charts keep the lines their writers chose.
    """
    from .bars import split_wide_line

    changed = 0
    for tc in doc.element.body.iter(qn("w:tc")):
        width = tc.find(qn("w:tcPr") + "/" + qn("w:tcW"))
        # As wide as a house grid at most; the box is sized to its rows (builder).
        if width is None or not width.get(qn("w:w"), "").isdigit() \
                or int(width.get(qn("w:w"))) > HOUSE_GRID_TWIPS:
            continue
        # The house box has the Sequence column on the grid's left; an older
        # chart whose box happens to be as wide keeps its own lines.
        sequence = tc.getprevious()
        sequence_width = None if sequence is None else sequence.find(qn("w:tcPr") + "/" + qn("w:tcW"))
        if sequence_width is None or sequence_width.get(qn("w:w")) != str(HOUSE_SEQUENCE_TWIPS):
            continue
        room = int(width.get(qn("w:w"))) - _cell_padding(tc, "left") - _cell_padding(tc, "right")
        for p in list(tc.iter(qn("w:p"))):
            paragraph = Paragraph(p, None)
            text = paragraph_text(paragraph)
            if "\n" in text or text.lstrip()[:1] not in ("|", "\u2016") or not is_chord_line(text):
                continue
            tidy = re.sub(r"[ \t]+", " ", text).strip()
            lines = split_wide_line(tidy, room)
            runs = paragraph.runs
            if not runs or lines == [text]:
                continue
            # Keep the first run (its font and bold), drop the rest.
            for run in runs[1:]:
                run._r.getparent().remove(run._r)
            anchor = p
            for i, line in enumerate(lines):
                target = p if i == 0 else copy.deepcopy(p)
                Paragraph(target, None).runs[0].text = line
                if i:
                    anchor.addnext(target)
                    anchor = target
            changed += 1
    return changed


def let_textboxes_grow(doc: DocxDocument) -> int:
    """Allow chord boxes to resize to their contents. Returns how many were changed.

    These charts keep the grid in a fixed-height text box marked `noAutofit`.
    Transposing into a key with longer names -- A to Ab turns `A` into `Ab`, `D`
    into `Db`, `Bm` into `Bbm` -- makes lines wrap, and anything past the box's
    height is simply cut off. A whole bridge disappeared from one chart that way,
    with nothing on the page to say it had.
    """
    changed = 0
    for part in (doc.element.body, *(s.header._element for s in doc.sections),
                 *(s.footer._element for s in doc.sections)):
        for body in part.iter(_WPS + "bodyPr"):
            fixed = body.find(_A + "noAutofit")
            if fixed is not None:
                body.remove(fixed)
                body.append(body.makeelement(_A + "spAutoFit", {}))
                changed += 1
        # The mc:Fallback copy is VML, where the same idea is a style flag.
        for box in part.iter(_V + "textbox"):
            style = box.get("style") or ""
            if "mso-fit-shape-to-text" not in style:
                box.set("style", (style + ";" if style else "") + "mso-fit-shape-to-text:t")
                changed += 1
    return changed


