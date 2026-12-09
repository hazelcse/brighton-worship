/**
 * Session plans, shared by the server and the browser: the shape of a plan, the default
 * sections for each kind of service, and the editing lock timings.
 */

export type SongType = "praise" | "worship" | "praise_worship";
export type PlanStatus = "draft" | "published";
/** Where a session the worship leader can build is up to. */
export type BuildStage = "not_started" | PlanStatus;

export type PlanLink = { label: string; url: string };

/**
 * One step of a song's sequence, e.g. Chorus x2 (High, Half-time), with the instruments the worship
 * leader wants to come through more there (roster roles, e.g. "drums"). Plans saved before parts
 * existed have no `parts`. A comment (e.g. WL sings "You are good" x3) puts the step on a line of
 * its own in the sequence, with the comment under it.
 */
/**
 * One part of a sequence, between two bars: | before (Chorus x2) comment |.
 * before / comment: free text typed in the builder before or after the element.
 * free: no element, just text (name holds it, up to 160 characters), e.g. | Transpose to E |. It
 * reads like an element in the simplified view but never joins the element buttons.
 * loose: free text outside the bars, before the first | ("start", always the first step) or after
 * the last | ("end", always the last). Not a step of its own: it reads as a note there.
 */
export type SeqStep = {
  id: string;
  name: string;
  repeat: number;
  tags: string[];
  parts?: string[];
  comment?: string;
  before?: string;
  free?: true;
  loose?: "start" | "end";
};

export type PlanItem = {
  id: string;
  kind: "song" | "transition";
  /** Picked from the song bank (null = typed in, or still blank). */
  song_id: string | null;
  /** The worship leader or vocalist leading it. Can be set before the song is picked. */
  lead_id: string | null;
  /** A personal session's lead instead: one of the names typed into its band. */
  lead_name?: string | null;
  title: string;
  type: SongType | null;
  bpm: number | null;
  key: string | null;
  /** The key it changes to partway through (e.g. E -> G), or null for no key change. */
  transpose_to: string | null;
  artist: string | null;
  /** null = not set yet. */
  sequence: SeqStep[] | null;
  /** Elements added for this song in this session, on top of the songsheet's (e.g. Music, L2L). */
  custom_elements: string[];
  /** null = not set yet. */
  links: PlanLink[] | null;
  notes: string;
  /** The worship leader's own songsheet for this song (null = none; a bank song uses the library's). */
  sheet: UploadedSheet | null;
  /**
   * A secondary song: merged into the song right above it, e.g. sing Hosanna for most of it and end
   * with Worthy of It All. It has its own title, key and songsheet, shown in that song's row and title
   * line ("Hosanna (E) + Worthy of It All (G)"); the sequence, links and notes are that song's (its
   * own stay empty). Only set when true (see isSecondary for when it holds).
   */
  secondary?: true;
  /**
   * The worship leader's customised songsheet for this song (and its secondary song): the sections
   * they picked from the songsheets, in order. When set it's the song's songsheet for the band, in
   * place of the library's (or their uploaded one). Only set when it has something in it.
   */
  custom_sheet?: CustomSheet;
};

export type PlanSection = { id: string; name: string; items: PlanItem[] };

// ---------------------------------------------------------------------------
// Customised songsheets
// ---------------------------------------------------------------------------

/** One section picked for a customised songsheet, as written on the songsheet it came from. */
export type SheetPart = {
  id: string;
  /** Whose songsheet it's from: the song's, or its secondary song's. */
  from: "song" | "secondary";
  /** The section's name on that songsheet, e.g. "Chorus" (a secondary song's shows as "Chorus (Agnus Dei)"). */
  label: string;
  lines: string[];
  /** Chords only: the key they're written in (the song's key when they were added, or the one they were transposed to). */
  key?: string | null;
  /** Typed in by the worship leader ("Add own lyrics / chords"), not from a songsheet. */
  own?: true;
  /** Chords only: put in another key on purpose (Transpose), so a key different from the song's isn't a mistake. */
  transposed?: true;
};

/** What a customised songsheet shows: lyric sections down the left, chord box sections on the right. */
export type SheetContent = { lyrics: SheetPart[]; chords: SheetPart[] };

/**
 * A song's customised songsheet: the worship leaders' working copy (what the Customise songsheet
 * page edits) and, once they've published it, the published copy, which is what replaces the song's
 * songsheets in the session and Presentation. Publishing again replaces it.
 */
export type CustomSheet = SheetContent & { published?: SheetContent };

/** The published copy of a song's customised songsheet, if there is one: what the band sees in place of its songsheets. */
export function publishedSheet(item: Pick<PlanItem, "custom_sheet">): SheetContent | null {
  const p = item.custom_sheet?.published;
  return p && (p.lyrics.length || p.chords.length) ? p : null;
}

/** Whether the working copy differs from what's published (or there's a working copy and nothing published yet). */
export function sheetHasUnpublished(sheet: CustomSheet | undefined | null): boolean {
  const content = (c: SheetContent | null | undefined) => JSON.stringify(c && (c.lyrics.length || c.chords.length) ? { lyrics: c.lyrics, chords: c.chords } : null);
  return content(sheet) !== content(sheet?.published);
}

