"""A worship leader's customised songsheet for one session, as a .docx in the songsheet format
(SONGSHEET-FORMAT.md), English or Chinese as the song is:

- English: the title (Arial 16 bold) at the top, the chosen lyric sections down the left (Arial 14,
  headers bold ending in ":"), and the chosen chord box sections in a bordered box on the right
  (Times New Roman 11, all bold), headed by the tempo and the key, underlined.
- Chinese ("format": "zh"): the title (STKaiti 26, dark blue) with a blue line under it, then the
  details line (Cambria 12: key, BPM, artist, YouTube link). Lyrics down the left (Hannotate SC 12,
  headers bold with no ":"); on the right the Sequence box, then the chord box touching it
  (Times New Roman 11, headers bold with no ":", chords regular).

The sheet comes from the web app, already put together (which sections, in which order, with their
headers, e.g. "Chorus (Agnus Dei)"); this only lays it out. The worker turns it into the PDF the band sees.
"""

from __future__ import annotations

import io

from docx import Document
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Emu, Inches, Pt, RGBColor

LYRIC_FONT = "Arial"
CHORD_FONT = "Times New Roman"
PAGE_WIDTH = Inches(8.27)  # A4
PAGE_HEIGHT = Inches(11.69)
MARGIN = Inches(0.7)
CHORD_BOX_WIDTH = Inches(2.6)
GAP = Inches(0.2)


def _run(paragraph, text: str, font: str, size: float, bold: bool = False, underline: bool = False):
    run = paragraph.add_run(text)
    run.font.name = font
    run.font.size = Pt(size)
    run.bold = bold
    run.underline = underline
    # East Asian text (Chinese sheets) in the same font slot, so Word doesn't swap it.
    run._element.get_or_add_rPr().get_or_add_rFonts().set(qn("w:eastAsia"), font)
    return run


def _paragraph(container, space_after: float = 0):
    p = container.add_paragraph()
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(space_after)
    return p


def _borders(cell, on: bool) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    borders = OxmlElement("w:tcBorders")
    for side in ("top", "left", "bottom", "right"):
        el = OxmlElement(f"w:{side}")
        el.set(qn("w:val"), "single" if on else "nil")
        if on:
            el.set(qn("w:sz"), "6")
            el.set(qn("w:color"), "000000")
        borders.append(el)
    tc_pr.append(borders)


