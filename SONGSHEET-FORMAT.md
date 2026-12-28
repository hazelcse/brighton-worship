# Songsheet format

How songsheets in the `- Hazel` folders are laid out. English and Chinese sheets use different
layouts:

- [English songsheets](#english-songsheets)
- [Chinese songsheets](#chinese-songsheets)

Customised songsheets made in a session (`worker/src/worship_worker/custom_sheet.py`) follow the
same two layouts. A sheet counts as Chinese when its title and lyrics are mostly Chinese characters
(`isChineseSheet` in `web/src/lib/session-plan.ts`). Its details line comes from the session's own
key, BPM, artist and YouTube link for the song. A Chinese customised songsheet has no Sequence box:
just the chord box on the right.

Items marked *(convention)* were settled while converting sheets, or read off the reference sheets,
rather than set as a rule.

## English songsheets

Folder: `Songsheets/English Songsheets - Hazel`. Reference sheet: `10,000 Reasons (F).docx`.

### Page at a glance

- Title top left, lyrics down the left side.
- Chord box top right, song details box directly below it.
- One page if it fits.

| Part | Font | Style |
|---|---|---|
| Title | Arial 16 | Bold |
| Lyric headers | Arial 14 | Bold, ending with `:` |
| Lyrics | Arial 14 | Regular |
| Chord box | Times New Roman 11 | All bold |
| Song details box | Times New Roman 11 | Only item names bold |

### Title

- Song name, then the key in brackets: `Throne Room (C)`.
- No artist in the title. Exception *(convention)*: two different songs with the same name and key,
  e.g. `You Are Good – Bethel (D)` and `You Are Good – Planetshakers (D)`.
- If the key changes during the song, use arrows: `The Anthem (Db → Eb)`,
  `Power In The Name / There Is Power (D → E → F → G)`.
- If the same chart appears twice in different keys, keep one chart. The title has only that key.
- The file name is the title plus `.docx`, leaving out characters Windows doesn't allow, such as `/`
  *(convention)*.

### Lyrics

- Headers name the section: `Verse 1:`, `Pre-Chorus:`, `Chorus:`, `Bridge:`, `Tag:`.
- One blank line between sections, none between a header and its lyrics *(convention)*.
- Start each line with a capital letter *(convention)*.
- Capitalise words for God: You, Your, He, His, One, Lord, Saviour, Redeemer *(convention)*.
- British spelling: Saviour, favour, marvellous, realise, Counsellor.

### Boxes

- Always two boxes: chords, then song details.
- Both are the same width and their edges touch.
- If the details box doesn't fit under the chord box, it goes alone on the next page.

### Chord box

In this order:

1. `Tempo: 74 bpm`. The number only; drop "Dotted Qtr. =" and similar.
2. `Time Signature: 6/8`, only when it is known *(convention)*.
3. The key, underlined: `G Major`.
4. A blank line, then the chords, section by section.

```
Tempo: 74 bpm
G Major

Intro/Verse 1/2:
||: G | Em7 | C2 | D :|| x2

Chorus:
|| C | D | Em7 | G/B |
| C | D | G | ~ || (to verse)
```

#### Section labels

- Bold, ending with `:`.
- Sections sharing the same chords use a slash with no spaces: `Verse 1/2:`, `Intro/Verse 1/2/3:`.
  Never `1 And 2`, `1 & 2` or `1 / 2`.
- One blank line between sections *(convention)*.

#### Chords

- Flats are superscript: B<sup>b</sup>.
- Use the spelling that suits the key, e.g. `Bb`, not `A#`, in C, F and G *(convention)*.
- `2.4` and `4.4` in a chord line stay as they are.

#### Repeats

- One space after the last `|`, then `x2`: `||: A | E | F#m | D :|| x2`.
- Bold, not italic, no brackets.

#### Notes and key changes

- Notes such as `(to bridge)` or `(repeat last line)` are in brackets and italic *(convention)*.
- When the key changes, put the new key underlined on its own line (`D Major`), with a blank line
  before and after, then its sections *(convention)*.

### Song details box

One blank line between items, in this order:

1. **Theme:**
2. **Scripture References:**
3. **Original Key:** with (Male) or (Female), e.g. `D (Female)`
4. **Artist:**
5. **YouTube Link:**

Leave out an item that has nothing to show. If there are no details at all, keep Original Key, Artist
and YouTube Link as blank items *(convention)*.

#### Artist names

- Any form of Bethel (Bethel Music, Bethel Church): `Bethel`.
- CHC: `City Harvest Church`.
- Hillsong: `Hillsong Worship`, `Hillsong United` or `Hillsong Young & Free`; if unsure, `Hillsong`.
- Several artists: separate with commas, e.g. `Bethel, Matt Redman`.

### Choosing the key

- Only choose from keys already available for the song in `English Songsheets - Daryl` or
  `English Songsheets`.
- Prefer simpler keys, such as C, G and E. Avoid keys with many sharps or flats.
- **Original Key** doesn't change when the sheet is transposed.

### Converting a sheet

- Compare with the older sheet in `English Songsheets` where there is one.
- Fix misspellings and report them.
- Report nonsensical chords. Change them only when the older sheet supports it.
- Never overwrite a sheet already in the Hazel folder, or restore one that was removed.
- Check the page in Word, then run it through the app's scanner.

## Chinese songsheets

Folder: `Songsheets/Chinese Songsheets - Hazel`. Reference sheets: `在你宝座前 (A).docx` and
`耶和华行了大事 (Bb).docx`. Where they differ from the rules below, the rules win.

### Page at a glance

- Title at the top with a blue line under it, then the details line.
- Lyrics on the left.
- On the right, the sequence box, then the chord box to its right.

```
在你宝座前
────────────────────────────────────────────────────────────
Key: A | 146 BPM | 4/4 | 赞美之泉 | https://youtu.be/...

Verse 1                    ┌────────────┬────────────────────┐
lyrics                     │  Sequence  │ Intro/Music        │
lyrics                     │            │ ||: A | A/G# :||   │
                           │   Intro    │                    │
Chorus                     │   Chorus   │ Verse 1/2          │
lyrics                     │            │ | A | E/G# |       │
                           └────────────┴────────────────────┘
```

| Part | Font | Style |
|---|---|---|
| Title | STKaiti 26 | Regular, dark blue *(convention)* |
| Details line | Cambria 12 *(convention)* | Regular, black *(convention)* |
| Lyric headers | Hannotate SC Regular 12 | Bold, no `:` |
| Lyrics | Hannotate SC Regular 12 | Regular |
| "Sequence" | Times New Roman 11 | Bold |
| Sequence items | Times New Roman 11 | Regular |
| Chord box headers | Times New Roman 11 | Bold, no `:` *(convention)* |
| Chords | Times New Roman 11 | Regular *(convention)* |

### Title and details line

- The title is the song name only. The key isn't in it; it goes in the details line.
- The file name does include the key: `在你宝座前 (A).docx` *(convention)*.
- Beneath the blue line: key, BPM, artist and YouTube link, separated by `|`.
- The time signature goes after the BPM when it is known *(convention)*.

- Leave out pinyin (title and lyrics), English titles, English lyrics of translated songs, the album name, and scripture references *(convention)*.

### Lyrics

- Section headers are bold with no `:` (`Verse 1`, `Chorus`, `Bridge`).
- One blank line between sections *(convention)*.
- Simplified characters; traditional ones are changed and reported *(convention)*.

### Boxes

- Sequence box on the left, chord box on the right: touching, same height *(convention)*.
- Single line spacing in both boxes.
- No sequence for the song: don't create a sequence box.
- There is no song details box; those details are in the line under the title *(convention)*.

### Sequence box

- All black text.
- Centred *(convention)*.
- "Sequence" in bold, then the order of the song one item per line: Intro, Verse 1, Chorus and so on,
  not bold.
- Blank lines group the parts *(convention)*.

### Chord box

- Section name in bold, its chords below, one blank line between sections *(convention)*.
- Sections sharing the same chords use a slash with no spaces: `Verse 1/2`, `Intro/Music`.
- Single `|` bar lines, with `||:` and `:||` only for repeats *(convention)*.
- Flats are plain `Bb`, not superscript *(convention)*.

#### Transitions

How to show the chords that lead from one section to another:

- **Part of a larger section** (Verse, Chorus, Bridge, Tag and so on): keep the bar at the end of that
  section, with an italic note in brackets after it. Don't give it its own heading.

  ```
  Chorus
  | G | Em |
  | C | D | G |
  | D | (to Bridge)
  ```

- **Written on its own**, not as part of a section: give it a bold "X to Y" heading, with its chords
  below.

  ```
  Chorus to Verse
  | Bb | Am | Dm Cm7 | Bb C |
  ```

### Key changes

**Only one section is in the new key:** put the key in that section's header. There is no separate key
heading.

```
Chorus
| A | E | F#m | D |

Chorus (in B)
| B | F# | G#m | E |
```

**More than one section is in the new key:** as in English sheets, give both parts a key heading with
their sections below. This includes the first part, before the key change.

```
A Major

Verse
| A | E | F#m | D |

Chorus
| D | A | E | E |

B Major

Chorus
| E | B | F# | F# |

Bridge
| G#m | E | B | F# |
```

Key headings are underlined, as in English sheets *(convention)*.
