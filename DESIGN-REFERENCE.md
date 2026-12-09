# Design reference (redesign)

The site is being redesigned with **Setlist by MooseDev** (https://setlist.moosedev.app) as the
reference look. This file keeps two things side by side while that happens:

1. **The old design**: what Brighton Worship looked like before the redesign (1 Dec 2026), so
   anything can be compared with or put back.
2. **The Setlist reference**: its fonts, colours, sizes and component styles, measured from the
   live landing page's CSS on 1 Dec 2026 (the app itself is behind a sign-in).

Fonts and layout widths are still the owner's choice: FONTS.md and LAYOUT.md apply during the
redesign too. Taking a font or a width from Setlist needs the owner's go-ahead first.

---

## 0. New design (in progress)

Decided by the owner on 1 Dec 2026:

- **Font:** Geist, with Cormorant Garamond headings, by default (since 3 Dec 2026); each person can switch to Spline Sans Mono everywhere in Settings (see FONTS.md). The countdown's Libre Baskerville and the
  copied email's Arial are unchanged (the simplified view moved to Spline Sans Mono on 2 Dec 2026).
- **Accent:** keep the amber `#b45309`.
- **Whites and blacks:** Setlist's neutrals, each made slightly warmer.
- **The whole page background is white** (warm white). The light grey is only for tints, insets
  and hovers.

| Token (`globals.css`) | New | Was | Setlist equivalent |
|---|---|---|---|
| Page background (`body`) | `--surface` `#fffefc` | `--background` `#f7f5f2` | `#ffffff` |
| `--surface` (cards, inputs) | `#fffefc` | `#ffffff` | `#ffffff` |
| `--background` (tints, insets, hovers) | `#f6f5f2` | `#f7f5f2` (was the page) | `#f4f4f4` / `#f9f9f9` |
| `--foreground` | `#1c1a17` | `#1c1917` | `#1a1a1a` |
| `--muted` | `#5e5952` | `#78716c` | `#555555` |
| `--border` | `#e6e3df` | `#e7e5e4` | `#e3e3e3` |
| `--ink` (dark buttons, nav) | `#14110f` | same | `#000000` |
| `--ink-foreground` | `#f4f1ec` | `#f5efe6` | `#f1f1f1` |
| `--accent` | `#b45309` | same | `#007aff` (blue) |

- **Login page:** the whole screen, white. A large left-aligned "Brighton" over the italic cycling
  "Worship" / "Media", with the Log in pill below it; on the right, a singing mic (Worship) or a
  film camera (Media) that follows the word and rocks in ticks (PAGE-LAYOUTS.md).
- **Songs and Team tables:** the songs' Type, Themes and BPM cells and the members' Email and
  instruments cells use `text-foreground/90` at 13px, darker and a
  touch bigger than the old `--muted` 12px (owner's request, 1 Dec 2026). Headers and the artist line stay `--muted`.
- **Plain card headers** (session cards without a service tint, `session-card.tsx`, and the service
  page's Session card): `bg-border/60` (about `#efede9`), darker than the old `bg-background/60`
  (owner's request, 4 Dec 2026). Tinted service card headers are unchanged.
- **Icon style** (`components/team-login.tsx`): single-weight line drawings (stroke 3 on a 100
  grid), round caps and joins, amber, with inner details at 45% opacity. Movement is in ticks
  (`step-end`), not smooth.
- **Dark mode** (2 Dec 2026, Settings › Display, per person; `:root[data-theme="dark"]` in
  `globals.css`). The shared tokens have their own dark values (below). The fixed Tailwind colours
  used for tags, chips, status dots, badges and banners (red, orange, amber, yellow, lime, green,
  emerald, teal, cyan, sky, indigo, violet, fuchsia, rose, slate, stone) have each scale **mirrored**
  in dark mode: 50 ↔ 950, 100 ↔ 900, 200 ↔ 800, 300 ↔ 700, 400 ↔ 600, 500 unchanged. So a pale
  chip with dark text becomes a dark chip with pale text, with no per-component `dark:` classes.
  Songsheet page images stay on white.
  Exceptions with their own dark values (2 Dec 2026, at the owner's request): the roster's
  highlights (`--hl-pending` not confirmed yet: amber-brown `oklch(42% 0.085 75)`; `--hl-declined`
  can't serve: red `oklch(40% 0.15 22)`; each with a brighter 1px ring; `--hl-marked` olive), since
  mirrored orange and red looked the same; the "you" highlight behind your name and part tints
  (`--part-tint`, 15% → 38%); the dashed border on draft session cards (`/sessions`): a muted amber
  `oklch(62% 0.08 70)`, `oklch(70% 0.09 70)` on hover, instead of amber-500; the session's
  simplified view (`simple-plan.tsx`) and Show changes (`plan-diff.tsx`): light grey text `#c9c4bc` instead of Gmail's `#222`, comments
  `#a39d94` instead of `#666`, links `#8ab4f8` instead of `#1155cc` (the copied email is unchanged). The calendar's absence bars keep their translucent tints with pale text in the same hue (`schedule-view.tsx`), and the service card headers have deep versions of their tints (`service-card.tsx`), 3 Dec 2026. The roster page's outlined Edit roster pencil (`revision-controls.tsx`, `/roster/current`) has a muted `#a39d94` outline and a light `#ece8e2` icon instead of `--ink`, which nearly vanished on the dark page (8 Dec 2026). `dark:` classes follow the Settings switch (`@custom-variant dark`).

| Token | Dark |
|---|---|
| `--surface` (page, cards) | `#1e1b19` (was `#171513`, lightened 3 Dec 2026 with `--background`, `--border` and `--ink`, owner's request) |
| `--background` (tints, insets, hovers) | `#2a2723` |
| `--foreground` | `#ece8e2` |
| `--muted` | `#a39d94` |
| `--border` | `#3d3934` |
| `--accent` / `--accent-foreground` | `oklch(72% 0.1 60)` (softer, was `#e08a3c`, 2 Dec 2026 at the owner's request) / `#171513` |
| `--ink` / `--ink-foreground` (buttons, phone skeleton bar) | `#57524b` / `#f4f1ec` (was `#3a3732`; lightened 8 Dec 2026, owner's request, so filled buttons don't look disabled. Text contrast about 6.9:1) |
| Desktop nav bar (`dark:bg-[#110f0d]` in `app-nav.tsx`; darker than the page, 3 Dec 2026, owner's request) | `#110f0d` |
| `--danger` | `#f87171` |

**Outline buttons use `--foreground`, not `--ink`** (8 Dec 2026). Dark `--ink` is a dark grey made to
be a button *fill*. As outline text and border (`border-ink text-ink`) it was nearly invisible on the
dark page, so buttons looked disabled. Outline buttons are `border-foreground text-foreground
hover:bg-ink hover:text-ink-foreground` (transposer downloads, roster generate/revision buttons,
roster filter, cover panel). In light mode the two colours are almost the same.

---

## 1. Old design (Brighton Worship, before the redesign)

Warm, paper-like and slightly editorial: a cream page, white cards, a serif for headings and an
amber accent.

### Fonts

| Role | Font | Notes |
|---|---|---|
| Body, buttons, forms (default) | **Geist** (sans) | `--font-geist-sans`, `web/src/app/layout.tsx` |
| Headings, logo, display text (`font-display`) | **Cormorant Garamond** (serif) | 500 and 600, normal and italic |
| Home countdown number | **Libre Baskerville** | 600, upright |
| Simplified session view | Spline Sans Mono (Arial until 2 Dec 2026; the copied email stays Arial) | Gmail layout, 14px (13px on phones) |

Full detail and history: FONTS.md.

### Colours (`web/src/app/globals.css`)

| Token | Value | Used for |
|---|---|---|
| `--background` | `#f7f5f2` | Page background (warm cream) |
| `--surface` | `#ffffff` | Cards, panels, inputs |
| `--foreground` | `#1c1917` | Main text (warm near-black, stone-900) |
| `--muted` | `#78716c` | Secondary text (stone-500); the most used text colour |
| `--border` | `#e7e5e4` | Borders and dividers (stone-200) |
| `--accent` | `#b45309` | Primary accent (amber-700): links, highlights, sliders |
| `--accent-foreground` | `#ffffff` | Text on the accent |
| `--ink` | `#14110f` | Dark buttons and dark surfaces (primary buttons) |
| `--ink-foreground` | `#f5efe6` | Text on ink (warm off-white) |
| `--danger` | `#b91c1c` | Errors and destructive actions (red-700) |

Tailwind colours used as status or category colours on top of the tokens (most used first):
amber, emerald, orange, sky, violet, rose, usually as `-50`/`-100` backgrounds with `-700`/`-800`
text. Accent tints: `bg-accent/10`, `bg-accent/5`.

### Shapes and sizes

- **Corner radius:** mostly `rounded-lg` (8px) and `rounded-xl` (12px); `rounded-full` for pills
  and avatars; `rounded-2xl` (16px) for large cards.
- **Shadows:** mostly `shadow-2xl` (dialogs, popovers) and `shadow-lg`; cards are usually flat
  with a border.
- **Text sizes:** `text-sm` (14px) is the default body size, `text-xs` (12px) for labels and
  meta; headings `text-2xl` to `text-4xl` in Cormorant Garamond.
- **Page width:** 992px (`--container-page: 62rem`), see LAYOUT.md.
- **Dialog backdrop:** black at 55% with a 2px blur.

---

## 2. Setlist reference (setlist.moosedev.app)

Clean, neutral, iOS-like: white page, pale grey cards, one monospace font for everything, and
colour only where it means something.

### Fonts

| Role | Font | Weight / size |
|---|---|---|
| Everything (headings, body, buttons, labels) | **Spline Sans Mono** (Google Fonts) | 400 body, 500 buttons, 600 small labels, 700 headings |
| Logo mark only | system rounded (`ui-rounded, system-ui`) | 700 |
| Also loaded (likely an in-app chord sheet font choice) | Fira Mono, Fragment Mono, IBM Plex Mono, JetBrains Mono, Source Code Pro | 400 / 500 / 700 |

Why monospace: chord sheets need chords to line up over syllables; equal-width characters keep
that alignment on every screen, and using it everywhere makes the brand look like the product.

### Type scale

| Element | Size / line height | Weight | Colour |
|---|---|---|---|
| H1 (hero) | 48px / 52.8px (1.1) | 700 | `#1a1a1a` |
| H2 / H3 (section titles) | 30px / 36–37.5px | 700 | `#1a1a1a` |
| Lead paragraph | 18px / 29.25px (1.625) | 400 | `#555` |
| Body paragraph | 16px / 26px (1.625) | 400 | `#555` |
| UI text, buttons | 12–14px | 500 | |
| Section number ("01", "02") | 12px, letter-spacing 2.4px (0.2em) | 600 | blue `#007aff` |
| Tiny labels ("BPM", "SETLIST BPMS") | 8–10px, uppercase | | grey |

### Colours

**Text ("glyphs")**

| Token | Value | Used for |
|---|---|---|
| `--color-glyphs-primary` | `#1a1a1a` | Headings, main text |
| `--color-glyphs-secondary` | `#555555` | Paragraphs, lyrics |
| `--color-glyphs-tertiary` | `#9e9e9e` | Hints, faint labels |
| `--color-glyphs-inverse-primary` | `#f1f1f1` | Text on black buttons / dark surfaces |
| `--color-glyphs-inverse-secondary` | `#9e9e9e` | Secondary text on dark |
| `--color-glyphs-error` | `#cc2936` | Errors |

**Surfaces (backgrounds)**

| Token | Value | Used for |
|---|---|---|
| `--color-surface-primary` | `#ffffff` | Page background |
| `--color-surface-secondary` | `#f9f9f9` | Cards, secondary buttons |
| `--color-surface-foreground` | `#f4f4f4` | Inner panels (chord sheet body) |
| `--color-surface-tertiary` | `#e2e2e2` | Pressed / keypad keys, placeholders |
| `--color-surface-text-input` | `#e5e5e5` | Inputs |
| `--color-surface-inverse` | `#1a1a1a` | Dark surfaces |
| `--color-surface-button-primary` | `#000000` | Primary (black) button |
| `--color-surface-button-secondary` | `#3b3b3b` | Secondary dark button |
| `--color-surface-button-inactive` | `#4445453b` | Disabled button (translucent grey) |
| `--color-surface-modal` | `#ffffff` | Dialogs |
| Header | white at 80% opacity | Sticky translucent top bar |

**Borders**

| Token | Value |
|---|---|
| `--color-border-primary` | `#e3e3e3` |
| `--color-border-secondary` | `#efefef` |
| `--color-border-inverse` | `#2a2a2a` |

**Accents (each has one job)**

| Token | Value | Job |
|---|---|---|
| `--color-theme-blue` | `#007aff` (iOS system blue) | Call-to-action buttons, sliders, Play, section numbers |
| `--color-theme-green` | `#41a57c` | The current song's header bar |
| `--color-theme-yellow` | `gold` (`#ffd700`) | Highlights / arrangement tags |
| Purple | `#c084fc` (violet-400) | Arrangement section colour |
| Brand orange | logo only | Not used in the UI |

It also carries the stock shadcn/ui tokens (`--primary: #171717`, `--secondary: #f5f5f5`,
`--muted-foreground: #737373`, `--border: #e5e5e5`, `--destructive: #e40014`, `--radius: .625rem`),
so it's built on Tailwind + shadcn with the palette above layered on.

### Components

| Component | Style |
|---|---|
| Primary button (header) | black `#000`, text `#f1f1f1`, 12px / 500, padding 8×16, radius 10px |
| Primary button (hero, Play) | blue `#007aff`, white text, 14px / 500, padding 10×24, radius 10px |
| Secondary / toggle button | `#f9f9f9`, 1px border `#e3e3e3`, 12px / 500, padding 6×10, radius 8px |
| Card (mockup window) | `#f4f4f4` or `#f9f9f9`, 1px border `#e3e3e3`, radius 14px, shadow `0 25px 50px -12px rgb(0 0 0 / .25)` |
| Phone frame | `#f9f9f9`, 1.5px border `#e3e3e3`, radius 20px, shadow `0 20px 25px -5px / 0 8px 10px -6px rgb(0 0 0 / .1)` |
| Row inside a card | white, padding 6×16, shadow `0 1px 3px rgb(0 0 0 / .1)` |
| Current-song bar | green `#41a57c`, white bold text, tempo and key on the right |
| Chips (arrangement items) | white, thin border, small radius, 12px |
| Slider | blue fill, light grey track, white round handle |

### Layout

- Centred hero (96px top padding), then feature sections with 56px × 80px padding that
  alternate copy left / mockup right.
- Each feature: blue numbered label → 30px bold title → two lines of grey copy, next to a live,
  animated mockup.
- Large white space, thin light borders, soft wide shadows, no gradients.

### Principles

1. Form follows content: the chord sheet's needs (alignment, chord vs lyric hierarchy) set the
   look.
2. Restraint: greyscale base; each accent colour has one meaning.
3. Show, don't tell: animated mockups instead of long copy.
4. Readable at a glance: bold chords, high contrast, an obvious "current song" bar.
5. Native feel: iOS blue, pill buttons, sliders and steppers.

---

## Old → Setlist at a glance

| | Old (Brighton Worship) | Setlist |
|---|---|---|
| Page background | `#f7f5f2` warm cream | `#ffffff` white |
| Card / surface | `#ffffff` | `#f9f9f9` / `#f4f4f4` pale grey |
| Main text | `#1c1917` | `#1a1a1a` |
| Secondary text | `#78716c` warm grey | `#555555` neutral grey |
| Faint text | (muted only) | `#9e9e9e` |
| Border | `#e7e5e4` | `#e3e3e3` |
| Primary button | ink `#14110f` | black `#000` (header) / blue `#007aff` (CTA) |
| Accent | amber `#b45309` | blue `#007aff` (+ green `#41a57c` for "current") |
| Danger | `#b91c1c` | `#cc2936` |
| Body font | Geist | Spline Sans Mono |
| Heading font | Cormorant Garamond (serif) | Spline Sans Mono 700 |
| Radius | 8–12px | 8–10px buttons, 14–20px cards |
| Shadows | mostly on dialogs | soft, wide shadows on floating cards |
