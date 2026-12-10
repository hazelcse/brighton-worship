# Fonts

These fonts were chosen by the project owner. **Don't change them as a side effect of other
work.** If a change really needs a different font or weight, ask the owner first, or at least
say clearly in your summary which font changed, where and why.

| Where | Font | Weight / style | Set in |
|---|---|---|---|
| Body text, buttons, forms, small headings (`font-sans`) | **Geist** (default), or **Spline Sans Mono** if picked in Settings | Variable | `web/src/app/layout.tsx`, mapped in `globals.css` (`--app-font`) |
| Main headings (`font-display`) | **Cormorant Garamond** (default), or **Spline Sans Mono** if picked | 500 and 600 loaded, normal and italic | `web/src/app/layout.tsx`, mapped in `globals.css` (`--app-font-display`) |
| Navbar "Brighton Worship" logo | Geist (as body text) | Medium (500), **14px** like the nav links (`text-sm font-medium`); on phones the same 14px medium, in the page's text colour (black), centred in the light top bar, on the landing page only | `web/src/components/app-nav.tsx`, `web/src/components/bottom-nav.tsx` |
| Home page greeting "Hi (name)," | Cormorant Garamond (`font-display`) | Medium (500), `font-medium`; **20px** on phones, 30px from 640px (`text-xl sm:text-3xl`) | `web/src/app/(app)/home/home-view.tsx` |
| Plan the roster › "1. Sessions to plan": service names ("EM Sunday Service") | Geist (as body text) | Medium, **13px** (`text-[13px] font-medium`) | `web/src/components/roster/session-planner.tsx` |
| Login page title "Brighton" / cycling "Worship" / "Media" (two lines) | Cormorant Garamond (`font-display`) | Semibold (600), 60px → 96px (sm) → 128px (xl); the cycling word **italic**, "Brighton" upright | `web/src/app/page.tsx`, `web/src/components/team-login.tsx` |
| Home page countdown number ("12", "Today") | **Libre Baskerville** | Semibold (600), upright (not italic) | `web/src/components/countdown-number.tsx` |

## Past decisions

- 10 Dec 2026: replaces the 5 Dec entry below. In presentation mode's sequence editor (phone and desktop
  styles), the typed sequence and its pills (element buttons, +, own-element box, presets) are the size
  of the text being viewed (`text-[1em]`, the line height around them): the phone style's chosen text
  size (11–33px), or the desktop column's. The list of linked instruments under the box is 85% of it.
  Weights unchanged. At the owner's request. The session page's box and pills are unchanged.

- 5 Dec 2026: in presentation mode's sequence editor (phone and desktop styles), the typed sequence is
  **14px** on 28px lines (`text-sm leading-7`, `SequenceText large`), slightly bigger than the session
  page's 12px, at the owner's request. The element buttons and presets are unchanged.

- 4 Dec 2026: presentation mode's instrument pills (new, owner's request) are medium, 72% of the sequence's text
  size around them.

- 4 Dec 2026: a song's link rows in a session ("Link 1: YouTube", editing and viewing) are **12px**
  (`text-xs`, was 14px), like the sequence and notes around them, at the owner's request.

- 4 Dec 2026: in presentation mode's phone style, the sequence and its song title are still **13px** at
  first, but − / + buttons now set them from **11 to 33px**. Owner's request. The desktop style is unchanged.

- 3 Dec 2026 (later that day): **Geist and Cormorant** is now the **default** Font type, at the owner's
  request; Spline Sans Mono is the other choice (`data-font="mono"`). The app icon stays Spline Sans Mono.

- 3 Dec 2026: the app icon (home screen, `web/scripts/make-app-icons.mjs`) is **"BS"** in **Spline Sans Mono**
  semibold (was "BW" in Cormorant Garamond 600), at the owner's request. It's an image, so Font type doesn't change it.

