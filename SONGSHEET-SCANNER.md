# Songsheet scanner and transposer

How the worker reads a songsheet `.docx` (title, key, chords, lyrics, sections, details), and how it
writes a copy of the sheet in another key. For how sheets *should* be laid out, see
[SONGSHEET-FORMAT.md](SONGSHEET-FORMAT.md).

| Part | File |
|---|---|
| Reading text out of the `.docx` | [docx_text.py](worker/src/worship_worker/docx_text.py) |
| Chords, chord lines, key guessing | [music.py](worker/src/worship_worker/music.py) |
| The scanner | [scanner.py](worker/src/worship_worker/scanner.py) |
| The transposer | [transpose.py](worker/src/worship_worker/transpose.py) |
| Turning a scan into a song (title/artist matching, saving) | [ingest.py](worker/src/worship_worker/ingest.py) |
| Tests | [test_scanner.py](worker/tests/test_scanner.py), [test_music.py](worker/tests/test_music.py), [test_transpose.py](worker/tests/test_transpose.py) |

The scanner only reads what's in the document. It never looks at the file name. (If it can't find a
title, `ingest.py` falls back to the file name.)

**Scanner version:** `SCANNER_VERSION` in `scanner.py` is currently 5. It's saved with each scan.
**Raise it with every scanner change that should reach songs already in the library:** when the
worker next starts (after a deploy, or locally), it rescans every songsheet scanned by an older
version, in the background (`ingest.rescan_outdated`; about 1.5 minutes for 564 sheets). That's the
same as pressing each song's Rescan button: the stored scan, issues, keys (unless an editor confirmed
the key) and lyrics are refreshed, other song details are only filled in where still empty, and
nothing is logged as a library update. A sheet that fails keeps its error and is tried again at the
next start. `RESCAN_ON_START=0` turns it off. (Since 10 Dec 2026, owner's request.)

- [1. Reading the .docx](#1-reading-the-docx)
- [2. What counts as a chord](#2-what-counts-as-a-chord)
- [3. What counts as a chord line](#3-what-counts-as-a-chord-line)
- [4. Walking the sheet line by line](#4-walking-the-sheet-line-by-line)
- [5. Song details](#5-song-details)
- [6. Title and artist](#6-title-and-artist)
- [7. Sections](#7-sections)
- [8. Working out the key](#8-working-out-the-key)
- [9. Language, type and confidence](#9-language-type-and-confidence)
- [10. Issues the scanner flags](#10-issues-the-scanner-flags)
- [11. Transposing](#11-transposing)
- [12. Edge cases we've caught](#12-edge-cases-weve-caught)
- [13. Known gaps](#13-known-gaps)

---

## 1. Reading the .docx

`extract()` turns the document into **blocks** of plain-text lines:

- **The body**: every paragraph on the page itself, in order. One block.
- **Each text box**: one block for each, placed right after the paragraph it's anchored to. Chord
  charts and the song details box are usually text boxes.

Rules:

- Word stores every text box twice: a modern copy and an older (VML) copy. Only the modern copy is
  read, so nothing is counted twice.
- Tables inside a text box are read in reading order. A chord chart is often a table in a box.
- A text box *inside* another text box is skipped.
- Tabs stay as `\t`. Line breaks inside a paragraph split it into separate lines.
- Trailing spaces (including non-breaking spaces) are trimmed.
- Web links are also collected from the document's hyperlinks, not just its text, so a YouTube link
  that only shows as "YouTube" is still found.

Before any line is matched, full-width punctuation from Chinese keyboards is turned into the normal
characters: `｜／（）：［］＃` → `| / ( ) : [ ] #`.

---

## 2. What counts as a chord

`parse_chord()` in `music.py`. A chord is, in order:

1. **Root:** `A`–`G`, optionally followed by `#` or `b`.
2. **Quality** (all optional):
   - a word or symbol: `maj ma M min mi m dim aug sus add + ° ø o`
   - then a number: `7`, `9`, `11`, …
   - then something in brackets: `(add9)`, `(b5)`
   - then any number of extras like `sus4`, `add9`, `maj7`, `no3`, `b5`, `#11`, `+5`, `-5`, `,9` or a
     bare `sus`
3. **Slash bass** (optional): `/` then a note, `A`–`G` with `#` or `b`.

The whole token has to match. Examples that are chords: `E F#m C#m7 E/G# Bbsus4 Dma7 Amaj7 F#5
D6add9 Asus2 Gsus Am7b5 Dadd4,9`. Words that aren't: `Bless And Be Hope`.

The quality is kept exactly as written. Transposing only ever changes the root and the bass note.

**Marks stuck to a chord.** These characters are taken off both ends of a token before it's read,
and put back unchanged when it's transposed:

```
( ) . , ; : * ~
```

So `G/B*` is read as `G/B`, `(Am)` as `Am`, `G~` as `G`. When transposing, a `)` that closes a
bracket inside the chord is part of it, not a mark: `Am11(b5)` becomes `Em11(b5)`, not left alone. This list is `CHORD_MARKS` in `music.py`,
and both the scanner and the transposer use it. `!` and `^` are deliberately *not* on it (the
owner's choice), so `D!` or `C^` is not read as a chord.

---

## 3. What counts as a chord line

`chords_in_line()` in `music.py` decides whether a whole line is chords (as opposed to lyrics).

1. Anything in round brackets is removed first: `(Half Time)` or `(to transpose to F#)` doesn't
   decide what the line is.
2. The line is split into tokens on spaces and tabs. Bar lines (`|`, `||`, `||:`, `:||`) are split
   off as tokens of their own, and `Bb/ F` is joined back into `Bb/F`.
3. Each token is either:
   - **a chord** (after taking off the marks above),
   - **a chart symbol**, which is allowed but doesn't count either way:

     | Symbol | Examples |
     |---|---|
     | Bar lines and repeats | `|` `||` `||:` `:||` `|:` |
     | Holds, dashes, slashes | `~` `-` `–` `—` `.` `%` `/` `\` |
     | Repeat counts | `x2` `2x` `(x2)` |
     | Numbered endings | `1.` `2.` |
     | Time signature changes | `3/4` `6/8` |
     | No chord | `N.C.` `NC` |
     | A note in brackets | `(…)` |

   - **or another word.**
4. The line is a chord line if it has at least one chord and either:
   - no other words at all, **or**
   - it has bar lines (`|`), no more than 3 other words, and at least as many chords as other
     words. This lets a line like `| A | D | (to Chorus) last time |` through.

### Riffs aren't chords

A line of single note names, such as `B B C# C# E (x2)`, also passes the test above. It's treated as a
riff, not a chord progression, when:

- it has no bar lines, **and**
- it has 4 or more "chords", **and**
- none of them has a quality or a bass note, **and**
- the same note appears twice in a row somewhere.

Chord lines under a label containing **riff**, **notes**, **melody** or **lead** are also skipped.

### Chords inside a note

`inline_chord_spans()` finds chords written inside a sentence. The scanner doesn't use these, but
the transposer does (see [§11](#11-transposing)). It catches:

- **After a cue word:** *replace, play/plays/playing, hold, skip, use/uses/using, end on/at/with,
  hang(s) on, build(s) on, instead of, with, then go to, transpose to, repeat, extra, additional*,
  optionally followed by filler words (*the, this, last, first, one, just, only, in, it, a, bar of…*),
  then one or more chords joined by `,` `-` `&` `and` `then` or spaces.
  - `play this A if going to Chorus` → `A`
  - `skip C/G & bar of C` → `C/G`, `C`
  - `use Bb C` → `Bb`, `C`
- **After "bars of", "beats of" or "measures of":** `two bars of G and D/F# then Em` → `G`, `D/F#`, `Em`
- **In quotes:** `replace “A” with “F#m”` → `A`, `F#m`. Every word in the quotes must be a chord or a
  chart symbol, so `the “Amen”` is left alone.
- **Between bar lines:** `can also play | Em7/C#  F#7 |`

The same chord is never picked up twice, so it can't be transposed twice.

---

## 4. Walking the sheet line by line

`scan_text()` goes through every block, and through every line in each block, in order. For each
line it asks these questions **in this order** and stops at the first yes:

1. **Blank?** Skip it.
2. **A "Sequence" heading?** (`Sequence`, `Song Sequence`, `Order`, `Flow`, with or without a
   colon.) The lines after it are read as the song's order (see [§7](#sequence-box)) until a line
   that doesn't fit. Only the first sequence on a sheet is kept.
3. **A key line?** Any of:
   - a key heading: `E Major`, `F# Major:`, `Key of G Major`, `Bb Major (Female)`
   - a key change: `Transpose to E`, `Modulate to F`, `Key change: G`, `Up to A`
   - a details line: `Key: G | 80 BPM | 4/4 | Artist | link`, or one listing several keys,
     `Key: G → A | …`

   This sets the **current key**, and the chord sections after it are counted as a new group.

   In the body, only the **first** `Key:` details line counts. Another one further down the body
   heads the same chart written out again in another key, and those keys are worked out from their
   chords.
4. **A details line?** (Tempo, Time Signature, Original Key, Artist, YouTube, any "… Link:", BPM,
   Theme(s), Scripture, Bible ref, References, a bare web link.) Skipped, as it's read separately
   (see [§5](#5-song-details)).
5. **A section label?** Either:
   - **with a colon:** `Verse 1:`, `Chorus:  | G | D |`, `Bridge: lyrics go here`, or
   - **on its own line:** `Verse 2`, `Intro / Music`, `Verse 1, 2`, `[Verse 1]`, `Chorus (in A)`,
     and with any note in brackets after it: `Music (喔噢~)`, `Coda (献上生命..)`, `Chorus (3x)`.

   Then:
   - A key in the label, `Chorus (F# Major):`, changes the current key from here on.
   - `(in A)`, as in `Chorus (in A)`, changes it **for that section only**, then the key goes back.
   - If there's text after the colon:
     - only a note in brackets (`Intro: (EG)`, a note on who plays it): ignored.
     - chords: the start of a chord section.
     - anything else: the first line of a lyric section.
6. **A chord line?** It's added to the current chord section (or starts one, under the last label).
   Riffs are skipped (see [§3](#riffs-arent-chords)).
7. **Anything else is a lyric**, except that:
   - the **first** such line in the body is the **title**,
   - a line in a **chord box** (a text box with any chord line in it) is a note on the chart, such
     as `Ending Music` or `(fade off)`, not a lyric section,
   - a line in a **Sequence box** (a text box headed "Sequence") isn't a lyric either.

   A lyric line with no label above it carries on the section above, but only within the same
   block. A stray line in a text box never joins the body's last section.

### What comes out

| Field | What it holds |
|---|---|
| `lyric_sections` | Each lyric section in order: its label and lines. Sections labelled *notes*, *order*, 备注 or 備註 are left out (they're for the band). |
| `chart_sections` | Each chord section in order: its label and chord lines as written. |
| `lyrics` | All lyric text, one line per line, for searching the library. (This includes notes from chord boxes.) |
| `chart_sequence` | Section names in the order the chord chart lists them. |
| `lyric_sequence` | Section names in the order the lyrics list them. |
| `sequence` | The order from a Sequence box. |
| `sections` | Every section on the sheet, in standard order (see [§7](#7-sections)). |

### Parallel charts

A chart that starts over from its first section (two `Intro`s, say) is counted as a new group. This
is how a sheet that writes the whole chart out again (for a male and a female key, or with a capo)
is recognised (see [§8](#alternate-keys)).

---

## 5. Song details

Read from every line of the sheet, wherever it is.

| Detail | How it's found |
|---|---|
| **Tempo** | `Tempo: 74`, `BPM: 74`, `74 bpm`, or `♩ = 73` in a `Key:` line (Word often drops the note symbol, leaving `= 73`). If there's more than one tempo, the first is used and the sheet is flagged. |
| **Time signature** | `Time Signature: 6/8`, `Time Sig 4/4`, or a bare `4/4` in a `Key:` line. |
| **Original key** | `Original Key: B (Male)`. Kept as written. This is the recording's key and is never transposed. |
| **Artist** | `Artist: …` or `By: …`. Otherwise the first field in a `Key:` line that has letters in it and isn't a tempo, time signature, link or Bible reference. `赞美之泉11 - 宝贵十架` (artist, album number, album) becomes `赞美之泉`. |
| **Themes** | The first `Theme:`, `Themes:` or `主题:` line, split on `,` `，` `、` `;`, lowercased, with curly apostrophes made straight. |
| **YouTube links** | From the text and the document's hyperlinks. A link must point at a video (`v=…`, `youtu.be/…`, `/shorts/`, `/live/`, `/embed/`, or a playlist). One that doesn't is flagged as incomplete. |

---

## 6. Title and artist

The title is the first lyric-like line in the body. It's cleaned up like this:

1. **Remove tags** in `【…】`: `在你没有难成的事 【Youtube】` → `在你没有难成的事`.
2. **Remove the key** in brackets: `(E)`, `(E-F#)`, `(Key: G-A)`, `(G → A)`, `(NNS)`. This key is
   kept to check against the chords later.
3. **Remove noise:** `(Lyrics)`, `(Live)`, `- Live` at the end, `Key: G` without brackets, and any
   empty `()`.
4. **Title Case:** each word capitalised, except *a an and as at but by for in of on or the to with*,
   which stay lowercase unless they come first, last, or right after `( - – — / :`. Capitals of up
   to 4 letters inside brackets are kept as an acronym: `(CHC)`.
5. **Chinese titles:** a name in brackets at the end is the artist: `求主充滿我 (赞美之泉)` → title
   `求主充滿我`, artist `赞美之泉`. But not when:
   - it says **live**: `(Tour Live)`, or
   - it's the pinyin of a Chinese subtitle earlier in the title:
     `祢是配的（圣哉圣哉全地唱） Ni Shi Pei De (Sheng Zai Sheng Zai Quan Di Chang)`.
6. **Medleys (Chinese):** if a later body line names another song with the same artist,
   `十字架 (赞美之泉)`, it's added: `求主充滿我 / 十字架`.
7. **Bilingual sheets:** if the song starts over (its first section label again) right after a line
   in the other language, that line is the other title. It must be a short Chinese line (2–12
   characters, no spaces), or an English line in capitals. Written Chinese first:
   `我的盼望 - Living Hope`.
8. **Take the artist out of the title**, if the exact artist name is in brackets anywhere or after a
   dash at the end: `Hosanna (Hillsong United)` → `Hosanna`. A title that's nothing *but* the
   artist's name is kept.

Then, in `ingest.py`, when saving a new song:

- **No artist on the sheet, but one after the title?** `In Christ Alone (Passion)` or
  `Holy Spirit – Jesus Culture` is split into title and artist, but **only if that artist is already
  in the library**. So `Forever (Sing Praise)` and `Your Name (Christmas Version)` stay as titles.
- **Same song?** A song is identified by **title and artist together**. Titles are compared
  lowercase, without anything in brackets or punctuation. Artists are compared lowercase, without
  punctuation. The same title by a different artist is a different song.

---

## 7. Sections

### Section words

A label must start with one of these (any case):

> intro, verse, pre-chorus (or prechorus / pre chorus), post-chorus, chorus, bridge, tag, outro,
> outtro, interlude, instrumental, music, vamp, ending, refrain, turnaround, breakdown, coda, hook,
> channel, solo, spontaneous, last line, to …, link, riff, notes, melody, lead line, chords

With a colon, up to 50 more characters can follow before the colon: `Chorus 2 (When Repeat):`.

### Expanding a label

`expand_section_label()`:

- Anything in brackets is dropped: `(When Repeat)`, `(Piano)`, `(Cont..)`.
- Split on `/`, `,`, `&`, `+` and `and`. A bare number belongs to the section before it:
  `Intro / Verse 1 / 2 / 3` → `Intro`, `Verse 1`, `Verse 2`, `Verse 3`.
- Names are standardised: `outtro` → `Outro`, `prechorus` → `Pre-Chorus`.
- A **transition** (`Chorus to Verse`) or `Last line` isn't a section: nothing.
- Only standard section names are kept (see the order below). `Riff`, `Notes`, `Link` and so on can
  label a block but aren't listed as sections.

### Standard order

The `sections` list is sorted in this order, numbers within each:

> Intro, Verse, Pre-Chorus, Chorus, Post-Chorus, Bridge, Interlude, Instrumental, Music, Solo,
> Breakdown, Vamp, Refrain, Hook, Spontaneous, Tag, Turnaround, Outro, Ending, Coda, Channel

A bare `Verse` is dropped when `Verse 1`, `Verse 2`… are also there.

### Sequence box

Each line under a `Sequence` heading becomes steps:

| Line | Steps |
|---|---|
| `Verse x2` (also `×2`, `*2`) | Verse, Verse (8 at most) |
| `Chorus (half time)` | Chorus |
| `Intro / Verse 1` | Intro, Verse 1 |
| `Verse1` | Verse 1 |
| `(last line half-time)` or `[…]` | nothing: a note on the step before |
| `Straight Feel:` | nothing: a heading within the list |
| `L2L`, `LL`, `Last Chorus`, `Last Line`, `End`, `Ending` | kept as written |
| anything else | the end of the list |

---

## 8. Working out the key

The result is a list of **key regions**: the key at the start, then each key change, with where it
starts and whether it was written on the sheet (`explicit`) or guessed from the chords
(`estimated`). Shown as `E→F#`.

### Guessing a key from chords

`key_scores()` in `music.py` scores all 12 **major** keys. Each chord scores by where its root sits
in that key:

| Degree | Expected | Score |
|---|---|---|
| I | major | 3.0 |
| ii | minor | 1.5 |
| iii | minor | 1.0 |
| IV | major | 2.5 |
| V | major | 2.5 |
| vi | minor | 2.0 |
| ♭VII | major | 0.6 (a common borrowed chord) |
| anything else | | −1.0 |

- A chord with the **wrong quality** for its degree (a major ii, say) scores −0.5, except **sus and
  power (`5`) chords**, which have no third and get 60% of the score.
- A **diminished** chord (`°`, `dim`, `o`, `ø`) on the 7th degree (vii°, e.g. B° in C) belongs to
  the key and scores +0.5. On another degree in the table it scores −0.5; anywhere else −1.0, like
  any other chord outside the key.
- A major chord on the key's tonic gets a bonus as the **first** chord (+2) or **last** chord (+3).
  Songs and sections usually start or end there.
- The total is divided by the number of chords.

**Confidence** = 0.35 + (lead over the second-best key ÷ 1.5), plus 0.15 with 8 or more chords,
kept between 0 and 1.

**Spelling:** C, Db, D, Eb, E, F, F#, G, Ab, A, Bb, B. For Db/C# and F#/Gb, whichever the chords use
more of (sharps or flats) wins.

Only major keys are guessed. A minor song is reported as its relative major (A minor as C).

### When a key is written on the sheet

Chord sections are grouped by the written key they sit under. Each group's chords are checked
against its written key, because sheets are sometimes transposed without the key being updated. The
chords win if **all three** are true:

- another key scores best,
- it scores more than 1.0 higher than the written key,
- 2 or more chords don't belong to the written key.

Then the guessed key is used and the sheet is flagged *"The sheet says Bb major, but the chords look
like E."* Otherwise the written key is used. Chord sections with no written key above them are
guessed.

### When nothing is written

Each chart group is guessed as a whole. A single section is counted as a **key change** (a last
chorus up a tone, say) if **all** of these are true:

- it has 4 or more chords,
- another key fits it best, by more than 1.2,
- 2 or more of its chords don't belong to the song's overall key.

Its confidence is capped at 0.8.

### Alternate keys

A chart group that is an earlier group **moved to another key** is a copy, not a key change. That
means:

- the two have about the same number of chords (within 25%), and
- at least 70% of their chords are shifted by the same number of semitones (and that's not 0).

Copies are listed under `alternate_keys` (e.g. a male and female key, or a capo chart). A copy
"under" the main written key (because the key was written once at the top) is keyed by its chords
instead.

### A sheet that lists its keys

`Key: G → A` (also `-`, `–`, `>`, `,`, `/`). The listed keys are trusted, in order. Where each change
starts is taken from the chart's labels, or from the chords if nothing marks it.

### No chords at all

A lyric sheet with no chords uses the key in its title, `LIVING HOPE (G)`, and is flagged so someone
can check it.

### The key in the title

The title often repeats the key, like `ABIDE (E-F#)`. It's checked against the chords. Since a title
usually only gives the starting key, it's flagged only if:

- its **first** key differs from the song's starting key, or
- it names a key that appears **nowhere** on the sheet (main or alternate keys).

A minor key in the title counts as its relative major.

---

## 9. Language, type and confidence

**Language:** Chinese (`zh`) if more than 25% of the lyric lines contain Chinese characters, or 8 or
more do. Lines are counted, not characters, because Chinese sheets often have a pinyin line under
each line. A bilingual sheet counts as Chinese. Otherwise English (`en`).

**Suggested type** (from tempo; editors can change it):

| BPM | Type |
|---|---|
| below 78 | Worship |
| 78 to 100 | Praise & Worship |
| above 100 | Praise |

**Confidence** starts at 1.0, minus:

| Missing | Minus |
|---|---|
| title | 0.30 |
| tempo | 0.15 |
| any key | 0.35 |
| otherwise: 0.3 × (1 − lowest key confidence) | up to 0.30 |
| any section headings | 0.10 |

---

## 10. Issues the scanner flags

Shown to editors on the song.

| Code | Level | When |
|---|---|---|
| `no_title` | error | No title found. |
| `no_chords` | error | No chords and no key in the title: the key can't be worked out. |
| `no_chords` | warning | No chords, so the key came from the title. |
| `written_key_mismatch` | warning | A written key doesn't match its chords; the chords' key is used. |
| `title_key_mismatch` | warning | The key in the title doesn't match the chords. |
| `low_key_confidence` | warning | A guessed key has confidence below 0.5. |
| `multiple_tempos` | warning | More than one tempo; the first is used. |
| `no_bpm` | warning | No tempo found. |
| `no_sections` | warning | No section headings found. |
| `broken_youtube_link` | warning | A YouTube link with no video in it. |
| `no_artist` | info | No artist found. |
| `no_youtube_link` | info | No YouTube link found. |

A key an editor has confirmed is never overwritten by a rescan, and nor are details editors filled
in (sequence, themes and so on). A rescan only fills gaps.

---

## 11. Transposing

`transpose_docx()` writes a new `.docx` in another key, editing the original file in place so its
fonts, boxes and layout are kept.

### Which key it's moving from and to

- **From:** the key an editor has confirmed for the song if there is one, otherwise the scanner's
  starting key.
- **To:** either a target key or a number of semitones.
  - With a target key, it moves the shorter way, between −5 and +6 semitones (E → G is up 3; G → E
    is down 3).
  - A semitone count larger than 11 is wrapped round.
  - A move of 0 (or 12) returns the file unchanged.
- If the scanner couldn't find a key, only a semitone count can be used.

### Spelling the new chords

Every note is spelled the way a chart in the **current key** would spell it (`note_name()`):

- The note's distance from the key's tonic decides its letter, using the usual chart conventions:
  ♭2, ♭3, ♯4, ♭6, ♭7. So in C you get `Bb` (not `A#`) and `F#` (not `Gb`); in G, `C#`; in F, `Bb`.
- `E#`, `B#`, `Fb` and `Cb` become `F`, `C`, `E`, `B`.
- If a note would need a double sharp or flat, it uses the plain sharp (sharp keys) or flat (flat
  keys) name.
- Keys are named C, Db, D, Eb, E, F, F#, G, Ab, A, Bb, B. Minor keys keep their `m` and are spelled
  like their relative major.

Only the root and the slash bass change. The rest of the chord (`m7`, `sus4`, `add9`) and any marks
(`*`, `~`, brackets) are kept exactly as written.

### The current key while transposing

It starts at the target key and follows the sheet as it goes:

- A key heading, key change or `Key:` line sets it.
- `Chorus (in A)` sets it for that section only.
- Each text box starts from the key in force where the box sits.

### What changes on each line

Each line is checked in this order and the first match wins:

| Line | What happens |
|---|---|
| `Original Key: …` | Left alone (it's the recording's key). |
| A key heading or key change: `E Major`, `Transpose to E` | The key is transposed. |
| `Key: G → A \| 73 BPM \| …` | Every listed key is transposed; the rest of the line is left alone. |
| `Chorus (in A)` / `Chorus (in A): \| A \| D \|` | The key in brackets is transposed, plus any chords after the colon. |
| The title (first line of the body) | The key in brackets: `ABIDE (E-F#)` → `ABIDE (G-A)`. |
| A chord line (see [§3](#3-what-counts-as-a-chord-line)) | Every chord is transposed. |
| `Band Notes : D E D E` (a label of up to 4 words, a colon, then chords) | The chords after the colon. |
| A note with chords in it (see [§3](#chords-inside-a-note)) | Just those chords. |
| A label ending in `:` with a key, `Chorus (F# Major):` | The key. |
| Anything else (lyrics) | Left alone. |

**Out-of-date written keys:** if the scanner found that a written key didn't match its chords (say
the sheet says `Bb Major` but the chords are in E), the transposer writes the corrected key while
it's there, and the result is marked *"Some keys written on the original sheet didn't match its
chords; they've been corrected."* The same goes for a wrong key in the title. These fixes are only
made if the scanner's key agrees with the key the song is being moved from. If an editor has said
the scanner got the key wrong, its guesses aren't used to "fix" anything.

### Keeping the layout

Chords change width (`E` → `F#`, `Bb` → `B`), so the transposer measures text in the real font (sizes
and bold included) to keep everything lined up:

1. **Spaces after a chord.** If a chord gets wider, spaces after it are taken away (always leaving
   at least one). If it gets narrower, spaces are added. The next chord stays where it was. Tabs
   absorb changes on their own.
2. **Tab columns.** If a longer chord pushes a column past its tab stop (which would shove every
   later column along a whole stop), spare spaces in that column are removed until it fits.
3. **Own tab stops.** If a column still doesn't fit even with single spaces, the line gets its own
   tab stops just past each column, so the line doesn't double in width.
4. **Widening the box.** If a line no longer fits its text box, the box is widened: first to the
   right (up to a quarter of an inch from the page edge), then by moving it left, but never over
   the lyrics. Both stored copies of the box get the same change.
   The song details box below it (one with `Original Key:`, `Artist:`, `YouTube Link:`… in it) is
   stretched to the chord box's new edges, so the two stay the same width. It's never made narrower.
5. **Shrinking.** If there still isn't room, just the overflowing lines are made a little smaller,
   down to 80% at most. Lines keep their sizes relative to each other.
6. **Lines on the page itself** can't be widened. Long runs of 3 or more spaces are shortened
   instead.
7. If a line still won't fit, the result carries a warning: *"A chord line is still too wide…"*

A line that had already wrapped in the original is left as it was.

A title set in Word's All Caps would draw `(Eb)` as `(EB)`, so the capitals are turned off for just the
key; the song's name still shows in capitals.

Superscript and subscript text (often the `b` in `Bb`) is measured at 67% of its size, since Word
draws it smaller.

The replacement text goes into the same run (piece of formatting) where the chord started, so its
font, size and colour are kept, even when a chord is split across runs (`C` + `#m`).

### The new file name

- `Abide (E-F#) 74.docx` → `Abide (G-A) 74.docx`: the key in brackets is transposed, if its first
  key matches the key the sheet is really in.
- If the file name's key is out of date, it's removed and the new key is added at the end:
  `New Wine (Bb) 70.docx` (really in E) → `New Wine 70 (G).docx`.
- No key in the name: `Way Maker.docx` → `Way Maker (D).docx`.

### Not the transposer

A person's **capo** in presentation mode (`web/src/lib/capo.ts`) and the **custom songsheet
builder's Transpose** (right-click a chord section) move chords in the web app, with
`transposeChordLines` in `web/src/lib/session-plan.ts`. That's a separate, simpler transposer: it
reads the same chord forms and keeps the same marks (`( ) . , ; * ~`, not `!` or `^`), but spells
every note from one list of sharps or flats for the new key, and doesn't touch layout. When adding a
section to the builder, the worker already sends its chords in the session's key (with this
transposer).

---

## 12. Edge cases we've caught

Real sheets that broke the scanner or transposer, and are now handled. Most have a test.

### Chords and chord lines

| Case | Example | Handled by |
|---|---|---|
| A chord with a mark stuck to it wasn't transposed (Take You At Your Word, last bridge line). | `G/B* - :||` | `*` and `~` are in `CHORD_MARKS` |
| The same in the custom songsheet builder's Transpose (我的生命献给祢). | `G*` | The web app's `CHORD_RE` keeps the same marks |
| A chord written with a space after the slash. | `Bb/ F` | Joined to `Bb/F` before reading; the transposer keeps the `/` |
| A chord split across two runs of formatting. | `C` + `#m` | Edits work across runs |
| A flat written as a small superscript `b` made a line look like it had already wrapped (10,000 Reasons, F → C: the closing `||` wrapped and pushed the last line out of its box). | `B`ᵇ | Superscript measured at 67% |
| A riff written as note names was read as chords. | `B B C# C# E (x2)` | Riff rule ([§3](#riffs-arent-chords)) |
| Words that look like chords. | `Am I`, `Be`, `Bless` | The whole token must be a chord; a chord line can only have a few other words |
| A note in brackets on a chord line. | `|| Bb/ F  F || (to verse)` | Brackets removed before deciding |
| Holds and dashes between chords. | `|  A  -  -   E/G#  |`, `| ~ |` | Chart symbols |
| Chords with a comma. | `Dadd4,9` | Allowed in the chord pattern |
| A chord with brackets in it lost its `)` to the mark stripping and wasn't transposed (Hark! The Herald Angels Sing). | `Bbm(maj13)`, `Am11(b5)` | The transposer keeps a `)` that closes a `(` inside the chord; `(Am)` is still a mark |
| Chords inside a note on the chart. | `(Repeat one bar of A to go to Verse)`, `replace “A” with “F#m”`, `(*play this A* if going to Chorus)`, `(skip C/G & bar of C from chorus)` | `inline_chord_spans()` |
| Sentences that look like they have chords. | `the 2nd bar of Chorus`, `they are “Yes” and the “Amen”`, `Hold on to God` | Only chords after a cue, and quotes made only of chords |
| A label then chords on one line. | `Band Notes : D E D E`, `Chorus (in A): | A | E |` | Transposed after the colon |
| Full-width bar lines from a Chinese keyboard. | `||: A｜A/G#｜F#m :||` | Converted before reading |

### Keys

| Case | Example | Handled by |
|---|---|---|
| The written key was out of date after the sheet was transposed by hand. | `A Major` over chords in C | Chords checked against the written key ([§8](#when-a-key-is-written-on-the-sheet)) |
| A key change written as a heading mid-chart. | `E Major … F# Major` | Key headings start a new region |
| A key line with all the details after it. | `Key: G | ♩ = 140 | 4/4 | link` | `KEY_LINE_RE` and its fields |
| A key line with a key change. | `Key: G → A | 73 BPM` | Listed keys trusted, in order |
| A key line listing keys without marking where the change is. | `Key: F - G` | Where it starts is taken from the chords |
| A key in a label for that section only. | `Chorus (in A)` then `Outro` back in G | `(in …)` is temporary |
| The same chart written out again in other keys (capo, male/female). | `Bb` chart, then `Key: G (capo 3)` with the chart in G, then in A | Alternate keys ([§8](#alternate-keys)) |
| Copies of the chart sitting under the one key written at the top. | Charts in Bb, G and A, `Bb` written once | A copy in the main key is keyed by its chords |
| A lyric sheet with no chords. | `LIVING HOPE (G)` | Key from the title, flagged |
| A sheet in a key that could be read two ways. | `C G C G` (C or G?) | An editor can confirm the key; the transposer uses it |
| Keys in the file name don't match the sheet. | `New Wine (Bb) 70.docx` in E | File name key dropped and replaced |
| Flat keys in a key line and file name. | `Key: Bb - C` | Transposed to `C - D` |
| A vii° chord counted against its own key when guessing (the diminished check never ran). | `B°` in C | Diminished chords are checked first |
| The tempo written only as a note symbol Word dropped. | `♩ = 73` → `= 73` | `BARE_TEMPO_RE` |

### Titles and artists

| Case | Example | Handled by |
|---|---|---|
| Key and odd spacing in the title. | `\tABIDE (E-F#)` | → `Abide` |
| Key written as `Key:` in the title. | `CROSSING OVER (Key: G-A)` | → `Crossing Over` |
| Artist in the title. | `Hosanna (Hillsong United)`, `Holy Spirit – Jesus Culture`, `WAY MAKER - LEELAND` | Removed if it matches the artist |
| A song whose title *is* the artist. | `All Glory` by All Glory | Title kept |
| Artist after the title, no artist line. | `In Christ Alone (Passion)` | Only if the artist is already in the library |
| Subtitles that aren't artists. | `Forever (Sing Praise)`, `Your Name (Christmas Version)`, `(Live)` | Kept in the title |
| Chinese artist in full-width brackets. | `敬拜的心 （约书亚乐团） Jing Bai De Xin` | → title without it |
| Chinese title tag. | `在你没有难成的事 【Youtube】` | Tag removed |
| Chinese medley. | `求主充滿我 (赞美之泉)` … `十字架 (赞美之泉)` | → `求主充滿我 / 十字架` |
| A live version or a pinyin subtitle isn't an artist. | `Shi Zi Jia (Tour Live)`, `Ni Shi Pei De (Sheng Zai …)` | Not taken as the artist |
| Bilingual sheets. | `LIVING HOPE` … `我的盼望`; `基督是我满足` … `CHRIST IS ENOUGH` | → `我的盼望 - Living Hope` |
| Artist and album in the key line. | `赞美之泉11 - 宝贵十架` | → `赞美之泉` |
| A Bible reference in the key line isn't the artist. | `1 John 4:19; Matt 26:28｜City Harvest Church` | Skips fields with `n:n` |
| Two artists. | `约书亚乐团, Word of Life Worship` | Kept together |
| The same title by different artists. | `You Are Good` (Bethel / Planetshakers) | Title and artist identify a song together |

### Sections and sequence

| Case | Example | Handled by |
|---|---|---|
| Several sections in one label. | `Intro / Verse 1 / 2 / 3` | Expanded |
| Notes in a label. | `Chorus 2 (When Repeat)` | Bracket dropped |
| Transitions aren't sections. | `Chorus to Verse` | Ignored |
| Labels in square brackets. | `[Verse 1]` | Allowed |
| Misspelling. | `Outtro` | → Outro |
| A Sequence box with repeat counts, notes and shorthand. | `Verse x2`, `(last line half-time)`, `L2L`, `LL x2` | Sequence rules ([§7](#sequence-box)) |
| The Sequence list isn't lyrics. | | Kept out of lyric sections |
| Band notes aren't lyrics. | `Notes:`, `Riff Notes`, `Bridge Order`, `备注` | Left out of lyric sections |
| A note in a chord box isn't a lyric. | `Ending Music`, `(fade off)` | Chord box rule |
| A stray line in a text box joined the last lyric section. | | Sections carry on only within one block |
| Who plays the intro. | `Intro: (EG)` | Ignored |
| A heading with a note in brackets was read as a note, so its chords joined the section above (我的生命献给祢: Music joined Chorus, Coda joined Bridge; 27 of 564 sheets read better after the fix). | `Music (喔噢~)`, `Coda (献上生命..)`, `Chorus (3x)` | Bare labels allow any bracketed note |

### Details

| Case | Example | Handled by |
|---|---|---|
| More than one tempo on a sheet. | | First used, flagged |
| A YouTube link with no video. | `https://youtube.com/` | Flagged as incomplete |
| A YouTube link only as a hyperlink. | text says "YouTube" | Read from the document's links |
| Themes with stray spaces, trailing commas, curly apostrophes, Chinese separators. | `Themes : Faith & Trust, Peace & Hope,`, `主题：祷告、敬拜` | Cleaned and split |
| Chinese lyrics with a pinyin line under each. | | Language counts lines, not characters |

---

## 13. Known gaps

Things the scanner and transposer don't do. Worth knowing before trusting a result.

- **`!` and `^` on a chord** (`D!`, `C^`) aren't read as chords, so those chords aren't transposed.
  This was decided on purpose.
- **Minor keys are never guessed.** A song in A minor is reported as C. Only a key *written* as
  minor (`Key: Am`) stays minor.
- **A text box inside another text box** is not read at all.
- **Chord lines with lots of words** (more than 3, or more words than chords) are read as lyrics and
  not transposed.
- **Transposed copies made before a fix** keep the old mistake until they're generated again.
