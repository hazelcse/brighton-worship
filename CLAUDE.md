# Brighton Worship

- **Page names (owner's wording):** a band's songs and their sequences for a service are
  **"Setlists"**: the `/sessions` page is called Setlists. The `/roster` page (Schedule → …) is
  called **"Sessions"**. Use these names in UI text, docs and when talking to the owner; the URLs,
  folders, tables and code identifiers (`sessions`, `roster`) keep their old names.

- Fonts are the owner's choice: read [FONTS.md](FONTS.md) before touching any font, font weight
  or `font-*` class. Don't change them as a side effect; if a change needs one, ask first or say
  so plainly in your summary.
- Layout measurements are the owner's choice too: read [LAYOUT.md](LAYOUT.md) before changing the
  page or nav width, padding or the roster landing page's card sizes. Same rule: ask first, or
  say so plainly. `node web/scripts/check-layout.mjs` checks them.
- **Page widths and the nav bar width** (left of "Brighton Worship" to right of the profile
  button) change only when the owner specifically asks. If you decide one needs to change, stop:
  warn the owner, explain why, and ask permission before editing.
- **Redesign in progress:** [DESIGN-REFERENCE.md](DESIGN-REFERENCE.md) records the old design
  (fonts, colours, radii, shadows) and the Setlist (setlist.moosedev.app) reference it's moving
  towards. Read it before changing colours, fonts or component styles, and keep it up to date.
  FONTS.md and LAYOUT.md still apply.
- [PAGE-LAYOUTS.md](PAGE-LAYOUTS.md) describes how every page is laid out (widths, toolbars, card
  grids, what changes on phones). Read the page's section before changing its layout, follow its
  shared patterns for new pages, and update it when a layout changes.