- 3 Dec 2026: **Settings › Display › Font Size and Type** also lets each person pick the font: **Spline
  Sans Mono** (the default at first) or **Geist and Cormorant**, the fonts before 1 Dec
  2026: Geist for everything, Cormorant Garamond (500/600, normal and italic) wherever `font-display`
  is used. Saved on their profile (`data-font` on `<html>`, `globals.css`). Sizes and weights
  don't change; the countdown stays Libre Baskerville and the navbar logo follows the body font (Geist).
  The login title got `font-display` back for this (no change in Spline Sans Mono). Never hard-code a font: use `font-sans` /
  `font-display` so both choices work. Owner's request.

- 3 Dec 2026: the "Change rehearsal date" / "Add rehearsal" popup's title is **16px** on phones (24px
  from 640px, as before), so it fits on one line. Owner's request.

- 2 Dec 2026: in the session editor's song links, "Use song's links" is a **12px** amber pill (was a
  14px bordered button) and "+ New link" is just a "+" pill (12px), at the owner's request.

- 2 Dec 2026: a song's notes in the session editor (and the song details page's Additional notes,
  was a 4-line bordered box) are written like the sequence: a borderless,
  growing **12px** box on 24px lines (was a bordered 14px box), ghost text "- Start with keys only /
  - Drums in at the chorus" in muted; "- " at a line's start still turns into "• ". Owner's request.

- 2 Dec 2026: the sequence (session editor and song details page) is a plain text box (no border),
  **12px** (13px at first; made slightly smaller the same day), its ghost text 12px muted, at the owner's request (the step builder is kept, unused).

- 2 Dec 2026: in the sequence builder (`sequence-builder.tsx`), typed text, notes and free text are
  **12px** (`text-xs`, were 13px); the element buttons 12px (were 14px); Add / presets / Clear
  **11px** (were 12px); the own-element box (behind a "+" pill after the elements) 12px. With an empty sequence it shows ghost text
  "|| Intro | Verse | Chorus | ..." at 12px. All at the owner's request.
  The elements in the sequence are **13px** plain text, no pill (were 12px in 24px amber pills).

- 2 Dec 2026: the session's simplified view and Show changes are in the app's **Spline Sans Mono**
  (were Arial, the Gmail look), at the owner's request; sizes, bold and underlines unchanged. The
  copied email (Share › Copy, `plan-text.ts`) is still Arial at Gmail's Normal size.

- 2 Dec 2026: in the session's full view (`plan-editor.tsx`), on phones a song row's title and key
  are **14px** (`text-sm`, was 16px), still medium, at the owner's request; and the song number,
  now without its circle, is 14px bold in the type's colour. 16px from 640px; there the number lost
  its 12px circle too (2 Dec 2026, owner's request) and is 16px bold in the type's colour.

- 2 Dec 2026: in a session's Band box (`workbench.tsx`), on phones the names are **12px**
  (`text-xs`, was 14px), the size of the parts beside them, at the owner's request. 14px from 640px.
  The "Band (N)" toggle and its arrow are **13px** on phones, the setlist's size (14px from 640px),
  still medium. "Session links (N)" below it matches on phones: toggle 13px, the links 12px.

- 2 Dec 2026: in the session editor (`workbench.tsx`), on phones the service name is **20px** (was
  30px; still 30px from 640px, semibold, `text-xl sm:text-3xl`) and the date + rehearsal line above
  it is **12px** (was 14px; still 14px from 640px, medium, `rehearsal-dates.tsx`), at the owner's request.

- 2 Dec 2026: the home greeting "Hi (name)," is **20px** on phones (was 24px), at the owner's
  request; still 30px from 640px, medium (`text-xl sm:text-3xl`).

- 2 Dec 2026: the Sessions page's title "Sessions" is **20px** on phones and **24px** from 640px
  (was 30px), still semibold (`text-xl sm:text-2xl`), like the Settings and song page titles, at
  the owner's request.

- 2 Dec 2026: on Settings › Change Email or Password, the boxes' text (and their placeholder
  names) is **14px** on phones (was 16px) and **12px** from 640px (was 14px), and the "You log in
  with …" line is **12px** (`text-xs`, was 14px), at the owner's request.

- 2 Dec 2026: on the roster table (This quarter's roster and the other pages using `RosterTable`,
  `roster-results.tsx`), people's names are **light (300)**, was regular (400), at the owner's
  request. A name changed in the roster editor is still semibold, and the "+BL/TB" tags are unchanged.

