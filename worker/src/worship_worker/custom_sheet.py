"""A worship leader's customised songsheet for one session, as a .docx in the songsheet format
(SONGSHEET-FORMAT.md): the title (Arial 16 bold) at the top, the chosen lyric sections down the left
(Arial 14, headers bold ending in ":"), and the chosen chord box sections in a bordered box on the
right (Times New Roman 11, all bold), headed by the tempo and the key, underlined.

The sheet comes from the web app, already put together (which sections, in which order, with their
headers, e.g. "Chorus (Agnus Dei)"); this only lays it out. The worker turns it into the PDF the band sees.
"""

from __future__ import annotations

import io

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Emu, Inches, Pt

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


def _fill(cell, lines: list[tuple]) -> None:
    """Write the lines into the cell, one paragraph each, no space around them (the cell's own first paragraph first)."""
    for i, (text, font, size, bold, underline) in enumerate(lines):
        p = cell.paragraphs[0] if i == 0 else cell.add_paragraph()
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.line_spacing = 1.0
        if text:
            _run(p, text, font, size, bold=bold, underline=underline)
        else:
            # A blank line as tall as the text around it.
            _run(p, " ", font, size)


def build_custom_sheet(sheet: dict) -> bytes:
    """sheet: {"title", "tempo" (bpm or null), "key_line" ("E Major" or null),
    "lyrics": [{"label", "lines"}], "chords": [{"label", "lines", "key_line" (a new key from here, or null)}]}"""
    doc = Document()
    section = doc.sections[0]
    section.page_width, section.page_height = PAGE_WIDTH, PAGE_HEIGHT
    section.left_margin = section.right_margin = section.top_margin = section.bottom_margin = MARGIN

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
