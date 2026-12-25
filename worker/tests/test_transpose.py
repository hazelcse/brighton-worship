import io
import zipfile

from lxml import etree

from worship_worker.scanner import scan_docx
from worship_worker.docx_text import extract
from worship_worker.transpose import (
    note_name,
    transpose_chord_text,
    transpose_docx,
    transpose_key,
    transpose_keys_in,
    transposed_file_name,
)

W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'


def make_docx(paragraphs: list[list[str]]) -> bytes:
    """A minimal .docx; each paragraph is a list of runs ('\t' = tab)."""
    def run(t: str) -> str:
        if t == "\t":
            return "<w:r><w:rPr><w:b/><w:sz w:val=\"22\"/></w:rPr><w:tab/></w:r>"
        return f'<w:r><w:rPr><w:b/><w:sz w:val="22"/></w:rPr><w:t xml:space="preserve">{t}</w:t></w:r>'
    body = "".join("<w:p>" + "".join(run(r) for r in p) + "</w:p>" for p in paragraphs)
    doc = f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document {W}><w:body>{body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:left="1440" w:right="1440" w:top="1440" w:bottom="1440"/></w:sectPr></w:body></w:document>'
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as z:
        z.writestr("[Content_Types].xml", '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>')
        z.writestr("word/document.xml", doc)
    return out.getvalue()


def test_spelling_follows_the_key():
    assert [note_name(pc, "C") for pc in (1, 3, 6, 8, 10)] == ["Db", "Eb", "F#", "Ab", "Bb"]
    assert note_name(1, "E") == "C#" and note_name(10, "F") == "Bb"
    assert transpose_chord_text("E/G#", 3, "G") == "G/B"
    assert transpose_chord_text("C#m7", 1, "Eb") == "Dm7"
    assert transpose_chord_text("Dadd4,9", 5, "C") == "Gadd4,9"


def test_key_names():
    assert transpose_key("E", 2) == "F#" and transpose_key("A", 6) == "Eb"
    assert transpose_keys_in("(E-F#)", 3) == "(G-A)"
    assert transpose_keys_in("Key: g-a", 2) == "Key: a-b"
    assert transposed_file_name("Abide (E-F#) 74.docx", "E", 3, "G") == "Abide (G-A) 74.docx"
    assert transposed_file_name("Way Maker.docx", "C", 2, "D") == "Way Maker (D).docx"
    assert transposed_file_name("New Wine (Bb) 70.docx", "E", 3, "G") == "New Wine 70 (G).docx"


def test_transpose_document_keeps_lines_and_runs():
    data = make_docx([
        ["ABIDE (E)"],
        ["Tempo: 74 bpm"],
        ["E Major"],
        ["Verse:"],
        ["||:   E", "\t", "|     B", "\t", "|   C", "#m", "\t", "|  A  :||"],  # chord split across runs
        ["Original Key: B (Male)"],
        ["Band Notes : E E B B"],
    ])
    out, rep = transpose_docx(data, target_key="G")
    lines = [l for l in extract(out).all_lines() if l.strip()]
    assert lines[0] == "ABIDE (G)"
    assert lines[2] == "G Major"
    assert lines[4].split() == ["||:", "G", "|", "D", "|", "Em", "|", "C", ":||"]
    assert lines[5] == "Original Key: B (Male)"  # the recording's key is left alone
    assert lines[6].endswith("G G D D")
    assert rep.semitones == 3 and rep.from_key == "E"
    assert scan_docx(out).key_display == "G"


def test_marked_chords_are_transposed():
    # Take You At Your Word, last bridge line: "G/B*" (a marked chord) was left untransposed.
    data = make_docx([["SONG"], ["G Major"], ["||: C  | G/D  | Em7  | G/B* - :||"], ["| D | C | G~ | (Am) |"]])
    out, _ = transpose_docx(data, target_key="A")
    lines = extract(out).all_lines()
    assert lines[2].split() == ["||:", "D", "|", "A/E", "|", "F#m7", "|", "A/C#*", "-", ":||"]
    assert lines[3].split() == ["|", "E", "|", "D", "|", "A~", "|", "(Bm)", "|"]


def test_chords_with_brackets_in_them_are_transposed():
    # Hark! The Herald Angels Sing: "Bbm(maj13)" and "Am11(b5)" lost their closing bracket to the
    # mark stripping and were left untransposed.
    data = make_docx([["SONG"], ["F Major"], ["| Bb/D  C   Bbm(maj13)  - |"], ["| Am11(b5)   Ab13sus | (Am11(b5)) |"]])
    out, _ = transpose_docx(data, target_key="C")
    lines = extract(out).all_lines()
    assert lines[2].split() == ["|", "F/A", "G", "Fm(maj13)", "-", "|"]
    assert lines[3].split() == ["|", "Em11(b5)", "Eb13sus", "|", "(Em11(b5))", "|"]


def test_semitones_option():
    data = make_docx([["SONG"], ["|| C  | F  | G  | C ||"]])
    out, rep = transpose_docx(data, semitones=-2)
    assert rep.to_key == "Bb"
    assert "Bb" in extract(out).all_lines()[1] and "Eb" in extract(out).all_lines()[1]


def test_confirmed_key_overrides_the_scanner():
    # Ambiguous progression (could be read as C or G); the editor says it's in G.
    data = make_docx([["SONG"], ["|| C  | G  | C  | G ||"]])
    out, rep = transpose_docx(data, target_key="A", from_key="G")
    assert rep.from_key == "G" and rep.semitones == 2
    assert extract(out).all_lines()[1].split() == ["||", "D", "|", "A", "|", "D", "|", "A", "||"]


def _flat_line_docx(segments: int, pad: int = 0) -> bytes:
    """'| Bb  Eb   ' repeated, each flat written as a superscript "b" (how many sheets write it)."""
    def run(t: str, sup: bool = False) -> str:
        va = '<w:vertAlign w:val="superscript"/>' if sup else ""
        return f'<w:r><w:rPr><w:b/><w:sz w:val="22"/>{va}</w:rPr><w:t xml:space="preserve">{t}</w:t></w:r>'
    chords = "".join(run("| B") + run("b", True) + run("  E") + run("b", True) + run("     ") for _ in range(segments))
    body = (f'<w:p>{run("SONG")}</w:p><w:p>{run("Bb Major")}</w:p><w:p>{chords}{run(" " * pad + "||")}</w:p>')
    doc = f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document {W}><w:body>{body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:left="1440" w:right="1440" w:top="1440" w:bottom="1440"/></w:sectPr></w:body></w:document>'
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as z:
        z.writestr("[Content_Types].xml", '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>')
        z.writestr("word/document.xml", doc)
    return out.getvalue()


def _chord_line_width(data: bytes) -> float:
    from lxml import etree
    from worship_worker.transpose import NS, Styles, line_widths, paragraph_pieces, q
    doc = etree.fromstring(zipfile.ZipFile(io.BytesIO(data)).read("word/document.xml"))
    p = list(doc.iter(q("w", "p")))[2]
    styles = Styles(None, None)
    return max(line_widths(paragraph_pieces(p, styles), styles.para_layout(p), 36.0))


def test_superscript_flats_are_measured_small():
    # A line that fits the page only because its flats are superscript must not be mistaken for
    # one that already wrapped: once transposed to full-size letters it has to be made to fit.
    # (10,000 Reasons, F -> C: the closing || wrapped and pushed the last line out of its box.)
    # 9 segments, padded to just under 468pt drawn; over 468pt if the superscript "b"s were full size.
    data = _flat_line_docx(9, pad=13)
    assert 460 < _chord_line_width(data) <= 468
    out, rep = transpose_docx(data, target_key="Db")  # flats come back full size: the line grows
    assert not rep.warnings
    assert _chord_line_width(out) <= 468


def test_key_line_and_label_keys():
    data = make_docx([
        ["主祢永远与我同在"], ["Key: G → A | 73 BPM | 4/4 | Band A | https://youtu.be/kdLgQHYC_nk"],
        ["Verse"], ["| G | D | Em | C |"],
        ["Chorus (in A)"], ["| A | E/G# | F#m | D |"],
        ["Outro"], ["| G | C | G | G |"],
        ["Chorus (in A): | A | E |"],
    ])
    out, report = transpose_docx(data, target_key="A")
    lines = extract(out).all_lines()
    assert lines[1] == "Key: A → B | 73 BPM | 4/4 | Band A | https://youtu.be/kdLgQHYC_nk"
    assert "Chorus (in B)" in lines and "| B | F#/A# | G#m | E |" in lines
    assert "| A | D | A | A |" in lines
    assert "Chorus (in B): | B | F# |" in lines
    assert report.keys_changed == 4


def test_flat_key_line_and_file_name():
    out, _ = transpose_docx(make_docx([["SONG"], ["Key: Bb - C | 70 BPM"], ["Verse"], ["| Bb | F | Gm | Eb |"]]), semitones=2)
    assert "Key: C - D | 70 BPM" in extract(out).all_lines()
    assert transposed_file_name("歌 (G → A).docx", "G", 2, "A") == "歌 (A → B).docx"


def _two_box_docx(details_left: float = 300, details_width: float = 150, details: str = "Original Key: E (Male)") -> bytes:
    """A chord box (300pt from the page's left, 150pt wide, its line only just fitting) and a second box."""
    pt = 12700

    def box(left: float, width: float, text: str) -> str:
        content = f'<w:txbxContent><w:p><w:r><w:t xml:space="preserve">{text}</w:t></w:r></w:p></w:txbxContent>'
        return (
            '<w:p><w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wp:anchor>'
            f'<wp:positionH relativeFrom="page"><wp:posOffset>{int(left * pt)}</wp:posOffset></wp:positionH>'
            f'<wp:extent cx="{int(width * pt)}" cy="900000"/><a:graphic><a:graphicData><wps:wsp><wps:spPr><a:xfrm>'
            f'<a:ext cx="{int(width * pt)}" cy="900000"/></a:xfrm></wps:spPr><wps:txbx>{content}</wps:txbx><wps:bodyPr/>'
            "</wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></mc:Choice><mc:Fallback><w:pict>"
            f'<v:shape style="margin-left:{left}pt;width:{width}pt"><v:textbox>{content}</v:textbox></v:shape>'
            "</w:pict></mc:Fallback></mc:AlternateContent></w:r></w:p>"
        )

    from worship_worker.transpose import A, MC, V, W, WP, WPS

    body = "<w:p><w:r><w:t>SONG (E)</w:t></w:r></w:p>" + box(300, 150, "|| E | A | B | E | A | B | E ||") + box(details_left, details_width, details)
    xml = (
        f'<w:document xmlns:w="{W}" xmlns:mc="{MC}" xmlns:wp="{WP}" xmlns:a="{A}" xmlns:wps="{WPS}" xmlns:v="{V}">'
        f"<w:body>{body}</w:body></w:document>"
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("word/document.xml", xml)
    return buf.getvalue()


def _box_places(data: bytes) -> list[tuple[float, float]]:
    """Each text box's (left, width) in points, checking its older copy says the same."""
    from worship_worker.transpose import NS

    doc = etree.fromstring(zipfile.ZipFile(io.BytesIO(data)).read("word/document.xml"))
    out = []
    for alt in doc.iterfind(".//mc:AlternateContent", NS):
        left = int(alt.find(".//wp:posOffset", NS).text) / 12700
        width = int(alt.find(".//wp:extent", NS).get("cx")) / 12700
        assert int(alt.find(".//a:ext", NS).get("cx")) / 12700 == width
        style = dict(x.split(":") for x in alt.find(".//v:shape", NS).get("style").split(";"))
        assert abs(float(style["margin-left"][:-2]) - left) < 0.1
        assert abs(float(style["width"][:-2]) - width) < 0.1
        out.append((round(left, 1), round(width, 1)))
    return out


def test_details_box_is_widened_with_the_chord_box():
    out, report = transpose_docx(_two_box_docx(), target_key="Db")
    chords, details = _box_places(out)
    assert report.boxes_widened and chords[1] > 150
    assert details == chords


def test_details_box_a_little_out_of_line_ends_up_matching():
    out, _ = transpose_docx(_two_box_docx(details_left=296, details_width=148), target_key="Db")
    chords, details = _box_places(out)
    assert details == chords


def test_a_wider_details_box_is_not_made_narrower():
    out, _ = transpose_docx(_two_box_docx(details_left=290, details_width=240), target_key="Db")
    assert _box_places(out)[1] == (290, 240)


def test_boxes_elsewhere_or_without_details_stay_as_they_are():
    out, _ = transpose_docx(_two_box_docx(details_left=40), target_key="Db")
    assert _box_places(out)[1] == (40, 150)
    out, _ = transpose_docx(_two_box_docx(details="Sing it twice"), target_key="Db")
    assert _box_places(out)[1] == (300, 150)


def test_key_in_an_all_caps_title_is_drawn_as_typed():
    from worship_worker.transpose import NS, W as WNS

    def runs(*texts: str) -> list[tuple[str, bool]]:
        body = "".join(f'<w:r><w:rPr><w:b/><w:caps/><w:sz w:val="28"/></w:rPr><w:t xml:space="preserve">{x}</w:t></w:r>' for x in texts)
        xml = f'<w:document xmlns:w="{WNS}"><w:body><w:p>{body}</w:p><w:p><w:r><w:t>| D | G | A | D |</w:t></w:r></w:p></w:body></w:document>'
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("word/document.xml", xml)
        out, _ = transpose_docx(buf.getvalue(), semitones=1, from_key="D")
        p = etree.fromstring(zipfile.ZipFile(io.BytesIO(out)).read("word/document.xml")).find(".//w:p", NS)
        found = []
        for r in p.iterfind("w:r", NS):
            tags = [etree.QName(e).localname for e in r.find("w:rPr", NS)]
            assert tags == sorted(tags, key=["b", "caps", "smallCaps", "sz"].index)
            text = "".join(r.itertext())
            if text:
                found.append((text, r.find("w:rPr/w:caps", NS).get(f"{{{WNS}}}val") != "0"))
        return found

    assert runs("Way Maker (D) live") == [("Way Maker", True), (" (Eb)", False), (" live", True)]
    assert runs("Way Maker ", "(", "D", ")") == [("Way Maker", True), (" (Eb)", False)]