- 2 Dec 2026: **Settings › Display › Font Size and Type** lets each person pick Small, Default or
  Large text (saved on their profile; `data-text-size` on `<html>`, `globals.css`). It rescales
  Tailwind's text sizes (`text-xs` … `text-4xl`; Small is about 1px smaller, Large 1–4px bigger);
  fixed pixel sizes (`text-[13px]`, `text-[11px]`) and the font itself don't change. Added at the
  owner's request. Default is exactly the sizes recorded here.

- 2 Dec 2026: the Settings page's title "Settings" is **20px** on phones and **24px** from 640px
  (was 36px), still semibold (`text-xl sm:text-2xl`), like the song page's title, at the owner's
  request.

- 2 Dec 2026: on `/songs/transpose`, the "Transpose songsheet" title is **24px** on phones (was
  36px; still 36px from 640px, semibold, `text-2xl sm:text-4xl`), and the "From the library /
  Upload a songsheet" toggle is **12px** on phones (14px from 640px) so it fits on one line. The
  intro under the title is hidden on phones. All at the owner's request.

- 8 Dec 2026: on `/songs/transpose`, the chosen song's line in step 1 ("Song name · in E") is
  **14px** (`text-sm`; was 16px), name still medium weight, at every width, at the owner's request.

- 8 Dec 2026: on `/songs/transpose`, the View / .docx / PDF buttons are **14px** on phones (was 16px;
  still 16px from 640px), medium weight, so all three fit on one row, at the owner's request.

- 2 Dec 2026: in Requests › Your requests, the status line in each request's box ("Asked (name) to
  take over. Waiting for them.") is **12px** (`text-xs`, was 14px), the size of the session line
  under "Asked to cover", at the owner's request. Its colour is unchanged (red when turned down).
  In "Asked (name) to swap: you'd take their Keys on …", the instrument is **bold** (700).

- 2 Dec 2026: on the song page (`/songs/[id]`), everything in the read-only Details card is **12px**
  (`text-xs`, was 14px): the one-line rows, the standard sequence, themes, links and notes. The
  sequence there is spaced like typed text (`SequenceView compact`: one narrow space either side of
  a bar, "||" drawn tight, "x2" right after the element); its instrument badges are unchanged
  (11px). The Details, Songsheet and Delete song card headings are **16px** semibold (`text-base`, were 18px). All
  at the owner's request. The sequence elsewhere (session plans, service page, song bank) is unchanged.

- 2 Dec 2026: the song page's artist under the title is **14px** (`text-sm`, was 16px), 4px under
  the title, at the owner's request.

- 1 Dec 2026: the song page's title (`/songs/[id]`) is **20px** on phones and **24px** from 640px
  (was 36px → 48px), still semibold (`text-xl sm:text-2xl`), at the owner's request.

- 1 Dec 2026: the song title at the top of the songsheet popups (the songs table's eye / Full size
  popup, `songsheet-preview.tsx`, and the PDF popup, `pdf-viewer-dialog.tsx`) is **16px** on phones
  (was 24px), at the owner's request; 24px from 640px, still semibold (`text-base sm:text-2xl`).

- 1 Dec 2026: the home countdown's "See you at … tomorrow" sentence is **24px** on phones (was
  30px), at the owner's request; 36px from 640px, still semibold (`text-2xl sm:text-4xl`,
  `web/src/app/(app)/home/home-view.tsx`).

- 1 Dec 2026: the inbox's updates are 13px on 18px lines (were 14px on 24px), their time 11px (was
  12px), with less padding per row, at the owner's request (`components/roster/updates-board.tsx`).

- 1 Dec 2026: on phones, the Roster page's Your Services list rows (owner's design, then made
  smaller at the owner's request): the date 12px semibold uppercase, the service badge 10px medium,
  role short names 10px, names 12px.

- 1 Dec 2026: the home greeting "Hi (name)," is 24px on phones (was 30px everywhere), at the
  owner's request; 30px from 640px. The phone's bottom bar has each page's name beneath its icon at
  **11px** regular (`text-[11px]`), at the owner's request.