def _width(cell, width: int) -> None:
    """width in EMU (python-docx lengths are ints in EMU; a twip is 635 EMU)."""
    cell.width = Emu(width)
    tc_w = cell._tc.get_or_add_tcPr().get_or_add_tcW()
    tc_w.set(qn("w:type"), "dxa")
    tc_w.set(qn("w:w"), str(int(width) // 635))


def _fill(cell, lines: list[tuple], align=None) -> None:
    """Write the lines into the cell, one paragraph each, no space around them (the cell's own first paragraph first)."""
    for i, (text, font, size, bold, underline) in enumerate(lines):
        p = cell.paragraphs[0] if i == 0 else cell.add_paragraph()
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.line_spacing = 1.0
        if align is not None:
            p.alignment = align
        if text:
            _run(p, text, font, size, bold=bold, underline=underline)
        else:
            # A blank line as tall as the text around it.
            _run(p, " ", font, size)


def _new_document():
    doc = Document()
    section = doc.sections[0]
    section.page_width, section.page_height = PAGE_WIDTH, PAGE_HEIGHT
    section.left_margin = section.right_margin = section.top_margin = section.bottom_margin = MARGIN
    return doc


def build_custom_sheet(sheet: dict) -> bytes:
    """sheet: {"format" ("zh" for a Chinese sheet, else English), "title", "tempo" (bpm or null),
    "key_line" ("E Major" or null), "lyrics": [{"label", "lines"}],
    "chords": [{"label", "lines", "key_line" (a key heading before it, or null)}]}.
    A Chinese sheet also has "details" (the line under the title) and "sequence" (its lines, or null)."""
    if sheet.get("format") == "zh":
        return _build_chinese(sheet)
    doc = _new_document()

    # Word's own first paragraph: the title.
    title = doc.paragraphs[0] if doc.paragraphs else _paragraph(doc)
    title.paragraph_format.space_after = Pt(10)
    _run(title, (sheet.get("title") or "Songsheet").strip(), LYRIC_FONT, 16, bold=True)

    lyrics = [s for s in sheet.get("lyrics") or [] if s.get("label") or s.get("lines")]
    chords = [s for s in sheet.get("chords") or [] if s.get("label") or s.get("lines")]
    usable = PAGE_WIDTH - 2 * MARGIN

    # One row, two columns: the lyrics, then (if any chords) the chord box at the top right.
    table = doc.add_table(rows=1, cols=2 if chords else 1)
    table.alignment = WD_TABLE_ALIGNMENT.LEFT
    table.autofit = False
    left = table.rows[0].cells[0]
    _borders(left, False)
    _width(left, usable - CHORD_BOX_WIDTH - GAP if chords else usable)

    # Each column as a list of lines: (text, font, size, bold, underline); "" is a blank line.
    left_lines: list[tuple] = []
    for part in lyrics:
        if left_lines:
            left_lines.append(("", LYRIC_FONT, 14, False, False))  # one blank line between sections
        if part.get("label"):
            left_lines.append((f"{part['label'].strip()}:", LYRIC_FONT, 14, True, False))
        left_lines += [(line, LYRIC_FONT, 14, False, False) for line in part.get("lines") or []]
    _fill(left, left_lines)

    if chords:
        box = table.rows[0].cells[1]
        _borders(box, True)
        _width(box, CHORD_BOX_WIDTH)
        box_lines: list[tuple] = []
        if sheet.get("tempo"):
            tempo = float(sheet["tempo"])
            box_lines.append((f"Tempo: {int(tempo) if tempo.is_integer() else tempo} bpm", CHORD_FONT, 11, True, False))
        if sheet.get("key_line"):
            box_lines.append((sheet["key_line"], CHORD_FONT, 11, True, True))
        for part in chords:
            # The secondary song's chords start with its own key, underlined like the first.
            if part.get("key_line"):
                if box_lines:
                    box_lines.append(("", CHORD_FONT, 11, True, False))
                box_lines.append((part["key_line"], CHORD_FONT, 11, True, True))
            if box_lines:
                box_lines.append(("", CHORD_FONT, 11, True, False))  # a blank line before each section
            if part.get("label"):
                box_lines.append((f"{part['label'].strip()}:", CHORD_FONT, 11, True, False))
            box_lines += [(line, CHORD_FONT, 11, True, False) for line in part.get("lines") or []]
        _fill(box, box_lines)

    out = io.BytesIO()
    doc.save(out)
    return out.getvalue()


# ---------------------------------------------------------------------------
# Chinese songsheets
# ---------------------------------------------------------------------------

ZH_TITLE_FONT = "STKaiti"
ZH_DETAILS_FONT = "Cambria"
ZH_LYRIC_FONT = "Hannotate SC"
ZH_TITLE_COLOR = RGBColor(0x1F, 0x38, 0x64)  # dark blue
ZH_LINE_COLOR = "4472C4"  # the blue line under the title
ZH_SEQUENCE_WIDTH = Inches(1.25)
ZH_CHORD_BOX_WIDTH = Inches(2.35)


def _bottom_line(paragraph, color: str) -> None:
    """A line under the paragraph (the blue line under a Chinese sheet's title)."""
    p_pr = paragraph._p.get_or_add_pPr()
    bdr = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), "12")
    bottom.set(qn("w:space"), "1")
    bottom.set(qn("w:color"), color)
    bdr.append(bottom)
    p_pr.append(bdr)


def _top(cell) -> None:
    cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.TOP


