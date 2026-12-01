"""Read a songsheet in the house format (song-transposer's docs/HOUSE-FORMAT.md).

Everything on a house sheet has a fixed place, so it is looked up rather than guessed:

    title, ending in the key            "Amazing Grace (G)"
    info line                           "Key: F - G | 73 BPM | 4/4 | Artist | link" (each part optional)
    lyrics down the page                bold headings ending in ":"
    a table beside them                 row 1: Sequence | chord grid; then details and/or more lyrics
    small print under the lyrics        notes for musicians, cover links

Returns the same ScanResult as scanner.scan_docx, so nothing that uses a scan has to change.
Switched on with SHEET_READER=new; a sheet in any other layout comes back as None.
"""

from __future__ import annotations

import io
import re

from docx import Document
from docx.shared import Pt

from . import scanner as sc
from .docx_text import extract
from .music import chords_in_line, parse_key_name

TITLE_KEY = re.compile(r"\s*\(([A-G][#b]?m?)\)\s*$")
BPM = re.compile(r"(\d{2,3}(?:\.\d+)?)\s*BPM", re.IGNORECASE)
KEY_RANGE = re.compile(r"^Key:\s*(.+)$", re.IGNORECASE)
DETAIL = re.compile(r"^(Theme|Scripture References?|Original Key)\s*:\s*(.*)$", re.IGNORECASE)
KEY_LINE = re.compile(r"^\[?\(?\s*(?:Key:\s*)?([A-G][#b]?)\s*(?:major|minor)\)?\]?\s*:?$", re.IGNORECASE)
HEADING = re.compile(r"^[^|:]{1,50}:$")
TIMES_AFTER = re.compile(r"\(?\b(\d)\s*[x×]\)?\s*$", re.IGNORECASE)  # "Bridge (2x)"
FOOTER_SIZE = Pt(11)  # lyrics are 12pt, headings 13pt


def is_house(doc) -> bool:
    first = next((p.text for p in doc.paragraphs if p.text.strip()), "")
    if not TITLE_KEY.search(first) or not doc.tables:
        return False
    row = doc.tables[0].rows[0].cells
    return len(row) == 2 and row[0].text.split("\n")[0].strip().rstrip(":") == "Sequence"


def _sequence(lines: list[str]) -> list[str]:
    out: list[str] = []
    for line in lines:
        # One step per line, but some sheets write "Intro > Verse > Chorus" or "Intro – Verse –".
        for step in re.split(r"\s*>\s*|\s+[-–—](?:\s+|$)", line):
            if step:
                out.extend(sc._sequence_steps(TIMES_AFTER.sub(r"x\1", step)) or [])
    return out