- 1 Dec 2026: on phones (below 640px) the roster landing page's roster buttons (`/roster`) show
  no dates, just "This quarter's roster" / "Next quarter's roster" in one line, in the same font
  as the label above the dates on bigger screens (**12px uppercase**, `text-xs uppercase
  tracking-wider`), so they're the + button's 40px height, at the owner's request. From 640px
  they're unchanged (that label over the 16px date range).

- 1 Dec 2026: a permission group's "What this group can do" list (Manage permissions,
  `?group=<id>`) shows each permission at **13px regular** (`text-[13px]`, was 14px medium), with
  shorter rows, at the owner's request.

- 1 Dec 2026: names in the Team table (`/team`) and the Manage permissions users table
  (`/team/permissions`) are **13px** (`text-[13px] font-medium`), a little smaller than the 14px
  body text, at the owner's request.

- 1 Dec 2026: the owner switched the whole app to **Spline Sans Mono** (Setlist's font, see
  DESIGN-REFERENCE.md), replacing Geist (body) and Cormorant Garamond (headings, logo, greeting,
  login title). `font-display` still exists but now points at the same font. Unchanged: the
  countdown's Libre Baskerville and the simplified view's Arial (Gmail look). Spline Sans Mono's
  real italic is loaded (for the login title's cycling word, which stays italic at the owner's
  request); notes in sequences still use the 7° `slant`, not italic.

- The countdown once used a random display font on each visit; the owner replaced it with one
  fixed font (Libre Baskerville). It must not change between visits.
- Italic styles are not wanted for the countdown number.
- The greeting was semibold, then regular, and the owner settled on medium.
- The navbar logo was is medium.
- 1 Dec 2026: the owner asked for the top bar's logo to look like the other nav links (14px, same
  padding and hover) while keeping its medium weight and white colour. It was 20px (`text-xl`).
- 11 Nov 2026: service names in "1. Sessions to plan" were 16px; the owner asked for 13px. The rows' spacing was tightened at the same time.
- 20 Nov 2026: free text in sequences (| Transpose to E |: the builder, and the session's full and
  simplified views) is 13px, a little bigger than
  the 12px notes and element pills but under the 14px body text, at the owner's request.
- 20 Nov 2026: notes in song sequences (the builder, the session's full and simplified views,
  Show changes) are slanted 7° (the `slant` class, a skew) instead of `italic`, at the owner's
  request for a less slanted italic. Geist has no italic face, so browsers make one up at about
  twice that angle and ignore `font-style: oblique 7deg`. The typing cursor stays upright.
- 25 Nov 2026: notes typed in the sequence builder are 13px, the same as its free text (they were
  12px), at the owner's request. Still muted and slanted 7°. The read-only views are unchanged.
- 26 Nov 2026: in the simplified view, step comments and notes in a sequence (before / after an
  element, loose text, <notes> in free text) are 14px, the same as the elements (they were 12px),
  at the owner's request. Still muted and slanted.
- 26 Nov 2026: in the simplified view, free text (| Transpose to E |) and the song's notes (now a
  dot list where lines start "• ", under a bold "Notes:" on its own line) are 14px, the same as the elements, at the
  owner's request. Free text stays 13px in the builder and the full view.
- 26 Nov 2026: the simplified view now looks like the copied email in Gmail, at the owner's
  request: Arial at Gmail's Normal size, 13px (it was 14px), #222 text; section names bold and
  underlined at that size (were 16px); song lines bold (were semibold); comments Gmail's grey
  (#666666), still slanted 7° rather than italic; bars, tags and repeats in the text colour.
  Everything in it (elements, free text, comments, notes) is 13px.
- 26 Nov 2026: then 14px, slightly bigger, at the owner's request (the copied email stays at Gmail's 13px).
- 26 Nov 2026: on phones (below 640px) the simplified view and Show changes are 13px, slightly smaller, at the owner's request; 14px from 640px.
- 18 Nov 2026: the login title's cycling word ("Worship" / "Media") made italic at the owner's request; Cormorant Garamond's italic is now loaded for it.