def _build_chinese(sheet: dict) -> bytes:
    doc = _new_document()

    title = doc.paragraphs[0] if doc.paragraphs else _paragraph(doc)
    title.paragraph_format.space_after = Pt(2)
    run = _run(title, (sheet.get("title") or "Songsheet").strip(), ZH_TITLE_FONT, 26)
    run.font.color.rgb = ZH_TITLE_COLOR
    _bottom_line(title, ZH_LINE_COLOR)

    if (sheet.get("details") or "").strip():
        details = _paragraph(doc, space_after=10)
        details.paragraph_format.space_before = Pt(4)
        _run(details, sheet["details"].strip(), ZH_DETAILS_FONT, 12)
    else:
        title.paragraph_format.space_after = Pt(10)

    lyrics = [s for s in sheet.get("lyrics") or [] if s.get("label") or s.get("lines")]
    chords = [s for s in sheet.get("chords") or [] if s.get("label") or s.get("lines")]
    sequence = [line for line in sheet.get("sequence") or [] if isinstance(line, str)]
    usable = PAGE_WIDTH - 2 * MARGIN
    boxes = (ZH_SEQUENCE_WIDTH if sequence else 0) + (ZH_CHORD_BOX_WIDTH if chords else 0)

    # One row: the lyrics, then (if any boxes) the boxes at the top right.
    table = doc.add_table(rows=1, cols=2 if boxes else 1)
    table.alignment = WD_TABLE_ALIGNMENT.LEFT
    table.autofit = False
    left = table.rows[0].cells[0]
    _borders(left, False)
    _top(left)
    _width(left, usable - boxes - GAP if boxes else usable)

    left_lines: list[tuple] = []
    for part in lyrics:
        if left_lines:
            left_lines.append(("", ZH_LYRIC_FONT, 12, False, False))  # one blank line between sections
        if part.get("label"):
            left_lines.append((part["label"].strip().rstrip(":："), ZH_LYRIC_FONT, 12, True, False))
        left_lines += [(line, ZH_LYRIC_FONT, 12, False, False) for line in part.get("lines") or []]
    _fill(left, left_lines)

    if boxes:
        right = table.rows[0].cells[1]
        _borders(right, False)
        _top(right)
        _width(right, boxes)
        # The boxes in a table of their own: touching, the same height, only as tall as they need.
        inner = right.add_table(rows=1, cols=(1 if sequence else 0) + (1 if chords else 0))
        inner.alignment = WD_TABLE_ALIGNMENT.RIGHT
        inner.autofit = False
        cells = list(inner.rows[0].cells)
        if sequence:
            seq = cells.pop(0)
            _borders(seq, True)
            _top(seq)
            _width(seq, ZH_SEQUENCE_WIDTH)
            seq_lines = [("Sequence", CHORD_FONT, 11, True, False), ("", CHORD_FONT, 11, False, False)]
            seq_lines += [(line, CHORD_FONT, 11, False, False) for line in sequence]
            _fill(seq, seq_lines, align=WD_ALIGN_PARAGRAPH.CENTER)
        if chords:
            box = cells.pop(0)
            _borders(box, True)
            _top(box)
            _width(box, ZH_CHORD_BOX_WIDTH)
            box_lines: list[tuple] = []
            for part in chords:
                if part.get("key_line"):
                    if box_lines:
                        box_lines.append(("", CHORD_FONT, 11, False, False))
                    box_lines.append((part["key_line"], CHORD_FONT, 11, True, True))
                if box_lines:
                    box_lines.append(("", CHORD_FONT, 11, False, False))  # a blank line before each section
                if part.get("label"):
                    box_lines.append((part["label"].strip().rstrip(":："), CHORD_FONT, 11, True, False))
                box_lines += [(line, CHORD_FONT, 11, False, False) for line in part.get("lines") or []]
            _fill(box, box_lines)
        # python-docx leaves an empty paragraph before a cell's nested table: keep it out of the way.
        first = right.paragraphs[0]
        first.paragraph_format.space_before = Pt(0)
        first.paragraph_format.space_after = Pt(0)
        first.paragraph_format.line_spacing = Pt(1)

    out = io.BytesIO()
    doc.save(out)
    return out.getvalue()