/** Check and tidy a customised songsheet (from the browser or the database); null if there's nothing in it. */
export function cleanCustomSheet(raw: unknown): CustomSheet | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const parts = (v: unknown, chords: boolean): SheetPart[] =>
    (Array.isArray(v) ? v : []).slice(0, 60).flatMap((x): SheetPart[] => {
      if (!x || typeof x !== "object") return [];
      const p = x as Record<string, unknown>;
      const lines = (Array.isArray(p.lines) ? p.lines : []).slice(0, 80).map((l) => (typeof l === "string" ? l.slice(0, 300) : "")).filter((l) => l.trim());
      const label = typeof p.label === "string" ? p.label.trim().slice(0, 80) : "";
      if (!label && !lines.length) return [];
      return [
        {
          id: typeof p.id === "string" && UUID_RE.test(p.id) ? p.id : newId(),
          from: p.from === "secondary" ? "secondary" : "song",
          label,
          lines,
          ...(chords ? { key: typeof p.key === "string" ? majorKey(p.key) : null } : {}),
          ...(p.own === true ? { own: true as const } : {}),
          ...(chords && p.transposed === true ? { transposed: true as const } : {}),
        },
      ];
    });
  const content = (v: unknown): SheetContent => {
    const x = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
    return { lyrics: parts(x.lyrics, false), chords: parts(x.chords, true) };
  };
  const has = (c: SheetContent | null) => Boolean(c && (c.lyrics.length || c.chords.length));
  const sheet = content(o);
  const published = o.published ? content(o.published) : null;
  if (!has(sheet) && !has(published)) return null;
  return has(published) ? { ...sheet, published: published! } : sheet;
}

/** A section's heading on the sheet: a secondary song's says whose it is, "Chorus (Agnus Dei)". */
export function partHeading(part: SheetPart, second: Pick<PlanItem, "title"> | null): string {
  if (part.from !== "secondary") return part.label;
  const whose = second?.title.trim() || "Secondary song";
  return part.label ? `${part.label} (${whose})` : whose;
}

/** The sheet's title: "A Pure Heart (E)", or with a secondary song "A Pure Heart (E) + Agnus Dei (A)". */
export function customSheetTitle(item: PlanItem, second: PlanItem | null): string {
  const one = (i: PlanItem) => {
    const key = keyLabel(i.key, i.transpose_to);
    return `${i.title.trim() || "Song to be chosen"}${key ? ` (${key})` : ""}`;
  };
  return second ? `${one(item)} + ${one(second)}` : one(item);
}

/**
 * For each chord section, the key line to put before it ("A Major"), or null: whenever its key
 * differs from the one before it (the sheet starts in the song's key), e.g. the secondary song's
 * chords, or a section transposed to another key.
 */
export function chordKeyLines(item: PlanItem, second: PlanItem | null, chords: SheetPart[]): (string | null)[] {
  let current = majorKey(item.key);
  return chords.map((p) => {
    const key = majorKey(p.key ?? null) ?? majorKey((p.from === "secondary" ? second : item)?.key ?? null);
    if (!key || key === current) return null;
    current = key;
    return `${key} Major`;
  });
}

const SHARPS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLATS = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const NOTE_PC: Record<string, number> = Object.fromEntries([...SHARPS.map((n, i) => [n, i]), ...FLATS.map((n, i) => [n, i]), ["Cb", 11], ["Fb", 4], ["E#", 5], ["B#", 0]]);
/**
 * A chord: root, then only chord-like letters (so "Chorus", "Bridge" or "to" are never chords), then
 * an optional bass note. Marks around it are kept as they are, like the worker's CHORD_MARKS (music.py):
 * "(Am)", "G/B*", "G~", "C." (10 Dec 2026: "G*" wasn't transposed). "!" and "^" are left out on purpose.
 */
