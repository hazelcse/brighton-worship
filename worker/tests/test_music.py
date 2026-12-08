from worship_worker.music import chords_in_line, estimate_key, parse_chord, parse_key_name, semitones_between


def test_parse_chords():
    for token in ["E", "F#m", "C#m7", "E/G#", "Bbsus4", "Dma7", "Amaj7", "F#5", "D6add9", "Asus2", "Gsus", "Am7b5"]:
        assert parse_chord(token), token
    for word in ["Bless", "And", "Be", "Hope", "Am I"]:
        assert parse_chord(word) is None, word


def test_chord_lines_vs_lyrics():
    assert chords_in_line("||:   E\t|      ~\t|     B\t|      ~\t|")
    assert chords_in_line("|| Bb/ F  F || (to verse)")
    assert chords_in_line("|  A  -  -   E/G#  |")
    assert chords_in_line("A melody that's never failed") is None
    assert chords_in_line("Be my strength my song in the night") is None


def test_key_estimation():
    chords = [parse_chord(c) for c in "E B C#m A E B F#m C#m A B".split()]
    assert estimate_key(chords)[0] == "E"
    chords = [parse_chord(c) for c in "F C G Am F C G Am7".split()]
    assert estimate_key(chords)[0] == "C"


def test_diminished_chords():
    from worship_worker.music import _chord_fit

    assert _chord_fit(parse_chord("B°"), 0) == 0.5  # vii° belongs to C
    assert _chord_fit(parse_chord("Bdim"), 0) == 0.5
    assert _chord_fit(parse_chord("D°"), 0) == -0.5  # on a key degree, but not the key's chord
    assert _chord_fit(parse_chord("C#dim"), 0) == -1.0  # outside the key altogether


def test_key_names_and_intervals():
    assert parse_key_name("F# Major") == "F#"
    assert parse_key_name("bb") == "Bb"
    assert semitones_between("E", "F#") == 2
    assert semitones_between("G", "E") == -3


def test_inline_chord_spans_in_notes():
    from worship_worker.music import inline_chord_spans

    def found(s):
        return [s[a:b].strip() for a, b in inline_chord_spans(s)]

    assert found("(Repeat one bar of A to go to Verse/Bridge/Tag)") == ["A"]
    assert found("Verse 2 to Chorus, extra 4/4 bar of E") == ["E"]
    assert found("Two bars of G and D/F# then Em") == ["G", "D/F#", "Em"]
    assert found("can also play | Em7/C#   F#7  |") == ["Em7/C#   F#7"]
    assert found("Take note the 2nd bar of chorus (even bar numbers)") == []
    assert found("The 2nd bar of Chorus") == []
    assert found("If repeating last line, replace “A” with “F#m”") == ["A", "F#m"]
    assert found("(*play this A* if going to Chorus)") == ["A"]
    assert found("(skip C/G & bar of C from chorus)") == ["C/G", "C"]
    assert found("(*to Spontaneous or to transpose, use Bb C)") == ["Bb", "C"]
    assert found("play D, A") == ["D", "A"]
    assert found("play one bar of A") == ["A"]
    assert found("For no matter how many, they are “Yes” and the “Amen”") == []
    assert found("Hold on to God") == []