def read(data: bytes) -> sc.ScanResult | None:
    """The sheet's details, or None if it isn't in the house format."""
    doc = Document(io.BytesIO(data))
    if not is_house(doc):
        return None
    issues: list[sc.Issue] = []

    def flag(code: str, severity: str, message: str) -> None:
        issues.append(sc.Issue(code, severity, message))

    norm = lambda s: sc._normalise(s).strip()  # noqa: E731
    paragraphs = [p for p in doc.paragraphs if p.text.strip()]
    title_line, info = norm(paragraphs[0].text), norm(paragraphs[1].text) if len(paragraphs) > 1 else ""
    key = parse_key_name(TITLE_KEY.search(title_line)[1])
    title = sc.KEY_IN_TITLE_RE.sub("", TITLE_KEY.sub("", title_line)).strip()

    # --- info line ---------------------------------------------------------
    bpm: float | None = None
    time_sig: str | None = None
    artist: list[str] = []
    keys = [key]
    has_info = "|" in info or bool(BPM.search(info))
    for part in (x.strip() for x in info.split("|")) if has_info else []:
        if m := BPM.search(part):
            bpm = float(m[1])
        elif m := KEY_RANGE.match(part):
            keys = [k for k in (parse_key_name(x.strip()) for x in re.split(r"\s+[-–—]\s+", m[1])) if k] or keys
        elif sc.TIME_SIG_FIELD_RE.match(part):
            time_sig = re.sub(r"\s", "", part)
        elif part and not re.search(r"https?:|youtu\.?be", part, re.IGNORECASE):
            artist.append(part)
    if keys[0] != key:
        flag("title_key_mismatch", "warning", f"The title says ({key}) but the line under it says Key: {' - '.join(keys)}.")

    # --- lyrics, details ---------------------------------------------------
    details: dict[str, str] = {}
    lyrics: list[str] = []
    lyric_names: list[str] = []

    def lyric_line(line: str) -> None:
        if m := DETAIL.match(line):
            details[m[1].lower()] = m[2].strip()
        elif HEADING.match(line) and (names := sc.expand_section_label(line.replace(";", ""))):
            lyric_names.extend(names)
        elif not re.search(r"https?://", line):
            lyrics.append(line)

    for p in paragraphs[2 if has_info else 1:]:
        sizes = {r.font.size for r in p.runs if r.text.strip()}
        small = sizes == {FOOTER_SIZE}
        for line in filter(None, map(norm, p.text.split("\n"))):
            if not small or DETAIL.match(line):
                lyric_line(line)

    table = doc.tables[0]
    sequence = _sequence([x for x in map(norm, table.rows[0].cells[0].text.split("\n")[1:]) if x])
    for row in table.rows[1:]:
        lines = [x for x in map(norm, row.cells[0].text.split("\n")) if x]
        # A row is either the details (with any notes beside them) or more of the lyrics.
        is_details = any(DETAIL.match(x) for x in lines)
        for line in lines:
            if not is_details or DETAIL.match(line):
                lyric_line(line)

    # --- chord grid --------------------------------------------------------
    chart_names: list[str] = []
    alternates: list[str] = []
    chords = 0
    for line in filter(None, map(norm, table.rows[0].cells[1].text.split("\n"))):
        if m := DETAIL.match(line):  # details a rebuild left in the grid
            details.setdefault(m[1].lower(), m[2].strip())
        elif "|" in line:
            chords += len(chords_in_line(line) or [])
        elif (m := KEY_LINE.match(line)) and chords:
            k = parse_key_name(m[1])  # "D Major" over a second copy of the chart
            if k and k not in keys and k not in alternates:
                alternates.append(k)
        elif HEADING.match(line):
            chart_names.extend(sc.expand_section_label(line))
    if not chords:
        flag("no_chords", "warning", "No chords were read from the chord grid.")

    # --- links -------------------------------------------------------------
    text = extract(data)
    found = sc._dedupe([u.rstrip(".,)") for u in sc.YOUTUBE_RE.findall("\n".join(text.all_lines()))]
                       + [h for h in text.hyperlinks if sc.YOUTUBE_RE.match(h)])
    links = [u for u in found if sc.YOUTUBE_VIDEO_RE.search(u)]
    broken = [u for u in found if u not in links]
    if broken:
        flag("broken_youtube_link", "warning", f"YouTube link is incomplete (no video in it): {broken[0]}")
    elif not links:
        flag("no_youtube_link", "info", "No YouTube reference link on the sheet.")

    chart_sequence = sc._dedupe(chart_names)
    lyric_sequence = sc._dedupe_consecutive(lyric_names)
    sections = sc._drop_bare_duplicates(sorted(sc._dedupe(chart_sequence + lyric_sequence), key=sc._section_sort_key))
    if not artist:
        flag("no_artist", "info", "No artist on the sheet.")
    if bpm is None:
        flag("no_bpm", "warning", "No tempo (bpm) found.")
    if not sections:
        flag("no_sections", "warning", "No section headings (Verse, Chorus…) found.")
    cjk = sum(1 for t in lyrics if sc.CJK_RE.search(t))
    return sc.ScanResult(
        scanner_version=sc.SCANNER_VERSION,
        title=title,
        artist=", ".join(artist) or None,
        original_key=details.get("original key") or None,
        bpm=bpm,
        time_signature=time_sig,
        key_regions=[sc.KeyRegion(k, "explicit", 1.0) for k in keys],
        key_display="→".join(sc._dedupe_consecutive(keys)),
        alternate_keys=alternates,
        sections=sections,
        chart_sequence=chart_sequence,
        lyric_sequence=lyric_sequence,
        sequence=sequence,
        youtube_links=links,
        language="zh" if lyrics and (cjk / len(lyrics) > 0.25 or cjk >= 8) else "en",
        suggested_type=None if bpm is None else "worship" if bpm < 78 else "praise_worship" if bpm <= 100 else "praise",
        confidence=1.0 if bpm is not None and sections and chords else 0.8,
        issues=issues,
        lyrics="\n".join(lyrics),
    )