const CHORD_RE = /^([(.,;*~]*)([A-G])([#b]?)((?:maj|ma|min|mi|dim|aug|sus|add|no|m|M|\+|°|ø|\d|[#b]|[-,](?=\d)|\(|\))*)(?:\/([A-G])([#b]?))?([).,;*~]*)$/;

/** The chords written in some lines (bar lines and repeat marks skipped): root's pitch class and quality. */
export function chordsIn(lines: string[]): { pc: number; quality: "major" | "minor" | "dim" | "other" }[] {
  const out: { pc: number; quality: "major" | "minor" | "dim" | "other" }[] = [];
  for (const line of lines) {
    for (const tok of line.match(/[^\s|:]+/g) ?? []) {
      const m = CHORD_RE.exec(tok);
      if (!m) continue;
      const q = m[4];
      out.push({
        pc: NOTE_PC[m[2] + m[3]],
        quality: /^(dim|°|ø)/.test(q) ? "dim" : /^m(?!aj)|^min/.test(q) ? "minor" : /^(5|aug|\+)/.test(q) ? "other" : "major",
      });
    }
  }
  return out;
}

/** Chord lines moved from one key to another, chord by chord (spelled with flats in flat keys). Everything else stays as it is. */
export function transposeChordLines(lines: string[], from: string | null, to: string | null): string[] {
  const shift = semitonesBetween(from, to);
  if (!shift) return lines;
  const names = ["F", "Bb", "Eb", "Ab", "Db"].includes(majorKey(to) ?? "") ? FLATS : SHARPS;
  const note = (n: string) => names[(NOTE_PC[n] + shift) % 12];
  return lines.map((line) =>
    line.replace(/[^\s|:]+/g, (tok) => {
      const m = CHORD_RE.exec(tok);
      if (!m) return tok;
      const [, open, root, acc, quality, bass, bassAcc, close] = m;
      return `${open}${note(root + acc)}${quality}${bass ? `/${note(bass + bassAcc)}` : ""}${close}`;
    }),
  );
}

/**
 * Whether a customised songsheet is a Chinese one (laid out in the Chinese songsheet format): its
 * title and lyrics are mostly Chinese characters rather than English letters.
 */
export function isChineseSheet(item: Pick<PlanItem, "title">, second: Pick<PlanItem, "title"> | null, sheet: SheetContent): boolean {
  const text = [item.title, second?.title ?? "", ...sheet.lyrics.flatMap((p) => p.lines)].join("\n");
  const han = text.match(/\p{Script=Han}/gu)?.length ?? 0;
  const latin = text.match(/[A-Za-z]/g)?.length ?? 0;
  // A Chinese character is about a word, so it counts against a few English letters.
  return han > 0 && han * 3 >= latin;
}

/** The first YouTube link of a song, if it has one. */
const youtubeLink = (i: Pick<PlanItem, "links"> | null) => i?.links?.find((l) => /youtu\.?be/i.test(l.url))?.url.trim() || null;

/**
 * A Chinese customised songsheet (SONGSHEET-FORMAT.md, Chinese songsheets): the title without the
 * key; the details line (key, BPM, artist, YouTube link, separated by "|"); the Sequence box from
 * the song's sequence; headers without ":"; a key change is "Chorus (in B)" when only one section is
 * in the new key, otherwise every part (the first one too) has its key heading.
 */
function chineseSheetLayout(item: PlanItem, second: PlanItem | null, sheet: SheetContent) {
  const title = (i: PlanItem) => i.title.trim() || "Song to be chosen";
  const keys = [item, second].flatMap((i) => (i ? [keyLabel(i.key, i.transpose_to)] : [])).filter(Boolean) as string[];
  const artists = [...new Set([item.artist, second?.artist].map((a) => a?.trim()).filter(Boolean) as string[])];
  const details = [
    keys.length ? `Key: ${keys.join(" + ")}` : null,
    item.bpm ? `${item.bpm} BPM` : null,
    artists.join(", ") || null,
    youtubeLink(item) ?? youtubeLink(second),
  ].filter(Boolean).join(" | ");

  const changes = chordKeyLines(item, second, sheet.chords);
  // Where each key starts: the sections in each key run up to the next change.
  const starts = changes.flatMap((k, i) => (k ? [i] : []));
  const runLength = (start: number) => (starts.find((s) => s > start) ?? sheet.chords.length) - start;
  const inHeader = starts.length > 0 && starts.every((s) => runLength(s) === 1);
  const firstKey = majorKey(sheet.chords[0]?.key ?? null) ?? majorKey(item.key);
  const chords = sheet.chords.map((p, i) => {
    const label = partHeading(p, second);
    const key = changes[i]?.replace(/ Major$/, "") ?? null;
    if (!starts.length) return { label, lines: p.lines, key_line: null };
    if (inHeader) return { label: key ? `${label || "Chords"} (in ${key})` : label, lines: p.lines, key_line: null };
    return { label, lines: p.lines, key_line: changes[i] ?? (i === 0 && firstKey ? `${firstKey} Major` : null) };
  });

  const sequence = (item.sequence ?? []).map(stepLabel).map((s) => s.trim()).filter(Boolean);
  return {
    format: "zh" as const,
    title: second ? `${title(item)} + ${title(second)}` : title(item),
    details,
    sequence: sequence.length ? sequence : null,
    lyrics: sheet.lyrics.map((p) => ({ label: partHeading(p, second), lines: p.lines })),
    chords,
  };
}

/** What the worker lays out as the PDF (see worker/custom_sheet.py), in the English or Chinese songsheet format. */
export function customSheetLayout(item: PlanItem, second: PlanItem | null, sheet: SheetContent) {
  if (isChineseSheet(item, second, sheet)) return chineseSheetLayout(item, second, sheet);
  const mainKey = majorKey(item.key);
  const keyLines = chordKeyLines(item, second, sheet.chords);
  return {
    title: customSheetTitle(item, second),
    tempo: item.bpm,
    key_line: mainKey ? `${mainKey} Major` : null,
    lyrics: sheet.lyrics.map((p) => ({ label: partHeading(p, second), lines: p.lines })),
    chords: sheet.chords.map((p, i) => ({ label: partHeading(p, second), lines: p.lines, key_line: keyLines[i] })),
  };
}

/** A short fingerprint of what a customised songsheet shows, for its address (a changed sheet is never served from an old copy). */
export function customSheetVersion(item: PlanItem, second: PlanItem | null, sheet: SheetContent): string {
  const text = JSON.stringify(customSheetLayout(item, second, sheet));
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

// ---------------------------------------------------------------------------
// Secondary songs
// ---------------------------------------------------------------------------

/**
 * Whether items[i] really is a secondary song: one flagged so, straight after a song that isn't one
 * itself (one secondary per song). A flag anywhere else is ignored (see tidySecondaries).
 */
export function isSecondary(items: PlanItem[], i: number): boolean {
  const prev = items[i - 1];
  return Boolean(items[i]?.kind === "song" && items[i].secondary && prev?.kind === "song" && !prev.secondary);
}

/** The secondary song joined to items[i], if it has one. */
export function secondaryOf(items: PlanItem[], i: number): PlanItem | null {
  return isSecondary(items, i + 1) ? items[i + 1] : null;
}

/** The item as a song of its own: its secondary flag taken off. */
export function unjoined(item: PlanItem): PlanItem {
  const out = { ...item };
  delete out.secondary;
  return out;
}

/** The plan with every secondary flag that no longer holds (e.g. its song was moved away) taken off. */
export function tidySecondaries(plan: PlanSection[]): PlanSection[] {
  let changed = false;
  const next = plan.map((s) => {
    if (!s.items.some((i, n) => i.secondary && !isSecondary(s.items, n))) return s;
    changed = true;
    return {
      ...s,
      // Left to right, so a run of flags keeps only the first (the next then follows a secondary).
      items: s.items.reduce<PlanItem[]>((out, i) => {
        const ok = i.secondary && i.kind === "song" && out.length > 0 && out[out.length - 1].kind === "song" && !out[out.length - 1].secondary;
        out.push(i.secondary && !ok ? unjoined(i) : i);
        return out;
      }, []),
    };
  });
  return changed ? next : plan;
}

/**
 * A song with its secondary song joined into its title line, as every view shows it: "Hosanna (E) +
 * Worthy of It All" with the secondary's key as the key, so "title (key)" reads "Hosanna (E) + Worthy
 * of It All (G)". Everything else (sequence, links, notes, lead, BPM) is the main song's.
 */
export function joinedTitle(item: PlanItem, second: PlanItem): PlanItem {
  const first = keyLabel(item.key, item.transpose_to);
  return {
    ...item,
    title: `${item.title.trim() || "Song to be chosen"}${first ? ` (${first})` : ""} + ${second.title.trim() || "Song to be chosen"}`,
    key: second.key,
    transpose_to: second.transpose_to,
  };
}

/** The plan as it reads: each secondary song folded into its song's title line (see joinedTitle). */
export function withSecondariesJoined(plan: PlanSection[]): PlanSection[] {
  return plan.map((s) => ({
    ...s,
    items: s.items.flatMap((item, i) => {
      if (isSecondary(s.items, i)) return [];
      const second = secondaryOf(s.items, i);
      return [second ? joinedTitle(item, second) : item];
    }),
  }));
}

/**
 * Each song's number through the whole plan; a secondary song has its main song's number. Transitions
 * aren't numbered.
 */
export function songNumbers(plan: PlanSection[]): Map<string, number> {
  const out = new Map<string, number>();
  let n = 0;
  for (const s of plan)
    s.items.forEach((item, i) => {
      if (item.kind !== "song") return;
      out.set(item.id, isSecondary(s.items, i) ? n : ++n);
    });
  return out;
}

/**
 * A songsheet the worship leader attached to a song themselves (a PDF, or a .docx turned into one),
 * instead of a song from the bank. Kept with the session only. For a .docx, the sections and
 * sequence the scanner read from it, offered in the sequence builder.
 */
export type UploadedSheet = {
  id: string;
  file_name: string;
  format: "pdf" | "docx";
  /** The key the songsheet is written in. The song's own key can differ. */
  key?: string | null;
  /** A Word sheet whose original is kept: it's shown transposed to the song's key. */
  transposable?: boolean;
  /** Key changes written in the sheet, in semitones up (e.g. [2] for "E→F#"): transposing keeps them. */
  changes?: number[];
  sections?: string[];
  sequence?: string[];
};

/** What attaching a .docx read from it, to fill in the song's details. */
export type SheetScan = {
  title: string | null;
  artist: string | null;
  key: string | null;
  bpm: number | null;
  type: SongType | null;
  sequence: string[];
  youtube_links: string[];
  /** A key change written in the sheet: semitones up from its first key to the next (e.g. 2 for "E→F#"). */
  key_change?: number | null;
};

/** Songsheets a worship leader can attach: up to 4 MB (under the host's request limit), PDF or .docx. */
export const MAX_SESSION_SHEET_BYTES = 4 * 1024 * 1024;

export function sessionSheetProblem(file: { name: string; size: number }): string | null {
  if (!/\.(pdf|docx)$/i.test(file.name)) return "Choose a PDF or a Word (.docx) songsheet. For an older .doc, open it in Word and Save As .docx or PDF.";
  if (file.size > MAX_SESSION_SHEET_BYTES) return "This file is larger than 4 MB.";
  if (file.size === 0) return "This file is empty.";
  return null;
}

export const SONG_TYPE_LABEL: Record<SongType, string> = {
  praise: "Praise",
  worship: "Worship",
  praise_worship: "Praise / Worship",
};

export const STAGE_LABEL: Record<BuildStage, string> = {
  not_started: "Not started",
  draft: "Draft",
  published: "Published",
};

/** A lock not renewed for this long is free for the other worship leader. */
export const LOCK_STALE_MS = 2 * 60_000;
/** How often the editor's page renews its lock. */
export const LOCK_RENEW_MS = 30_000;

export function newId(): string {
  return crypto.randomUUID();
}

/** Who leads it, as the lead picker's value: a profile id, or "name:Anna" for a personal session's. */
export const leadKey = (i: Pick<PlanItem, "lead_id" | "lead_name">) => (i.lead_name ? `name:${i.lead_name}` : i.lead_id);

/** The lead's name: a personal session's as typed, or a team member's looked up. */
export const leadOf = (i: Pick<PlanItem, "lead_id" | "lead_name"> | null | undefined, lookup: (id: string) => string | null | undefined) =>
  i?.lead_name || (i?.lead_id ? (lookup(i.lead_id) ?? null) : null);

export function blankSong(): PlanItem {
  return {
    id: newId(),
    kind: "song",
    song_id: null,
    lead_id: null,
    title: "",
    type: null,
    bpm: null,
    key: null,
    transpose_to: null,
    artist: null,
    sequence: null,
    custom_elements: [],
    links: null,
    notes: "",
    sheet: null,
  };
}

export function blankTransition(): PlanItem {
  return { ...blankSong(), kind: "transition" };
}

const section = (name: string, songs: number): PlanSection => ({ id: newId(), name, items: Array.from({ length: songs }, blankSong) });

/** The sections a new session starts with: blank songs, ready to fill in. */
export function defaultPlan(service: string): PlanSection[] {
  switch (service) {
    case "em_sunday":
    case "cm_sunday":
      return [section("Main Set", 4), section("Closing Song", 1)];
    case "cm_pnp":
      return [section("Main Set", 3)];
    case "em_pnp":
      return [section("Set 1", 2), section("Set 2", 2)];
    case "personal":
      return [section("Main Set", 2)];
    default:
      return [section("Main Set", 4)];
  }
}

// ---------------------------------------------------------------------------
// Sequences
// ---------------------------------------------------------------------------

/** Offered as extra elements for any song. */
export const SUGGESTED_ELEMENTS = ["Music", "LL", "L2L", "L3L"];
/** Offered as tags for any step, alongside every tag already used in the session. */
export const SUGGESTED_TAGS = ["High", "Low", "Soft", "Half-time"];

export const step = (name: string): SeqStep => ({ id: newId(), name, repeat: 1, tags: [] });

/** A sequence from a list of section names, e.g. the songsheet's. Repeats in a row become x2. */
export function stepsFrom(names: string[]): SeqStep[] {
  return names.reduce<SeqStep[]>((out, n) => insertElement(out, out.length, n).steps, []);
}

/**
 * Put an element into the sequence at position `at` (0 = start). The same element right before
 * that spot (with no tags of its own) just counts one more time: Verse x2.
 * Returns the new steps and where the next one goes.
 */
export function insertElement(steps: SeqStep[], at: number, name: string): { steps: SeqStep[]; at: number } {
  const prev = steps[at - 1];
  if (prev && !prev.free && prev.name === name && prev.tags.length === 0 && !prev.parts?.length && !prev.comment) {
    return { steps: steps.map((s, i) => (i === at - 1 ? { ...s, repeat: s.repeat + 1 } : s)), at };
  }
  return { steps: [...steps.slice(0, at), step(name), ...steps.slice(at)], at: at + 1 };
}

/** The same steps with new ids, e.g. a song's standard sequence copied into a session. */
export const copySteps = (steps: SeqStep[]): SeqStep[] => steps.map((s) => ({ ...s, id: newId(), tags: [...s.tags], parts: s.parts ? [...s.parts] : undefined }));

/** A sequence as plain section names, repeats written out: Verse x2 → Verse, Verse. */
export const stepNames = (steps: SeqStep[]): string[] => steps.flatMap((s) => (s.free ? [] : Array<string>(s.repeat).fill(s.name)));

/** A song's standard sequence: the steps built on its page, or else its plain section names. */
export function songSteps(standardSteps: unknown, standardSequence: string[] | null | undefined): SeqStep[] {
  return Array.isArray(standardSteps) && standardSteps.length ? cleanSteps(standardSteps) : stepsFrom(standardSequence ?? []);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clip = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Check and tidy a sequence sent from the browser (or read back from the database). */
export function cleanSteps(raw: unknown[]): SeqStep[] {
  return raw
    .map((x): SeqStep | null => {
      const s = x as Record<string, unknown>;
      // Free text (no element): just its words.
      if (s?.free === true) {
        const text = clip(s.name, 160);
        const loose = s.loose === "start" || s.loose === "end" ? { loose: s.loose as "start" | "end" } : {};
        return text ? { id: typeof s.id === "string" && UUID_RE.test(s.id) ? s.id : newId(), name: text, repeat: 1, tags: [], parts: [], free: true, ...loose } : null;
      }
      const name = clip(s?.name, 40);
      if (!name) return null;
      const repeat = Math.round(Number(s.repeat));
      return {
        id: typeof s.id === "string" && UUID_RE.test(s.id) ? s.id : newId(),
        name,
        repeat: Number.isFinite(repeat) ? Math.min(20, Math.max(1, repeat)) : 1,
        tags: Array.isArray(s.tags) ? [...new Set((s.tags as unknown[]).map((t) => clip(t, 30)).filter(Boolean))].slice(0, 8) : [],
        parts: Array.isArray(s.parts) ? PART_ROLES.map((p) => p.role).filter((r) => (s.parts as unknown[]).includes(r)) : [],
        ...(clip(s.comment, 160) ? { comment: clip(s.comment, 160) } : {}),
        ...(clip(s.before, 160) ? { before: clip(s.before, 160) } : {}),
      };
    })
    .filter((s): s is SeqStep => s !== null)
    .slice(0, 60)
    // Loose text only at the very start or end; anywhere else it's ordinary free text.
    .map((s, i, all) => {
      if (!s.loose || (s.loose === "start" && i === 0) || (s.loose === "end" && i === all.length - 1 && i > 0)) return s;
      const rest = { ...s };
      delete rest.loose;
      return rest;
    });
}

/** A sequence's loose text before the first bar and after the last, and the steps in between. */
export function looseParts(steps: SeqStep[]): { head: SeqStep | null; body: SeqStep[]; tail: SeqStep | null } {
  const head = steps[0]?.loose === "start" ? steps[0] : null;
  const last = steps.at(-1);
  const tail = last && last !== head && last.loose === "end" ? last : null;
  return { head, body: steps.slice(head ? 1 : 0, tail ? -1 : undefined), tail };
}

/**
 * Shorter still, for a sequence on a phone (the service page, 4 Dec 2026, at the owner's request):
 * Verse 2 -> V2, Pre-Chorus -> PC, Chorus 1 -> C1, Bridge -> B, Instrumental -> Inst.
 * Anything else (Intro, Turnaround: the owner keeps those whole) stays as it is.
 */
const PHONE_NAMES: [RegExp, string][] = [
  [/^pre[\s-]?chorus/i, "PC"],
  [/^chorus/i, "C"],
  [/^verse/i, "V"],
  [/^bridge/i, "B"],
  [/^instrumental/i, "Inst"],
];

export function phoneName(name: string): string {
  const t = name.trim();
  for (const [re, short] of PHONE_NAMES) {
    const m = re.exec(t);
    if (!m) continue;
    const rest = t.slice(m[0].length).trim();
    // A number sticks to it (V3); anything else keeps a space (C (alt)).
    return !rest ? short : /^\d/.test(rest) ? `${short}${rest}` : `${short} ${rest}`;
  }
  return name;
}

/** Short names for the simplified view: Verse 3 -> V3, Chorus -> C. Anything else stays as it is. */
const SHORT_NAMES: Record<string, string> = { verse: "V", chorus: "C" };

export function shortName(name: string): string {
  const m = /^(verse|chorus)\s*(.*)$/i.exec(name.trim());
  if (!m) return name;
  const short = SHORT_NAMES[m[1].toLowerCase()];
  const rest = m[2];
  // A number sticks to it (V3); anything else keeps a space (C (alt)).
  return !rest ? short : /^\d/.test(rest) ? `${short}${rest}` : `${short} ${rest}`;
}

/** "Verse 1 x2 (High, Half-time)". */
export function stepLabel(s: SeqStep): string {
  if (s.free) return s.name;
  return `${s.name}${s.repeat > 1 ? ` x${s.repeat}` : ""}${s.tags.length ? ` (${s.tags.join(", ")})` : ""}`;
}

// ---------------------------------------------------------------------------
// Instrument parts: "this bit is drum-heavy"
// ---------------------------------------------------------------------------

/** The instruments a step can feature, in roster order, each with its own colour. */
export const PART_ROLES: { role: string; label: string; color: string }[] = [
  { role: "keys", label: "Keys", color: "#4a6fa5" },
  { role: "synth/pads", label: "Synth/Pads", color: "#7b68a6" },
  { role: "electric guitar", label: "Electric Guitar", color: "#b0564f" },
  { role: "acoustic guitar", label: "Acoustic Guitar", color: "#5b8a5a" },
  { role: "bass", label: "Bass", color: "#3d8580" },
  { role: "drums", label: "Drums", color: "#ad5a7f" },
];

/** The colour of a pill naming more than one instrument. */
const MULTI_PART_COLOR = "#a8741a";
const PART_SHORT: Record<string, string> = { "electric guitar": "EG", "acoustic guitar": "AG" };

/** One pill for all a step's instruments ("Keys, AG"), in the instrument's colour or, for several, the shared one. */
export function partsPill(parts: string[] | undefined): { label: string; color: string } | null {
  const infos = PART_ROLES.filter((p) => parts?.includes(p.role));
  if (!infos.length) return null;
  return {
    label: infos.map((p) => PART_SHORT[p.role] ?? p.label).join(", "),
    color: infos.length > 1 ? MULTI_PART_COLOR : infos[0].color,
  };
}

export const partInfo = (role: string) => PART_ROLES.find((p) => p.role === role);

/**
 * The parts a rostered role plays: its own, and for keys also synth/pads (the keys player covers
 * both), so a synth/pads part reaches them too. Empty for roles that aren't instruments.
 */
export function partsPlayedBy(role: string | null | undefined): string[] {
  if (!role || !partInfo(role)) return [];
  return role === "keys" ? ["keys", "synth/pads"] : [role];
}

/** Worship leader and vocalist colours, apart from the instruments', for roles that aren't parts. */
const SINGER_COLORS: Record<string, string> = { "worship leader": "#b5852a", vocalist: "#c4692f" };

/** Media teams' roles, each its own colour (for the viewer's highlight on a crew). */
const CREW_COLORS: Record<string, string> = {
  "media ic": "#9a6b2f",
  "wide angle cam": "#3f78a8",
  "close up cam": "#2f8a8a",
  "roving cam": "#6a8a3a",
  director: "#a0525a",
  "video mixer": "#7b5ea7",
  projectionist: "#c0702f",
  lights: "#b59a2a",
  soundboard: "#5a6b8c",
};

/** Any rostered role's colour (singers, instruments or a crew's roles); null for anything else. */
export const roleColor = (role: string) => SINGER_COLORS[role] ?? partInfo(role)?.color ?? CREW_COLORS[role] ?? null;

/** An instrument's colour, see-through: the tint behind its cards. */
export const partTint = (color: string) => `color-mix(in srgb, ${color} var(--part-tint), transparent)`; // 15%, stronger in dark mode (globals.css)

/** An instrument's colour for text on its tint: paler in dark mode (globals.css), to read. */
export const partInk = (color: string) => `color-mix(in srgb, ${color} var(--part-ink), white)`;

/** A song where the worship leader wants more of one instrument, and the steps where they do. */
export type PartCue = { title: string; steps: string[] };

/** Where the plan features this instrument (none if the role isn't an instrument). */
export function partCues(items: Pick<PlanItem, "kind" | "title" | "sequence">[], role: string | null): PartCue[] {
  const played = partsPlayedBy(role);
  if (played.length === 0) return [];
  return items
    .filter((i) => i.kind === "song")
    .map((i) => ({
      title: i.title || "Untitled song",
      steps: (Array.isArray(i.sequence) ? i.sequence : []).filter((s) => s.parts?.some((p) => played.includes(p)))
        // A part they cover but isn't their own (keys on synth/pads) says which, after the step.
        .map((s) => (s.parts?.includes(role!) ? stepLabel(s) : `${stepLabel(s)} on ${played.filter((p) => s.parts?.includes(p)).map((p) => partInfo(p)!.label.toLowerCase()).join(", ")}`)),
    }))
    .filter((c) => c.steps.length > 0);
}

// ---------------------------------------------------------------------------
// Keys
// ---------------------------------------------------------------------------

/** The keys a session song can be in: the 12 major keys, spelled the way worship charts usually are. */
export const MAJOR_KEYS = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"] as const;

const ENHARMONIC: Record<string, string> = { "C#": "Db", "D#": "Eb", Gb: "F#", "G#": "Ab", "A#": "Bb", Cb: "B", "B#": "C", Fb: "E", "E#": "F" };

/**
 * One of MAJOR_KEYS from whatever a songsheet says ("E", "C#", "Bbm", "F → F#": the first key),
 * or null if it isn't a key. Minor keys become their tonic's major key.
 */
export function majorKey(raw: string | null | undefined): string | null {
  const m = /^\s*([A-Ga-g])\s*([#b♯♭]?)/.exec(raw ?? "");
  if (!m) return null;
  const name = m[1].toUpperCase() + (m[2] === "♯" ? "#" : m[2] === "♭" ? "b" : m[2]);
  const key = ENHARMONIC[name] ?? name;
  return (MAJOR_KEYS as readonly string[]).includes(key) ? key : null;
}

/** 0-11 from C, or null if it isn't a key. */
export function pitchClass(raw: string | null | undefined): number | null {
  const k = majorKey(raw);
  return k ? MAJOR_KEYS.indexOf(k as (typeof MAJOR_KEYS)[number]) : null;
}

/** Semitones up from one key to another (0-11), or null if either isn't a key. */
export function semitonesBetween(from: string | null | undefined, to: string | null | undefined): number | null {
  const a = pitchClass(from);
  const b = pitchClass(to);
  return a === null || b === null ? null : (b - a + 12) % 12;
}

/** "E", or "E→G" for a song that changes key. */
export function keyLabel(key: string | null, transposeTo?: string | null): string | null {
  if (!key) return null;
  return transposeTo && majorKey(transposeTo) !== majorKey(key) ? `${key}→${transposeTo}` : key;
}

/**
 * The key distances a songsheet already has in it: its key changes (key_display "E→F#" has 2, and
 * "C→D→E" has 2 and 4) and copies written out in another key (alternate_keys), from its first key.
 * Transposing the sheet keeps them, so a session's E→G is covered by one sheet with a +3 in it.
 */
export function sheetIntervals(keyDisplay: string | null | undefined, keys: string[] | null | undefined, alternateKeys: string[] | null | undefined): number[] {
  const main = (keyDisplay ? keyDisplay.split(/\s*(?:→|->|-|–|—|,|\/)\s*/) : (keys ?? [])).filter((k) => pitchClass(k) !== null);
  const out = new Set<number>();
  for (let i = 0; i < main.length; i++) for (let j = i + 1; j < main.length; j++) out.add(semitonesBetween(main[i], main[j])!);
  const first = main[0] ?? keys?.[0];
  for (const alt of alternateKeys ?? []) {
    const d = semitonesBetween(first, alt);
    if (d !== null) out.add(d);
  }
  out.delete(0);
  return [...out];
}

/** Check and tidy an attached songsheet sent from the browser (or read back from the database). */
export function cleanSheet(raw: unknown): UploadedSheet | null {
  const s = raw as Record<string, unknown> | null;
  if (!s || typeof s !== "object" || typeof s.id !== "string" || !UUID_RE.test(s.id)) return null;
  const names = (v: unknown) => (Array.isArray(v) ? v.map((x) => clip(x, 40)).filter(Boolean).slice(0, 60) : undefined);
  const sections = names(s.sections);
  const sequence = names(s.sequence);
  const key = majorKey(typeof s.key === "string" ? s.key : null);
  const changes = Array.isArray(s.changes) ? [...new Set(s.changes.filter((n): n is number => Number.isInteger(n) && n > 0 && n < 12))].slice(0, 10) : [];
  return {
    id: s.id.toLowerCase(),
    file_name: clip(s.file_name, 200) || "Songsheet.pdf",
    format: s.format === "docx" ? "docx" : "pdf",
    ...(key ? { key } : {}),
    ...(s.transposable === true && s.format === "docx" ? { transposable: true } : {}),
    ...(changes.length ? { changes } : {}),
    ...(sections?.length ? { sections } : {}),
    ...(sequence?.length ? { sequence } : {}),
  };
}

/**
 * The key a worship leader's own songsheet is shown in: a Word sheet is transposed to the song's
 * key; a PDF stays in the key it's written in.
 */
export function ownSheetShownKey(item: Pick<PlanItem, "key" | "sheet">): string | null {
  if (!item.sheet) return null;
  return item.sheet.transposable && item.key ? majorKey(item.key) : (item.sheet.key ?? null);
}

/**
 * The keys a worship leader's own Word songsheet comes in: the song's key, and for a song that
 * changes key (C→E) a second copy in the key it changes to, as for a bank song. A PDF, or a sheet
 * without its original, comes in one key: empty here.
 */
export function ownSheetKeys(item: Pick<PlanItem, "key" | "transpose_to" | "sheet">): string[] {
  if (!item.sheet?.transposable || !item.sheet.key) return [];
  const from = majorKey(item.key);
  const to = majorKey(item.transpose_to);
  if (!from) return [];
  // The sheet already has that key change written in (E→F# for a song going F→G): one copy covers it.
  if (to && to !== from && !item.sheet.changes?.includes(semitonesBetween(from, to)!)) return [from, to];
  return [from];
}

/**
 * A step comment too long to sit beside the step in a sequence you read: it goes on its own line
 * under the step instead, and the next step starts a new line.
 */
export const isLongComment = (comment: string | null | undefined) => (comment?.trim().length ?? 0) > 24;

/** The key `n` semitones up from `key` (one of MAJOR_KEYS), or null if it isn't a key. */
export function keyUp(key: string | null | undefined, n: number): string | null {
  const pc = pitchClass(key);
  return pc === null ? null : MAJOR_KEYS[(((pc + n) % 12) + 12) % 12];
}

/** The key of a worship leader's own songsheet when it's shown in another key than the song's (null when they match or either is unknown). */
export function sheetKeyMismatch(item: Pick<PlanItem, "key" | "sheet">): string | null {
  const shown = ownSheetShownKey(item);
  return shown && item.key && majorKey(shown) !== majorKey(item.key) ? shown : null;
}

/** A session item as the session cards read it. */
type CardItem = { position: number; kind: string; title: string; key: string | null; transpose_to: string | null; secondary?: boolean | null };

/**
 * The songs a session card lists, in order, each "Title" with its key; a secondary song joined into
 * its song's ("Hosanna + Worthy of It All" in "E/G"). Songs with no title yet are left out.
 */
export function cardSongs(sections: { position: number; worship_session_items: CardItem[] }[]): { title: string; key: string | null }[] {
  const out: { title: string; key: string | null }[] = [];
  for (const sec of [...sections].sort((a, b) => a.position - b.position)) {
    let prev: CardItem | null = null;
    for (const i of [...sec.worship_session_items].sort((a, b) => a.position - b.position)) {
      const joins = i.kind === "song" && i.secondary && prev?.kind === "song" && !prev.secondary;
      const last = out[out.length - 1];
      if (joins && prev!.title && last && i.title) {
        last.title = `${last.title} + ${i.title}`;
        // Both keys together, "E/A" (just "E" when they're the same).
        const keys = [...new Set([last.key, keyLabel(i.key, i.transpose_to)].filter(Boolean))];
        last.key = keys.length ? keys.join("/") : null;
      } else if (i.kind === "song" && i.title) out.push({ title: i.title, key: keyLabel(i.key, i.transpose_to) });
      prev = i;
    }
  }
  return out;
}
