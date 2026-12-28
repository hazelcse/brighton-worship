# Page layouts

How every page in the app is laid out, as of 11 Nov 2026. Read this before changing a page's
layout, and keep it up to date when you do. The measurements the owner chose on purpose are
protected in [LAYOUT.md](LAYOUT.md) (and checked by `web/scripts/check-layout.mjs`); don't change
those without asking. Fonts are in [FONTS.md](FONTS.md).

**Page widths and the nav bar width are owner-only** (restated 13 Nov 2026): never change a page's
width, or the nav's span from "Brighton Worship" to the account (profile) button, unless the owner
specifically asks. If Claude decides one needs to change, it must first warn the owner, explain
why and what would change, and ask for permission; no edit until they say yes. See
[LAYOUT.md](LAYOUT.md#page-widths-and-the-nav-bar-width-owner-only).

Sizes: Tailwind units are 4px (`p-4` = 16px). `max-w-md` 448px, `xl` 576, `2xl` 672, `3xl` 768,
`4xl` 896. Breakpoints: `sm` 640px, `md` 768, `lg` 1024, `xl` 1280 (window widths).

## The frame every signed-in page sits in

- **Nav bar** (`web/src/components/app-nav.tsx`): `sticky top-0 z-30 bg-ink`, 56px tall. Contents
  span the whole window (`grid h-14 grid-cols-[1fr_auto_1fr] px-4 sm:px-6`, since 1 Dec 2026):
  "Brighton Worship" at the left edge (styled like the page links: 14px, `rounded-md px-3 py-2`,
  hover tint, but medium weight and full white" (Youth Worship and Youth Media:
  followed by a small orange-400 superscript "YF", 0.55em, same font; also in the phone top bar;
  media teams: "Brighton Media"), the menu centred (Main Media: Schedule and Team only), and the
  **inbox** (36px icon with an orange unread count) + account icon at the right edge. From md only.
- **Phones: top and bottom bars** (below md, since 1 Dec 2026; `web/src/components/bottom-nav.tsx`).
  No dark nav bar or sidebar. **On the landing page only** (`/home`, `/media`, `/serving`), a light
  top bar (`sticky top-0`, 56px, the page's colour): a **+** button at the left (opens
  New absence / New swap / New takeover, as on the Sessions page (`/roster`), dropping down from the left edge; only
  New absence without roster access; no + for root and observers, who are on no roster), the team's name ("Brighton Worship" / "Brighton Media", 14px medium, black)
  centred, and the inbox at the right. Other pages have no top bar. On every page a **black**
  bottom bar (`bg-ink`, `fixed bottom-0`, 56px plus the safe area), five even slots, each an icon
  (22px) with its name beneath (11px): up to **3 pages** the person picks in **Settings › Mobile
  Navbar** (`profiles.bottom_nav`, in the order they ticked them), split either side of the
  **Pages** button (a 2×2 grid icon, always in the middle; half the pages, rounded up, on its
  left), then **Profile** at the right end, always there. Unlit slots are 55% white; the current
  page's (or Pages, when you're on one of its pages, or an open sheet's button) full white. Counts
  are small orange badges on the icon (Pages shows the total of its pages'). Before someone picks,
  the bar holds Roster, Sessions (or Services) and Songs, as far as they have them (`bottomNavPages`,
  `web/src/lib/nav.ts`). **Pages** opens a sheet that slides up above the bar listing every page
  that isn't in the bar, with its icon (**Home** first: their landing page, `/home`, `/media` or `/serving`, which can also be put in the bar); **Profile** opens one with the profile menu (plus the
  Dev/Root/Observer pill, and Develop for developers). Icons (`web/src/components/nav-icons.tsx`,
  chosen by the owner): Roster calendar-week, Absences calendar-off, Team users, Sessions
  playlist, Services praying hands (Phosphor light), Tracking bar chart, Songs file-music,
  Projection presentation, Home home, Pages layout-grid, Profile user-circle (Tabler outline unless noted).
  Anything fixed to the bottom of a page (the schedule's + button, the workbench's song bank sheet
  and its button) sits `var(--bottom-nav)` higher so the bar doesn't cover it. The Pages and
  Profile sheets and their backdrop open over the song bank sheet (z-45 over z-40; the bar is z-46).
- **Profile menu** (account icon): name and email, then the person's team. Someone on more than one
  team gets a full-width **Team** dropdown there instead (their teams in team order, the current one
  picked); choosing a team switches to it at once and opens its home (`switchTeam`,
  `web/src/components/team-switcher.tsx`). Everyone gets a **Settings** link (to `/settings`: the
  phone's bottom bar, and for someone on both a worship and a media team, where they land). Developers instead get **View or act as**: Developer,
  Lead, the current team's groups, then "A person" — a dropdown of everyone on every team, under one
  heading per team (someone on two teams is listed under both); picking someone on another team
  switches to that team first. No Manage permissions link here (removed 1 Dec 2026, owner's request):
  leads reach it from the Team page.
- **Inbox** (`web/src/components/inbox.tsx`, for anyone who can see the roster): the roster
  updates, newest first (new ones tinted, linked ones clickable). A popup under the icon, 384px
  wide, right-aligned, max 512px tall with the list scrolling; below 640px it spans the window
  less 16px each side. Opening it marks everything read. Swaps name both sides short so the
  chips fit on a phone: "EG (EM Sun) – Sun 6 Dec ↔ Keys (EM PnP) – Thu 24 Dec" (short parts as on
  the requests board, Vox for vocalists; "Sunday Service" → "Sun", "Prayer & Praise" → "PnP";
  since 2 Dec 2026).
- **Page area** (`web/src/app/(app)/layout.tsx`): `<main className="mx-auto w-full max-w-page
  flex-1 px-4 py-6 sm:px-6">`. `max-w-page` = **992px** (`--container-page: 62rem` in
  `globals.css`), so the usable width is **944px** from 640px up (window − 32px below that). Pages
  no longer line up with the nav's ends (the nav is full width since 1 Dec 2026).
- Pages are either **full width** (944px) or set their own **narrower centred column**
  (`mx-auto max-w-2xl` 672px or `max-w-3xl` 768px). Nothing goes wider than the page area; wide
  tables scroll sideways inside their box instead.

## Shared patterns

- **Back link** above the title: `text-sm text-muted hover:text-foreground`, "← Roster".
- **Page titles**: `font-display text-4xl font-semibold` (36px) on detail and admin pages;
  `font-display text-3xl` (30px) on Tracking, Pending and the workbench (the workbench's is 20px
  on phones, `text-xl sm:text-3xl`); Home's greeting is `text-xl sm:text-3xl` and the Sessions
  title `text-xl sm:text-2xl` (see FONTS.md). Songs and Team have **no title**: their toolbar is the header.
- **Header row**: title left, buttons right, `flex flex-wrap items-end justify-between gap-3`.
- **Buttons** are 40px tall (`h-10`): primary `rounded-lg bg-ink px-4 text-sm font-medium`,
  secondary `rounded-lg border border-border bg-surface px-4`, icon-only `h-10 w-10 rounded-lg`
  (+, bin, !). The session workbench uses 36px (`h-9`) buttons.
- **Gallery cards** (none now: Songs and Team used them until 1 Dec 2026, now a table and rows): `rounded-xl border border-border bg-surface p-4`, lift on hover
  (`hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-md`), in
  `grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4`: 4 per row on
  desktop, 3 from 1024px, 2 from 420px, 1 on small phones.
- **Link cards** (Sessions, permission groups): same box, `hover:border-accent/50`, in
  `grid gap-3 sm:grid-cols-2 lg:grid-cols-3`.
- **Section card**: `space-y-3|4 rounded-xl border border-border bg-surface p-4 sm:p-5`, h2
  `text-lg font-semibold`.
- **Bordered list**: `overflow-hidden rounded-xl border bg-surface` → `ul divide-y` → rows
  `px-4 py-3 hover:bg-background`.
- **Empty state**: `rounded-xl border border-dashed border-border p-6|p-10 text-center text-sm
  text-muted`.
- **Dialogs**: `<dialog className="m-auto w-[calc(100%-2rem)] max-w-… rounded-2xl bg-surface p-0
  shadow-2xl">`, inner `max-h-[85vh] overflow-y-auto p-6`, title `font-display text-2xl|3xl`.
- **FilterMenu** (`web/src/components/filter-menu.tsx`): 40px trigger with funnel icon; width set
  by the page (`w-36` on Songs); popover 240px.
- **Roster table** (`roster-filter.tsx`, `roster-results.tsx`): chip filters
  (`h-8 rounded-full`; root and developers also get a "People" chip-sized dropdown, searchable
  tick boxes, that keeps only the sessions those people serve at, shown at every width; below 640px
  as a 40px square `rounded-lg` button with only a person icon (an orange dot while anyone's picked),
  beside the phones' Filter button, also a 40px square with only the filter icon (an orange dot while
  sessions are filtered out); both at the left of the row, no words or arrows, since 1 Dec 2026), then
  `overflow-x-auto rounded-xl border` table (the viewer's own part cells, not the date, get a 2px
  soft orange (orange-300 at 70%) inset border; root and developers get it only on published rosters, not the roster editor; a 32px round eye button at the right end of
  the filter row (black with a white eye when on, white with a black border and eye when off), shown at every width when the viewer is on the roster, turns it off and on, remembered per browser; just left of it, 8px apart, a matching round person button shows only the viewer's own sessions, off each time the page opens (28 Dec 2026, owner's request)), `text-[13px]`, sticky
  header. Date is followed by a **Rehearsal** column ("Tue 1 Dec", "–" for none; left out when no session shown has a rehearsal, e.g. media crews),
  then Service, with short names: "EM Sun Svc", "CM Sun Svc", "EM PnP", "CM PnP" (28 Dec 2026, owner's request). The **Service** chips are only the roster's own kinds of session, then Ad-hoc (Main: Sunday
  service, P&P, Ad-hoc; Youth: Saturday service, Ad-hoc); Ministry only when it has EM or CM
  sessions. **Phones (below 640px)**: the Ministry and Service chips are one `h-10` "Filter"
  dropdown (tick boxes under Ministry and Service, at least one on in each; plain border, never
  orange) at the left of the filter row; the roster editor has it in its header instead. The filter
  row stays on one line on phones (8px gaps), and the "N sessions" count is left out when it doesn't fit. After a cell edit the count reads "N sessions · checking…"
  while the roster is re-checked in the background; if that fails, one red line of text sits between the filter row and the table. Scrolls sideways (one column per role; Youth Worship adds Mentor after Drums, then **Pre-service** and **Ministry time** columns, set off by a line on their left, each name followed by its part in small muted text, e.g. "Vox", "AG"; the lead clicks them on the roster editor to change who); below 640px the Date column stays frozen at the
  left (opaque, thin line on its right) while the rest scrolls under it.

## Pages

### Outside the app frame

**`/` Login** (`web/src/app/page.tsx`, `components/team-login.tsx`):
the whole screen, white (`bg-surface`), minimal, no page-width column. Side padding 24px → 48px
(sm) → 80px (lg) → 112px (xl). From lg, two columns, vertically centred, the pair centred on the screen with a
96px gap between them (128px from xl): on the **left**, "Brighton"
over the team word in *italic*, each on its own line, left-aligned, semibold, 60px → 96px (sm) →
128px (xl), with the **Log in** pill under it (`bg-ink`, rounded-full, 16px, 40px gap); on the **right**, a line-drawn amber picture that follows the
team word: a **handheld singing mic** for Worship, a **film camera** (two reels) for Media (256px,
320px from xl). It **tilts back and forth between -6° and 6°, one jump every 0.75s** (still under reduced motion) and
flips in when the word changes. Below lg (phones, narrow tablets) there's no picture: just the title
and pill, with the team word in the amber accent instead of the text colour.
The team word **cycles every 3 seconds** between the kinds of team that exist ("Worship" ↔
"Media"), with the flip-in animation (skipped under reduced motion). The dialog is just "Log in". The word showing has no effect: logging in opens the person's
own team (Main before Youth). Someone on both a worship and a media team lands on the kind chosen in
**Settings** (`profiles.landing_kind`; worship by default). Root and observers get their own view.
Until the team list arrives the title shows "Brighton / *Worship*".

**`/media`**: the media teams' home, laid out like `/home` (same 672px column, countdown, notices
and broadcasts, then the next session's card) with the crew in place of the band: the card's last
block is **Crew** (role → names in the team's role order, your own name in bold), and its songs are
the worship service it crews once that plan is published; the card then opens that plan on
`/projection/[id]`. Notices: "<worship team>'s plan for <service> on <day> has been published / updated" for plans of
services their team is linked to, opening it on `/projection` ("View plan" / "See what changed"); no
publish-due notices. Loader: cameras, stage lights and a clapperboard.
It sits in the same frame as every signed-in page: the shared nav bar ("Brighton Media", leading back to `/media`; profile menu with the team
dropdown, View as and Log out as above) and the 992px column. Main Media's bar holds **Schedule**
(Roster, Absences) and **Team**, which open the worship app's roster, absences and team directory
pages for their own team; Youth Media's holds none yet. Then **Services** and **Projection** (the
lead: a Services dropdown of Services, Projection, Tracking; Projection's count of new or changed plans
shows on it). No Sessions or Songs for media teams. Other
worship-app pages send media team members back to `/media`, and media pages send worship members
to `/home` (`requireUser(kind)`; `"team"` pages also let in `usesTeamPages` media teams).

**`/change-password`**: dark full screen, one centred 384px card (`max-w-sm rounded-2xl p-6`),
title `font-display text-3xl`, form, "Log out" link.

### Home

**`/home`**: narrow column **672px** (`mx-auto max-w-2xl space-y-5`). Title "Hi (name),". Then
the dark countdown card (`rounded-xl bg-ink p-6`; on the day of an EM / CM Sunday service they're
serving at, its contents are replaced, in Singapore time: 12am-5am before a morning one, one of
the "go to sleep" messages picked at random per visit (those serving CM also get the Chinese ones) (`sunday-message.tsx`; it stays put through
the 30-second refreshes), its headline in the countdown's sentence size (a Bible reference beside it
in 14px) and a line naming the service and its time in its small line; 6am-7:45am (EM and CM Sunday services both start at 7:45am), one of the "rise and shine"
messages, picked the same way (some only for CM, the band, or worship leaders and vocalists); for 1.5 hours after the service ends (CM 10:45am, EM 1pm, and also after an EM / CM
Prayer & Praise, 10:30pm; `SERVICE_END` in `lib/night-owl.ts`), one of
the "thank you" messages, picked the same way (some only for CM or the media crew; lunch / nap ones not after a P&P), and tapping the card shakes it (the phone
buzzes where it can) and shoots little 👍 out of it from where it was tapped (`thanks-card.tsx`;
no shake under reduced motion). When the thank-you ends, the card and the session card below move
on to their next session; if they have another session later that day (the Sunday service always
comes first, e.g. a baptism after it), they move on as soon as the service ends instead, with a
"Jiayou! 加油 💪" line (14px, above "Your next session") until that one starts. On their birthday
(set on the member form; a 29 February one shows on the 28th in other years), "🎂 Happy birthday, <first name>! 🎉"
(font-display, 24px, 30px from 640px) and a 14px line under it head the countdown box (20px above the rest), flashing four
times as the page opens (`birthday-message.tsx`; still for reduced motion); with no countdown box (no session
coming, the thank-you card, root's overview) it gets its own box in the countdown's dark style under the greeting. Other sessions
(Saturday, ad hoc) stay until midnight), then broadcasts and notices together
(`space-y-3`: broadcast cards, then the accent-tinted notices list), then the next session's card
(songs, then band in two columns once the card is wide enough; a Youth Worship session with
pre-service and ministry time splits the band block into three headed parts, **Pre-service**,
**Main service** and **Ministry time**, always all three, each place as "Vox" /
"AG" / "Keys" with the name, or a muted "Nobody", a faint line between each part). Its worship leader's card always opens: `/roster/requests`
while they haven't confirmed; otherwise the session in view mode, published or not (not started yet: opening it starts
the plan, as on Sessions). With no upcoming session: the
dashed "not on any upcoming sessions" box, then broadcasts and notices.
- **Root** (on no team) gets the **wide** page (`<WidePage />`, max (window + 992px) ÷ 2) and no
  countdown: title, broadcasts and notices, then two columns from 1024px (48px apart, top-aligned):
  **Youth service** (the coming Saturday) on the left and **Main service** (the coming Sunday) on
  the right; stacked below 1024px (Youth first, 24px apart). Each has a
  heading row (name left, long date right), the worship team's session cards for that day (the
  usual card: songs, then band; the card opens the plan, switching root to that team), or a dashed
  note when nothing's published. Each is a **service card** (`service-card.tsx`): the session card
  plus, for services with a media crew (EM Sunday, EM PnP, YF Saturday), a last **Media crew** block:
  one line per role (96px role column, two columns once the card is wide enough, like the band), grouped under "team · session" only when
  there's more than one, or "No media crew on a published roster yet". If no service that day has a
  crew, any crew rostered that day gets a card of its own under them. The card's header is tinted
  by service, soft and low-saturation (dark mode: the same hues deep, e.g. EM Sunday `#2d3327`, in `service-card.tsx`): EM Sunday sage `#e9ede3`, CM Sunday slate blue `#e4e9ef`,
  EM PnP clay `#f1e7dc`, CM PnP lavender `#ebe6ef`, ad hoc dusty rose `#f0e3e3`, YF Saturday
  straw yellow `#f2ecd6`.
- Notices, in order: "you haven't confirmed", plans due to be published, plans published or
  updated, then **band changes** (someone else changed the band of an upcoming session they're on:
  roster edits, take-overs, swaps), worded as in the inbox, each with "See
  updates" (opens the inbox). A band change shows on one visit only: it's marked seen when shown and stays until
  they leave the page (`profiles.home_band_seen_at`, `web/src/components/home-notices.tsx`).

### Sessions (`/roster`, formerly Roster)

**`/roster` as root** (Schedule → Sessions): not the landing below. Title "Rosters" with the quarter
under it, then one button per team (grid, 1 → 2 per row from 640px): a dark button (team name over
the date range, →) for a team with a roster published this quarter, opening it (`/roster/current`);
otherwise a dashed card ("No roster published this quarter") that isn't a link. Every button
switches root to that team first.

**`/roster` (landing)**: full width, fills the window height (`min-h-[calc(100dvh-8.5rem)]`,
`gap-4`). Top row: dark "This quarter's roster" card (max 576px) and, when published, a 224px
"Next quarter" card; on the right, for editors, a dark 40px **calendar icon** menu (new roster, ad-hoc, broadcast) and, 8px after it, everyone's dark **+** menu, each item with an icon:
"New absence" (calendar with a ×), which opens the calendar's absence form in a popup right here, "New swap" (two arrows), a
popup to pick one of your coming services, who to ask and optionally a date of theirs to swap, sent
as the same direct request as the Requests board's, and "New takeover" (person and arrow), a popup to offer to take over someone else's service: a search box for the person's name (typing filters a dropdown of team members serving in a part you play), then a dropdown of that person's coming services you could take over (you play the part, are free that day and not already serving), and "Offer to take over"; the person is asked to agree (✓) or not (✗) under Requests. All on the same line as the roster button on every
screen (phones too; there the roster buttons are 40px tall like the + and show only
"This quarter's roster" / "Next quarter's roster", no dates). When both
are published (every screen, everyone; max 576px from 640px up) they're
one button (`quarter-switch-button.tsx`): press and hold (touch or mouse) flips it
between this quarter (dark) and next quarter (light, like the desktop card), two dots show which,
and a tap opens the one showing. **Phones (below 640px, since 1 Dec 2026)**: the top (roster
button(s), +, and the "Your Services" heading) is frozen (`sticky top-0`, white, a line under it)
and the services scroll under it (no line under the top, no gap before the first row). Your
Services is a **list**, not cards, running edge to edge (12px inside each side): one row per
service, a 56px left column with the date ("27 DEC", 12px semibold) over a 10px badge with the service's short name (EM Sun, CM Sun, EM PnP,
CM PnP, YF Sat; anything else its own name, cut with "…") in its ministry's roster colour (EM
sky, CM rose, otherwise violet), a line, then who's serving in two columns (role short in 10px
muted, Vox for vocalists, then the name, 12px). No Requests / Actionables box: a round black 56px
button (an open envelope with a "?" sheet; while something waits on you (a request to confirm,
someone asking you to cover, a band leader / talkback handover offered to you, or a session you're
away for that needs sorting) the envelope shakes left, right, left every 2s, since 2 Dec 2026; still
for reduced motion; and a small orange dot at its top right shows how many, 99+ past 99, since 8 Dec 2026) at the bottom right above the bottom bar opens
**`/roster/requests`**, the same board on its own page: a short 32px top bar (pulled 12px up into
the page padding) with a ← arrow (to the Sessions page, `/roster`) and "Requests" (leads: "Actionables"), the bottom bar still below; the board in no card,
edge to edge with a line above and below. "Asked to cover" rows stay one line with the → at the
right (the text wraps in its column; phones show just "→", from 640px "View →"; since 2 Dec 2026).
**Your requests** (since 2 Dec 2026): one block per session, by date, headed with every part
you're handing on in short form ("EG+BL/TB: EM Sunday Service, Sun 6 Dec"; EG, AG, WL, Vox,
Keys…; BL/TB for band leader / talkback, as across the app), then a bordered box per ask
with its 12px status, the part in bold ("Asked Sam to swap **EG**: you'd take their **Keys** on …",
"Asked Alex to take **BL/TB**. Waiting for them."), edit / withdraw on the right. Band leader /
talkback handovers are boxes in their session's block (no separate "Your band roles" section any
more), with the same edit button: a picker of who else in the band can do it, Cancel and Save
(Save sends the new ask and cancels the old one). The board's accept / decline buttons (everywhere) are
36px borderless circles, pale green with a green check and pale red with a red ×, Tabler's
outline check and x (2px lines), since 1 Dec 2026. Can-you-serve rows: the service name on the first line, "Sun 10 Jan ·
Worship Leader" on the second, the two buttons at the right. Below,
**Your Services** and the **Requests** panel (root: **Actionables**) share the rest of the
height equally (`flex-[1_1_0px]` each, so content doesn't skew the split; space is left blank when
there are few services; with none, an animated wind-and-leaf picture, `wind-leaf.tsx`, sits
centred in it over "No confirmed services coming up."). Requests is at least **288px** tall
(`min-h-72`): when the service cards are taller than their share (Youth Worship's, with pre-service
and ministry time), the page grows past the window and scrolls, on phones and desktop alike. Your Services has no box or border: an `text-lg font-semibold` h2
over **one sideways-scrolling row** of gallery-style cards (`drag-scroll.tsx`), as wide as the
gallery grid's columns (4 per row from 1280px, 3 from 1024px, 2 from 420px, 75% on small phones so
the next card peeks in). The row snaps to cards; touch and trackpads scroll natively, and a mouse
can press-and-drag it (with a short glide, stopping at either end, never looping); fades show on
whichever side has more. Cards: their confirmed upcoming services on any published roster, with
the date, service name and the band (role short name + name; never songs). Youth Worship's
cards show up to three small uppercase headed parts, **Pre-service**, **Main service** and **Ministry
time** (Vox / AG / Keys + name), pre-service and ministry time only if the viewer is on
them (on neither: just the band, no headings), a faint line (`divide-border/50`) between each. Phone rows do the
same, under 10px headings. A card links to the
session once its plan is published, otherwise it isn't clickable. Requests is a bordered box with
a scrolling list; each request has its buttons (✓ / ✗, for band role takeovers and offers to take over your service too) on the right, unless
any one request's text and buttons can't share a line, then every request puts its buttons on a
row of their own underneath, right-aligned (`useStackedRows` in `requests-board.tsx`). Roster updates moved to the nav's inbox. Below 640px the top row stacks.

**`/roster/new` (Rosters)**: narrow **672px**. Back link, title "Rosters" + "Past rosters →" at the right, level with the back link.
List of roster rows (`rounded-xl border px-4 py-3`); selecting one shows open/delete icon tiles;
a dashed **+** square adds one (dialog with a quarter picker, 2 → 4 columns).

**`/roster/past`**: full width. Title "Past rosters" + intro; one bordered list of rosters with a
status pill on the right.

**`/roster/current`** (and `?quarter=next`): **the whole window wide** (`<WidePage full />`, since
1 Dec 2026 at the owner's request; still the page's 16px / 24px side padding). Back link; quarter label over the date
range title (phones, below 640px: the quarter, e.g. "Q4 2026", is the 36px title and the date range
sits small under it, `text-sm text-muted`; instead of the Edit / Continue editing button, leads get a
small 32px pencil, muted, right of the quarter); root gets "Edit" (dark). Legend line, then the roster table (scrolls sideways). Each
column is only as wide as its widest entry; when the window is wider, the spare width goes into
equal empty gaps between the columns (`roster-results.tsx`, 1 Dec 2026), so cells and the orange
"your part" box don't stretch. Phones (below 640px): each date is two lines (weekday, then "6 Dec") and
service names wrap onto two balanced lines (Service column at least 112px). This
week's rows are bold between two heavy lines; earlier weeks are faded (`opacity-70`) and start
hidden. A small triangle in the left side padding (16px wide, so it fits the phone gutter), centred
on this week's heavy top line, shows / hides them (▸ hidden, ▾ shown; `past-rows-toggle.tsx`).

**`/roster/absences`** (everyone signed in: no permission needed for your own absences; leads and
root also see others' and every service): full width. From 1024px: calendar on the left, a **320px** side column on
the right, the whole thing filling the window height. Calendar: month header with Today and
arrows, 7-column grid (96px rows on phones, stretching at lg). Side column: cover panel (if any; Take over and Swap buttons
with no explanation under them since 2 Dec 2026, only "None of your sessions can be swapped with …"
when Swap is greyed out)
and the scrolling **Absences** list (root and developers: a borderless filter icon opening a tick-box list, "Only me" and "Everyone" first,
then each person with an absence (no search); it filters the calendar too), with "+ Create absence"
under it. List rows read "Name – 08 Dec 2026" (or "08 Dec 2026 – 10 Dec 2026"), dates in DD MON YYYY
(since 8 Dec 2026). A team's **lead** can open any of their team's absences (list, calendar bar or day
popup) in the same form as the person ("Edit Sam Lee's absence") and change or delete it as they would;
a clash goes through the same cover popup, worded for that person (since 8 Dec 2026). A lead's Create
absence form starts with a **Name** box (`person-picker.tsx`): "Me" (picked at first), then their team
A–Z; typing searches, names starting with it first, then a later word starting with it, then names
containing it ("max": Maxine before Emax). Root only views.
The **absence form** (popup): date boxes show and take DD MON YYYY ("08 Dec 2026"; `date-field.tsx`: type
it, or the calendar button at the right opens the browser's picker), Date (or Start / End date with Single day unticked), Single day, then
for a new absence a **Repeat** select (since 7 Dec 2026; Google Calendar's options, worded from the start
date: Does not repeat, Daily, Weekly on Wednesday, Monthly on the first / … / last Wednesday, Annually on
July 1, Every weekday (Monday to Friday)) and, once it repeats, an **Ends** date beside it (3 months on at
first, a year for Annually; up to 2 years, 10 for Annually); Reason; Delete / Cancel / Save. A repeat is
saved as one absence per run of days (touching runs joined, so Daily is one block and Every weekday one
block a week) sharing a series; its days that clash with sessions go through the usual cover popup together.
Opening one shows "Part of a repeating absence (Weekly on Wednesday, until 30 Mar 2027). Changes here are
for these days only." in a grey box instead of Repeat, and its Delete opens a **Delete repeating absence** popup
like Google Calendar's (352px, rounded-2xl): radio buttons This absence (picked at first), This and following
absences (the ones left then say they stop at the last of them), All absences (past ones too), then Cancel and a
red OK. Read-only views list a Repeats line. **Root** sees every team's services, rehearsals and absences, and its filter starts with a
**Teams** group (EM Worship, EM Media, CM, Youth tick boxes; none = all) above "Only me"/"Everyone":
it narrows the calendar's services and rehearsals, the absences and the people list. EM Worship = EM
sessions and people with an EM share; EM Media = Main Media's sessions and members (it only crews
the EM service); CM = CM sessions and people with a CM share; Youth = Youth teams' sessions and
members. Event chips name the ministries: "EM/CM Svc", "EM/CM PnP",
"EM/CM Rehearsal", "YF Svc", "YF Rehearsal", "Other". Each chip's dot (and the day popup's) is
the service's Services-page colour (`SERVICE_BAR`, a deeper shade of its card tint; a rehearsal
takes its service's), one dot per service in the chip, e.g. "EM/CM Svc" shows EM's and CM's. Below 768px the create button floats bottom-right as a round 56px button, and swiping
the calendar sideways changes month (left = next, right = previous; mostly-horizontal swipes of
50px+ only, with a short slide-in).

**`/roster/[id]`** (view any roster): full width. Back link, quarter label + date range title;
"Continue planning" (draft) or "Edit" (published). Notices capped at 672px, then the roster table.

**`/roster/[id]/plan`** (Plan the roster / Edit sessions): full width, sections 40px apart
(`space-y-10`). Header: label, title, date range; right: **bin** icon (delete draft) or "← Back
to the roster".
1. **Sessions to plan**: heading row with "Session defaults" and a **+** icon button; one bordered
   list grouped by date (112px date column; rows `px-3 py-1.5`, session lines `px-2 py-1`,
   service names 13px).
2. **Rules**: "+ Add rule", three collapsible bordered groups.
3. **Generate**: a section card, two columns from 640px, then the generate controls.

**`/roster/[id]/generated`** (the roster editor): **the whole window wide** (`<WidePage full />`, no max
width, since 8 Dec 2026, owner's request; was max (window + 992px) ÷ 2), keeping the usual 16px / 24px side
padding, so the roster columns get all the room on desktop. Phones are unchanged (already full width). Header stacks below 1024px: title ("Generated roster"
or the quarter) left; right: Loads (orange pill), back to planning, Reset, Save draft, Publish
(all `h-10`). Editing a published roster: the Published / Unpublished changes / Editing badges sit
to the right of the title at every width (each wraps on its own), and the buttons are Load, Reset,
Edit (or ×, save), Republish. Stacked (below 1024px) there's 16px between the date range and the
button row. **Phones (below 640px)**: the Ministry and Service chips are replaced by one `h-10`
"Filter" dropdown (`MobileRosterFilter`, styled like FilterMenu; checkboxes grouped under Ministry
and Service, at least one on in each) at the left of the button row, with Load / Reset / Edit
right-aligned on the same row. The **Loads** popup's table: Name, Instruments, Services, P&P (only
with P&Ps), Weighted load, EM / CM and EM share (target) (only with EM/CM sessions); the note above
it says only what applies (Youth: just "Weighted load = sessions × session weight."), and the
weights panel's "Split EM/CM" row is likewise left out. Body: roster table; from **1280px** a 256px side column (warnings,
result, rules, weights) sits to its right, otherwise it drops below the table.

### Setlists (`/sessions`, formerly Sessions)

**`/sessions` as root** (nav: **Services** › Services, Tracking): not the page below. Title
"Services" + subtitle, then every worship team's services on published rosters over the next 28
days, by date: a muted date heading (14px), then that day's service cards (as on root's home: session,
band, media crew where the service has one) in a grid, 1 → 2 per row from 1024px, top-aligned, 16px
apart; sections 24px apart. Nothing in that time: a dashed note. Opening a card switches root to its team.
A media session that crews no worship session (an unlinked ad hoc event, say) is a card of its own, its
crew where the band would be.

**Service cards under a date heading** (root's, observers' and teams' Services, root's and observers' Home; `sticky-day.ts`): the card
header shows no date, and the date heading sticks to the top of the screen while its cards scroll (under the
56px nav on desktop and the 56px top bar on the phone's Home; page-coloured, out through the side padding),
until the next date pushes it off.

**A team's Services** (`/sessions/services` for a worship team's lead, nav **Sessions** › Services;
`/services` for everyone on a media team, nav **Services**, a dropdown with Services for the lead):
title "Services" (no subtitle), the same layout and coloured card headers as root's Services above, limited to services the team serves
at: its standard services (with the other teams serving at them) and its own ad hoc services, linked or
not. Another team's ad hoc service appears only once it's linked to one of the team's own. Only the
worship lead's own team's plans open from a card; nothing switches team. Media and worship teams
alike (since 4 Dec 2026; media's used to be "Week 3 of November" sections): one section per date,
headed with the long date (sticky), its services two to a row from 1024px, one per row below.

**A lead's service** (`/services/[id]` for a media lead, `/sessions/services/[id]` for a worship
lead; `[id]` is their own team's session in it): opened by clicking a card on their Services page
(members' cards don't open; leads' cards have no "You:" line). "← Services", the date (muted), the service name (`text-3xl`), and the
teams serving at it; for an ad hoc service, a 40px broken-chain button top right of the heading
opens a popup (`max-w-md`) to unlink or change the link. With a session (a worship team serves at it): the **wide** page
(`<WidePage />`), two columns from 1024px (2 : 3, 24px apart): on the left a one card per team (its name, "(your team)" in a plain header (no service
colour, and no date or service name: the page heading has them), then its band or crew; no songs); on the right a **Session** card (plain header,
"Open plan" for the worship lead's own team) with each section's songs, no box or row dividers
(12px apart, since 4 Dec 2026): number, title (in capitals), key, "Led by", and the sequence under it in the
compact 12px `SequenceView`, broken into lines where the simplified view breaks them (`lined`, each
line ending in "|"). On phones (below 640px) the elements use short names (`phoneName`: V1, PC, C,
B, Inst; others, Turnaround included, as written). Below 1024px the columns stack. With no session (e.g. an ad hoc service
needing only a crew): the 672px column (`mx-auto max-w-2xl`), the team cards only.

**Projection** (`/projection`, everyone on a media team: nav **Projection** for members, **Services** ›
Projection for the lead): full width, laid out like `/sessions` below (title "Projection" + subtitle,
no buttons; link cards 1 → 2 (sm) → 3 (lg) per row: date line, "Just published" / "Updated" pill,
name, then the songs with key chips). Members see the worship team's
published plans for services they're rostered on (standard services by kind and date, ad hoc ones
by link); the lead sees every upcoming published plan of the group's worship teams. Nothing: a dashed note.

**`/projection/[id]`** (a worship plan opened from Projection): the session page below, read only,
**without** the band and the song bank, so it's one column at the nav's width (no `<WidePage />`).
"← Projection" for the back link; each song opens and closes on its own, so several (or all) can be
open at once; the "what changed" box shows republished changes as it does for the band. Opening a
song, or a Songsheets button, opens a **Songsheet** panel instead of a song bank (the song bank
column's sizes; header "Songsheet" and ×, which closes it): the song's sheet in the session's key
(its own uploaded sheet if it has one). While it's open the page splits into the plan and that
column inside the same width, the panel reaching to the window's edge like the song bank's; phones
get it as the bottom sheet, with a floating "Songsheet" button while it's closed.

**`/sessions`**: full width. Title "Sessions" (no subtitle). On phones it is centred in a 56px row at the top of the page (where the landing page has the team's name). The lead, developers and anyone with
"See every published session plan" (`sessions.view`) also get a 40px-tall switch button right
("Me", two opposite arrows, "Team", 14px medium; no border or background; the word for the current
view in the accent orange, the other and the arrows muted), on phones too: it toggles `/sessions?view=all` (every upcoming
published session) and `/sessions` (their own). Link cards 1 → 2 (sm) → 3 (lg) per row: service name, the date
under it (12px uppercase muted), any pills ("Just published" / "Updated", "Published", "Draft") in
the top right corner level with the name, then songs with key chips, then the session's worship leaders at the
bottom (12px muted, pushed to the card's bottom edge: "Ben", "Jessie & Louis", "A, B & C"), on
every kind of card below too. **From 640px** it's the other way up, like a Google Docs card: the worship leaders first,
then the songs, then a strip of its own along the bottom (line above, `bg-background/60`) with the service name
(one line, cut off with …), the pills right after it and the date under them, and a 36px ⋮ at its right
(`session-card-menu.tsx`; not on "To confirm" cards): **Presentation mode**, **Download set** (every songsheet as one PDF, made in the browser; its progress shows in a small box under the ⋮),
**Upload own set** (a 448px popup like "Upload your own songsheet": PDF or .docx up to 10 MB, one per person per session, only they see it), **Add capo**, or **Capo Config** once they've set one (a 448px popup headed "Capo configuration", listing the songs, a song and its secondary as one, each with − / count / + at the right, from −11 to +11; the count in orange when set, with "Songsheet in <key>" under the song; a worship leader's PDF songsheet can't be transposed so its buttons are greyed; Clear all, Cancel, Save. Only that person sees it, only in presentation mode: +3 shows the song's songsheets 3 semitones lower and puts an orange "+3" after its title there; the session page doesn't change), **Duplicate session** (a copy of what they see, plan, links, band, attached songsheets, their own uploaded set, their own capos and their own handwriting on the songsheets and on that set, all copied, as their own personal session named "… (copy)", not linked to the original, and opened; "Making a copy…" shows under the ⋮; all four greyed out on a blank
draft) and **Delete session** (red; asks first; greyed out except on personal sessions). On phones
the ⋮ is at the card's top right (badges to its left) and its menu opens down. Presentation mode
(`presentation.tsx`) is full screen: a 48px bar with the service name, "Standard / Own" (12px, the one in view orange; once they've uploaded their own set or written on a songsheet; keeps the song, and the browser remembers the choice, Own at first and again after each upload. Standard is always the songsheets as they are, never written on; Own is their uploaded set, or without one the standard songsheets with their notes), a 36px text-size button (phone style only; it opens a small rounded menu under it with 40px − and +), a 36px phone / desktop switch (from 640px only), a 36px "Write on the songsheets" button (a pen on a page; everyone; see Writing below), a 36px "Edit the sequences" button (list lines with a pencil; the session's confirmed worship leaders only; see below) and ✕, then every song's songsheet PDF (the
published plan's; a song that changes key has both) as one long scroll; or, with Settings › Presentation Mode on Tap to flip / Swipe to flip, a page at a time (no free scrolling until pinched in; each page's top at the screen's top, straight to the next page even when one is taller than the space above the sequence sheet (since 10 Dec 2026; it used to show a tall page's bottom first)): tapping the songsheets' left / right third, or swiping left / right, and in both the arrow keys, Page Up / Down, Space and the mouse wheel; never while writing on them. In tap mode on a phone (since 10 Dec 2026) the side thirds still flip when zoomed in (the middle third's double tap still zooms; a finger drag pans), straight to the next / previous page, and each page keeps its own zoom and place on it: a page opens at its last zoom (remembered in the browser, `presentation-page-zoom`, by songsheet and page, also when presentation mode is opened again), or, never zoomed on, at the zoom you're at with its top at the top. On phones, the song bank's draggable sheet
(`bottom-sheet.tsx`, starting 220px tall; it stays at any height, closing only when dragged below the sequence's
first line) at the very bottom shows the sequence of the song on screen and changes as you scroll, run on with no line breaks (an element that
doesn't fit starts the next line; the text-size menu's − / + set its and the song title's size: 13px at first, 11–33px in 2px steps, remembered by the browser); pinching
the songsheets (1–4×) or double-tapping them (2× and back) zooms only them, with the bar and sheet staying put
(`use-pinch-zoom.ts`). From 640px the switch chooses this phone style (full width, at any window size) or the desktop style;
its icon is the style it switches to, desktop is the default, the browser remembers the choice, and switching keeps your
place. Phones always get the phone style. **Writing on the songsheets (since 7 Dec 2026; `ink.tsx`):** the pen-on-a-page
button switches to Own if Standard is showing (switching to Standard stops writing), then turns into an orange "✓ Done" pill (32px tall, like Save; nothing to save, notes save themselves 0.8s after each
stroke and straight away on closing) and hides the sequence button (and the other way round while editing sequences). The
sequence sheet / column stays. A tool island floats 12px from the left of the songsheets (phone style: 12px under the bar;
desktop style: centred up and down): a rounded-2xl column (surface at 95%, border, shadow-lg, 6px padding) of 40px
buttons: the drawing mode (a phone or a tablet-and-pencil icon; it opens a 256px menu to the island's right with
**Mobile** and **Tablet + pencil**, each with a line on what it does; since 10 Dec 2026), a line, Pen, Highlighter, Eraser (the chosen one orange; pen and highlighter show their colour in a dot at the bottom
right), Text box (a T in a box), the hand (Mobile only; orange when chosen), a line, Undo, Redo. Tapping the chosen tool again opens its
224px options box to the island's right: a preview dot, then Pen: Thickness slider and 6 colours; Highlighter: Opacity
slider (10–80%) and 5 colours; Eraser: Thickness slider. **Text boxes:** Text box puts an empty box ("Type here") on the
page at the reading line, chosen and ready to type in; the chosen one has an orange outline on 60% white and shows its
options box (an "Aa" preview, Text size slider, the pen's 6 colours; new boxes use the last ones), others a dashed muted
outline. Any pointer drags a box (the chosen one by a 10px margin round it, its text placing the caret); a tap chooses it.
Only the chosen box shows two 18px dark circles just outside its right corners: × at the top deletes it; a diagonal
arrow at the bottom is dragged to set its width (from 6% of the page to its right edge; the text wraps inside, and until
then the box fits its text). Tapping elsewhere or Esc puts it down, and one left empty goes. Boxes are
kept as their own objects (not drawn into the ink, untouched by the eraser), sized and placed as fractions of the page's
width, so they stay movable and editable every time. Outside annotating they're just the text, in the body font. "Saving…" / "Not saved, retrying" shows in a small box under the
island. **Tablet + pencil**: only a pen (Apple Pencil, S Pen, Surface Pen) draws or erases; a mouse or a finger never does: it scrolls and pinches.
**Mobile**: with Pen, Highlighter or Eraser chosen, a finger (or pen, or mouse) draws and one finger doesn't scroll (a second finger lets the stroke go, so two still pinch); with the hand chosen nothing draws and a finger moves around the page, until a drawing tool is picked again.
Mobile at first on screens under 640px wide, Tablet + pencil on bigger ones. In both, a
quick two-finger tap on the songsheets undoes the last stroke (the browser remembers the tools). Each person's notes are their own, per session and
songsheet; a songsheet whose song or file changes starts clean, the others keep theirs (a new key or customised version keeps them, since 8 Dec 2026).
**Editing (since 5 Dec 2026):** the pencil takes the session's editing
lock (the same one as the session page's, so the whole session is being edited; if the other worship leader has it, a
box under the bar says who). While editing, the pencil is an orange "✓ Save" pill (32px tall), and the sequence of
the song on screen is the session page's sequence box (`SequenceText`, with its element buttons and "Use song's
sequence"): in the phone style's sheet (opened to at least 45% of the screen), or in place of the song in the desktop
style's column (not enlarged while editing). Its typed text and its pills (element buttons, +, the presets) are the
size of the text being viewed: the phone style's chosen text size, or the desktop column's (since 10 Dec 2026). Scrolling to another song edits that one. Save writes the edits to the
session's draft (a published session's unpublished changes, which the band doesn't see); ✕ or Esc with unsaved edits opens the session page's "Save before you go?" popup (`LeavePrompt`: ✕ / Esc to stay, Leave throws the edits away, Save changes and leave). Its worship leaders see their unpublished changes' sequences here; the songs and songsheets stay the
plan's. Messages (saved, locked, errors) show in a box under the bar (full width less 8px on phones, 384px at the
right from 640px). Desktop style: the
songsheets fill the left half and every song's sequence is in the right half (no panel, no scroll bar; 24px padding on the left,
48px on the right, the songs centred in at most 76% of it so the enlarged one always stays at least 48px from the screen's right edge; since 10 Dec 2026), at 35%
opacity except the song on screen, which is 15% bigger (a scale) and always in the middle, up and down, gliding there as
the songsheets scroll (like a lyrics screen; since 4 Dec 2026). The top and bottom 18% of the column fade out. A song too tall for the rest starts under the top fade. In both styles a transition shows under the sequence of the song before it (a bold "Transition" line, then its text; "No details yet." greyed when blank; one at the top of a section follows the previous section's last song, one before the first song isn't shown; since 8 Dec 2026). In both styles a step with
instruments has one pill after it ("AG", or "Keys, AG" in a shared bronze, #a8741a; 72% of the text size), and if the viewer plays one, the step's text is in the pill's colour. Their text
grows with the window (1.7% of its width or 3% of its height, 15–28px; about 24px at 1440px).
Every card lifts under the pointer like the Your Services, Songs and
Team cards (`hover:-translate-y-0.5 hover:shadow-md`). Worship leaders also see their sessions' drafts
here, mixed in by date: white, with a dashed amber border (`amber-500`, `amber-600` on hover) and a
small amber "Draft" pill (on phones at the top right, left of the ⋮; 9px text, 14px tall) in place
of "Just published". A session they lead whose plan hasn't been started shows the same way as a
blank draft ("No songs yet."); opening it creates the plan and opens the session builder (there's
no separate Build session page or button). A session they lead but haven't confirmed shows greyed
out, always in rows of their own below every draft and published card (a second grid, by date, 48px
below the first, under a small uppercase muted "To confirm" heading, `text-sm font-semibold`, 12px above the cards): page-coloured background, muted text, a dashed `muted/70` border, no
pill, "Not confirmed yet"; it links to the Requests panel on the roster
(`/roster#requests`). A published plan with unpublished changes stays a normal white card with a
green "Published" pill then the "Draft" pill.

**Personal sessions** (`new-session-button.tsx`, `personal-header.tsx`): ones a person makes for
themselves; only their own account (and people they share it with, see Share) sees them, and they have no date. A + (36px, 24px icon, no background, 12px right of the
"Sessions" title) from 640px; on phones a 56px round black + at the bottom right, above the
bottom bar (the page has 80px of room under it). At most 5 made per person at a time (past that the + says so; shared ones don't count). It makes one called "Untitled session" (Main Set, two
empty songs) and opens it. Their cards are in a grid of their own under a "Personal" heading (like
"To confirm"), after the rostered cards and before "To confirm", latest changed first; no date, so
the foot strip is just the name. Opened: no date line, status badge or Publish; the title (muted while
untitled) is tapped and typed into in place, with no line, box or highlight, just the text cursor at the end (Enter or tapping away saves, Esc doesn't).
Where the Band toggle would be: "No band" (muted) and a 32px +, or the same toggle with a 32px pencil
112px from the left; both open the **Band** dialog (448px): a text box per part, + beside the last for another, ✕, Save.
A song's lead vox dropdown lists the names typed in as Worship Leader and Vocalist (any name, no account needed; added 4 Dec 2026). If a chosen name is later taken out of the band, the dropdown shows "Name (not in the band any more)".

**`/sessions/[id]` (workbench / session builder)**: **wider than the nav**, the wide width
(`<WidePage />`: max (window + 992px) ÷ 2; the roster editor used it too until it went whole-window, 8 Dec 2026). Two columns from 1024px: the plan on the left and a
sticky **song bank** panel on the right (384px at lg, 448px at xl by default; collapses to a 44px strip when
minimised). The 16px gap between them is a drag handle (line shows on hover; arrow keys move it
16px, Shift 64px; double-click resets): it moves the split only, never the page width. The bank
stays 320px to half the row and the plan keeps at least 560px; the chosen width is remembered per
browser (`localStorage` `sessions.songBankWidth`). **While a song is open in the bank** (desktop,
not minimised) the panel reaches past the page's right edge to the window's right edge, over the
page margin, with no border or rounding on that side, and its left edge doesn't move. The plan
keeps its width but slides left to sit centred in the space left of the panel (as much space
between the window's left edge and the plan as between the plan and the panel). Going back to the
list puts both back. Left: back link, date line (underlines on hover; opens the **Dates** dialog, 448px; on phones its dates are short, "Sun, 27 Dec 2026"; a borderless × right of "Dates" closes it: service and
rehearsal with times, and for its worship leaders "Change rehearsal date" (or "Add rehearsal" when there's none), as wide as the dates box under it, which turns
it into a 512px dialog: a month calendar from this month to the service's month, 56px rows with
the band's absences as 4px bars, days before today or after the service greyed out, the service
boxed orange, the current rehearsal blue, the new day green; arrows between months, swipe on
phones; then the time, an "Away on …" list (parts in short, e.g. WL, on phones) with a sub picker per person, and Remove rehearsal /
Cancel / Save; on phones the title is 16px on one line, and a × at the top right, which closes the popup, replaces Cancel), title + badges (the badges in one row, to the right of the title when they fit,
otherwise as a row under it). **Viewing** always shows the simplified view (no eye, no full view;
the full view with song cards is only the editor's): "← Sessions" on the left and, at the right of
the same row, in this order: Edit, Share, the Sessions card's ⋮ (`session-card-menu.tsx`, everyone; a 36px bordered icon like Share, bare on phones, its 224px menu
opening down: "Show changes" / "Hide changes" first when there's something to compare, then Presentation mode, Download set, Upload own set, Add capo (or Capo Config), Duplicate session
and Delete session, which goes back to Sessions) and Publish
(36px; "Publish" text from 640px, a 36px accent paper plane flying right, about 15° up, on
phones; on phones Edit is a bare icon in the text colour). Worship leaders with a revised draft of a
published session see the draft, with no banner and no way to switch to the published version. No
toolbar while viewing. **Phones (below 640px)**: the date line moves under the title and badges,
shortened to one line ("Sun, 15 Nov 2026 · Rehearsal Sat 14 Nov"; it wraps only if it still
doesn't fit). **Editing**: "← Sessions" is hidden (every width) and comes back when editing stops;
only the "Editing" badge shows, no Draft / Published; a row under the service name, the plan's
full width, with ×, save and the ± Show changes button (from 640px only, and only once something differs; compares the edits with the
published version, or with the saved draft if never published; + goes back to the editor) on the
left, and the eye (previews the draft in the simplified view; starts off each time editing starts)
and + on the right; ± and the eye turn each other off. On phones that row
is a toolbar at the top of the screen (over the page's 24px top padding), above the title: full
screen width (out past the 16px gutter), a 1px `--border` line under it, on the slightly darker
`--background`, 6px top and bottom; ×, save and the eye are bare icons (× pulled 10px left so its
icon lines up with the gutter, save 12px closer to it; save and the eye in the text colour, the
eye slashed until previewing); + keeps its dark button. **Leaving while editing**: any in-app link
("← Sessions", the nav) opens a 384px dialog like the save prompt: "Save before you go?" (or "You're
still editing" with nothing changed), an × in the top right corner to stay, and Leave / Save
changes and leave centred under the text; closing the tab, reloading or going to another site gets the browser's own "Leave site?"
prompt. Leaving (or by the browser's back button, or closing the tab) throws the edits away
and unlocks the session. If the editing lock lapses instead (2 minutes without the page renewing
it, e.g. the phone slept), coming back autosaves the edits, unless the other worship leader is
editing or saved in the meantime: then they're dropped, and the alert says why. Then
alerts, band (collapsible; part and name in two columns; no border, background or side padding at any width; on phones
it runs the page's full width, names 12px like the parts, the two columns sized to their content
and spread evenly across it), "Session links (N)" (collapsible like band and the same look: no border or side
padding; 16px under band (was 36px before 4 Dec 2026); on phones toggle 13px, links 12px; closed to read and open
while editing; only when the session has links; added from the **+** menu's "+ Session link"),
then the plan editor (its sections, e.g. Main set / Closing song, no box
at any width: no border, background or side padding, the full column width; songs keep their own boxes from 640px, 24px between sets and about 26px from the
band to the first, like the band's gap under the date. Editing: from 640px ↑ ↓ Delete beside the
section's name; on phones a borderless ⋮ at the right opens a menu (Move up, Move down, Delete
section, each with an icon; a move that can't happen greyed out). Editing, every width: a small grey ⋯ pill right after each song's title and key opens a 288px
card under it (fixed to the window) with Lead, Type, Key, BPM and Artist, one row each: icon and
name on the left (mic, raised hand, note, metronome, person), the box on the right, filled in from
the bank or songsheet. Rows have no padding above, below or right: each box is a 44px cell to the
card's right edge, square on the left with a line between it and the name (the card's rounding at
its outer corners); dropdowns have their own ▾ 12px in from the right (`.select-arrow`). Key: the
key box then an orange + with no background at the right edge (adds a key change: From → To boxes,
the button then a −). Those five aren't in the opened song's editor any more, nor are its title box, search or upload
buttons; the song bank always starts with an orange "Upload your own songsheet"
row (upload icon; "PDF or Word, for song N"), which opens the upload dialog for that song (the
song opens first; on phones the bank sheet closes). The lead's name sits at the right of the row,
before the chevron.
Phones, editing: songs and transitions have no boxes, grip or chevron. Each is a line across the
section with a thin rule under it (and one above the first), like a long folded sheet of paper:
tapping anywhere on a song's line unfolds it (240ms) and tapping again folds it, with no background
or side border on the opened part. Tapping an **open** song's title types in it instead (as does
tapping a transition). Holding the title (or the transition's text) for 350ms and dragging moves it,
the page scrolling at the screen's top and bottom; held and let go without moving, it opens the long
press menu. From 640px the boxes, grip and chevron stay.
Editing, a song row (from 640px, and phones where not said above): tapping the number or the blank rest of the row opens and closes the song;
the title is a box typed into in place (as wide as its text, Chinese included; cut off only when the row is full: the key, ⋯ pill and
lead's name always keep their room and never overlap), the key after it. A
long press (touch) or right-click (mouse) opens "Change song" (swap arrows; opens the song bank
for it), "Unlink from song bank" (broken-link icon; a bank song only, keeps its details), "Add
secondary song" (a joining arrow; or "Remove secondary song", the arrow struck through, once it has
one), "Customise songsheet" (a page with a pencil), and "Delete song". From 640px a borderless 28px ⋮ at the right of each song's row (where the ×
was) opens a 208px menu under it (fixed to the window, right edges lined up) with "Add secondary
song" / "Remove secondary song", "Customise songsheet", a rule, then "Delete song" in red; transitions keep their ×.
"Customise songsheet" goes to the song's **Customise songsheet** page (below), after the save-or-leave
prompt if there are unsaved edits (editing stops either way).
**Secondary songs**: a second song merged into a song (e.g. sing Hosanna, then end with Worthy of
It All). No row of its own: in the song's row, after the song's ⋯ pill, a muted "+", the secondary's
title (typed in place like the song's, placeholder "Secondary song"; the first tap on an empty one
opens the song bank "for song N's secondary song"), its key, and its own ⋯ pill (just Key and
Artist). The song and its secondary share one sequence (the secondary's elements offered too),
links, notes, lead, type and BPM; the secondary keeps its own key and songsheet (its uploaded one
shows in the opened song, and both are in the Songsheets buttons and Presentation; a published customised
songsheet replaces both with one button, "Hosanna + Worthy of It All  E/G"). Deleting the
song deletes both; they always move together. Every view, the copy, Show changes and Presentation show
one title line: "1. Hosanna (E) + Worthy of It All (G) - 72bpm [Anna]"; session cards (and
Projection's) show "Hosanna + Worthy of It All" with both keys as the key, "E/G" (one key if they're
the same). Opening a song with nothing in it (no title, bank song or sheet), the
first tap on its title, or adding one with "+ New song", also opens the song bank, whose first row
is "Upload your own songsheet". The opened song's editor has no title box or search button. Song numbers: no circle at any width, the number bold (14px on phones, 16px from 640px) coloured by type (orange praise, sky worship, violet both; text colour if unset), and no praise / worship badge in the row. Phone song rows are tighter: 6px in from the line's
left, no ⋮ (holding a finger on a song for half a second opens the long-press menu above where the
finger is, "Delete song" with the section menu's dustbin; transitions the same, "Delete
transition"; the ⋮ and the transitions' × stay from 640px), no grip, 6px from the number to the title, the title and key 14px; or, in the simplified view, the run sheet, laid out like the copied email in Gmail but in Spline Sans Mono (the copy itself stays Arial): 14px (13px on phones; the email is 13px) #222, lines 1.4 apart, no box at any width (no border, background or side padding, 4px top and bottom; Show changes the same), long words and free text wrapping, section names bold and underlined, song lines bold, comments #666666 and slanted, a blank line's space between blocks, links / sequence / notes indented 12px (Show changes and the copied email too; the plain-text copy two spaces), 8px more space between the sequence and the links above it and the notes under it (Show changes too); each song's links, in Gmail's link blue #1155cc, under its title and above its sequence,
one "Name: address" per line, no bullets, the song's notes under its sequence at the elements' size, under a bold "Notes:" on a line of its own, lines starting "• " as a dot list (in the notes box, "- " at the start of a line turns into "• "; Enter on a bullet starts the next, Enter on an empty one ends the list), and transitions in italics between the songs, unnumbered; once published, a separate card under it
holds every song's **Songsheets** buttons, the same buttons as under each set in the full view, in the app's own font) (item cards, 2 → 4 field columns).
Songsheet buttons (either view) open the sheet in the song bank panel, where a bank song's
songsheet shows (title, key chip, the pages; tap for full size; "← Song bank" back to the list; on
phones the bank sheet opens). Opening a song with its own uploaded songsheet (editing, or viewing
once published / as its worship leader) shows that file there too, with an "Uploaded songsheet" chip.
Outside editing, songs open and close on their own (several can be open at once); while editing,
opening one closes the rest. **Show changes** (in the ⋮ while viewing; the ± button while editing, pressed = on): the plan becomes a run sheet laid out and styled exactly
like the simplified view (Spline Sans Mono 14px, the same lines, indents, bold "Notes:" and note lines, grey comments) comparing it with the version the last publishing replaced (for worship
leaders looking at their revised draft: the draft against the published version), with no caption (who published and when is in "Last changed by" under it).
Anything taken out is light red (red-100) and struck through
with a thin red line; anything put in is light green (green-100). A whole song or transition in or
out is a tinted block with a 4px green or red bar down its left; a kept one marks each change in
place (title, key, tempo, lead, links, sequence steps, instruments, step comments, then notes under the sequence), and a
song that moved has a small amber "Moved" pill. Session links appear at the top only when they changed.
**Share** (`share-menu.tsx`; a 36px icon between Edit and the ⋮, three joined dots, bare on phones; whoever can edit, outside
editing): a 256px dropdown with "Copy simplified version" (greyed out until a rostered session is
published; a dark "Copied" pill under the icon), "Copy changes (new in red)" (worship leaders, whenever
Show changes has something to compare: the edits, see below; since 5 Dec 2026 it's here instead of tapping
Show changes' box, which is now plain text) and, on the owner's own personal session, "Share with team member":
a 384px popup with a name search, a tick per member of the group's worship team, ✕ and Save. They see the session
under Personal ("Shared by …" in 12px muted over its songs) and edit it, but can't share it; their Delete session only takes it out of their own view (asks first).
**Copying** (worship leaders, once published, outside editing; both from Share, nothing is tapped to
copy): "Copied" shows for 2 seconds ("Couldn't copy" in red if the browser refused). Each copies what's
on the page (the revised draft while that's shown). The simplified version is the run sheet (service and date, session links, sections, songs, sequences in the simplified view's
lines, notes, transitions) as formatted text, with plain text alongside for apps that don't take
formatting: section names bold and underlined, song lines bold, each song's links, sequence and
notes indented (24px; four spaces in plain text), links kept as links, in Gmail's default "Normal" text (Sans Serif: arial, `font-size: small`, 13px), so it matches an email typed around it. The edits are the
same whole run sheet (titled "… (updated)"), with what the last publishing put in or changed in
red (Gmail's #ff0000; Show changes' green) and nothing of what it took out: new songs,
transitions and session links all red; in a kept song, each changed part of its title line (title,
key, tempo, lead; never the number), new or renamed links, new or changed sequence steps (the bars
stay black) and new note lines; new or renamed section names. Plain text has no red.
A song's links in the session editor: the list, then one row of small pills: "Use song's links (N)"
(12px amber, like an element pill; only while the song has no links of its own) and a dashed "+"
for a new link.
A song's notes in the session editor (and "Additional notes" on the song details page) look the same: a borderless, growing 12px box on 24px lines,
ghost text two "- " lines; typing "- " at the start of a line turns it into "• ", and Enter on a
bullet starts the next (on an empty one, ends the list).
In the session editor and on the song details page the sequence is plain text for now (`sequence-text.tsx`): a borderless,
self-growing 12px text box, "|| Intro | Verse x2 | Chorus ||", ghost text "|| Intro | Verse |
Chorus | ...", Enter doesn't start a new line. The element pills type the element and its bar in at
the cursor ("|| Intro |" to start; the same element straight after itself counts up: "Verse x2");
then the + pill and the presets (no Clear). Text before the first bar is a note; a segment over 40
characters or with a <note> is free text. Instruments: select part of the sequence (drag, or a
phone's selection handles; it opens once the selection has stopped moving for about a third of a
second) and the "Bring out" list (224px, the step builder's design: a tick box per instrument in
its colour, Clear) opens under the selected elements, for every element the selection touches. On
a phone (hold a word, then drag the selection's handles to stretch it) the list hides while the
handles move and comes back 0.6s after they stop, 40px under the selection (clear of the handles)
or 56px over it (clear of the phone's copy / paste bar); ticked means all of them have it. In presentation mode
a finger's selection opens it instead as a popup in the middle of the screen (up to 256px wide, 24px from the
edges, over a 40% black backdrop); tapping outside it, or Esc, closes it (since 10 Dec 2026). Linked elements are tinted in their first instrument's
colour with a 2px line under them (drawn behind the text), and listed under the box as 11px
"Bridge: Keys Drums" pills. No tags (the step builder below, with its tag adder, is kept in
`sequence-builder.tsx` for later, unused).
In the sequence builder (unused since 2 Dec 2026; was song details and session plans) the elements are plain 13px text (no pill;
the one being edited turns accent and underlined) with a faint "|" between steps (the first flush with the "Sequence" label's left edge, as is the
empty sequence's ghost text), about 7px from each bar (a 4px tappable spot either side of it); the
bars are 13px like the elements, and the blinking cursor is a text cursor's height for the text
it's in, sitting on its line, 1px after a bar; you type straight into the sequence, like a line of text (it's laid out inline, 32px
lines, so long text wraps to the start of the next line). No box around it (no
border or background), so it reads as written on the card; empty, it shows ghost text "|| Intro |
Verse | Chorus | ..." (12px, muted). Typed text 12px. Element buttons are 12px pills, ending
in a dashed "+" pill that opens into a small 28px pill box ("Own element"; Enter adds it, Esc or
leaving it empty closes it). Under them the presets (11px pills) and Clear at the right. A note being typed shows
upright and slants once you leave it (a slant can't follow text across lines without tilting the
cursor). Everything
between two bars is one step: | before (Element) after |. Text can go on either side of an element
(muted, 13px like free text, slanted 7°: the `slant` class, not the browser's italic), or alone between two bars as free
text (| Transpose to E |: upright, not a pill, read like an element in the simplified view but
never added to the element buttons). Tapping blank space or a gap puts a text cursor at the
nearest spot (phones get their keyboard); in an empty sequence ("Click elements below to build the
sequence, or tap here to type.") a tap anywhere in the box puts it there, as loose text until a
"|" or an element button; the boxes are only as wide as their text, and the
cursor itself stays upright. Typing "|" starts a new step there, except inside a note in angle
brackets: `| (Chorus) | <here!> Transpose to E <play | C | D E | x3> |` is one free-text step, its
"|"s plain text (a "<" not yet closed holds back the bars after it while it's being typed). In free
text the bracketed notes show muted and slanted, brackets kept in the builder and dropped in the
full and simplified views (Show changes keeps them as typed; the copied text drops them and put the note, like every step comment, in grey (#666666) italics, red if new). ← and → move through the text and
past each element and bar; Backspace at the start of the text after an element deletes the
element (its text stays, as free text), and at the start of a step deletes the bar before it,
joining the two steps (unless both have an element). An element button adds its element at the
cursor: inside free text it becomes that step's element, with the words before and after it on
either side. With no text cursor (after clicking a pill or a drag) a thin blinking cursor shows in
the gap where elements go; while dragging, the drop spot is an accent bar. The selected pill's
editor has no note button: notes are typed in the sequence; its "Link:" instruments are a
pill-shaped dropdown (linked ones as tinted pills, else a dashed "Choose instruments") whose 224px
menu ("Bring out") has a tick box in each instrument's colour, linked rows tinted, and Clear.
The cursor can also go before the first bar and after the last (tap the blank spot there, or
arrow past the end): text typed there is loose, not a step of its own (it's stored as free text
marked `loose`, and the full and simplified views show it as a slanted note outside the bars)
until a "|" typed in it encloses part of it, which becomes free text. Elements never go out there.
In a sequence you read (both views), a step comment of up to 24 characters sits beside its step;
a step with a longer one starts a line of its own ("| Chorus (Bass) (Drums)", no bar after it) and
the next step starts a new line after its comment. The full view puts that comment on the line
under the step; the simplified view starts it beside the step and wraps it onto the lines under.
Either way it's left-aligned with the sequence (no indent) and ends in "||" if it's the song's
last step. In an open song
while editing, the title field has two 40px buttons on its right: the song bank's magnifier (or
"Change") and an outlined upload arrow, "Upload your own songsheet", which opens a 448px dialog (a
dashed drop box for one PDF or .docx; under it a "Written in" key select, beside Song title (112px)
for a PDF, or on its own (160px, "Reading key…" while the scanner reads a .docx); Cancel /
Attach bottom right). An attached sheet shows as a bordered row under the title (file icon and
name, a small "Written in" key select, then View / Replace / Remove), with "Filled in from the
songsheet: …" under it after a .docx. A .docx is shown transposed to the song's key (a song that
changes key gets "View in C" / "View in E", unless the sheet already has that key change written
in, as with bank songs); a PDF whose
key isn't the song's gets an amber note under the row ("The songsheet is in E, but the song is in
F.", in view mode too) and an amber "sheet in E" chip after the key in the closed song row.
In view mode an unpublished song's attached sheet shows the same row (View only, with its key) at the bottom of
the open song; once published it's a button among the set's Songsheets like a bank song's. In a song's sequence
builder, steps drag to a new spot (mouse: press and move; touch: press and hold, then move), taking
their tags, linked instruments and comment with them; "Use song's sequence" and "Clear" sit right of
the own-element box from 640px, and on their own line on phones ("Use song's sequence" left, "Clear" right). Below 1024px
the song bank is a floating "Song bank" pill that opens a bottom sheet over the page (no
backdrop: the plan behind it still scrolls and takes taps; the pill hides while it's open). The
sheet starts just under the nav; its 24px two-dash handle drags it taller or shorter, and let go
near the bottom it shrinks to just that handle bar, which drags or taps back up. Its ✕ (in place of
the desktop ">") is the only way to close it. The panel's list starts with
one row at every width: search (fills the row, 40px tall), then an icon-and-arrow-only Filters
dropdown (Language, Type) whose menu opens right-aligned. A song opened in the panel
has a "← Song bank" back link (an arrow with a line) and shows its title (with an "In song N" badge beside it when it's already the chosen slot's song),
pills and "Use for…" button, then the songsheet preview card, then its sequence,
links and notes, then the "Open song page ↗" link.

**`/sessions/tracking`** (a team's lead; root's version is described after this one): **the whole window** (`<WidePage full />`, 3 Dec 2026), so more table columns show. Title "Tracking" (on phones centred in a 56px row at the top, as on Sessions; also root's and the media lead's), dark **+** with a pending count
badge, and just left of it a 40px "Export CSV" button (downloads the sessions shown after filters
and search, every column, `web/src/lib/tracking-csv.ts`); while table rows are ticked, a red-outlined 40px **bin** sits just left of the + (opens
"Are you sure you want to delete N sessions?"). Toolbar (wraps): Filters, search (fills the row,
min 192px), Columns, Table/List switch. The search's icon sits inside its right end (32px button): the
magnifier (plain search) or a right-join icon (query search, `web/src/lib/tracking-query.ts`), and
tapping it switches between them. In query mode a help line (red with the error when the query
can't be read) shows under the toolbar. The query searches within what the filters leave. The Columns menu (240px) hangs from the button's right
edge, or from its left edge when that would run off the screen (phones, where Columns wraps to
the start of a row). **Phones (below 640px)**: Filters and Columns show just their icon and arrow,
and share the first row with the search (which may go under 192px there); the second row has the
Table/List switch at the left (32px tall, fully rounded) and, at the right, the bin (when rows
are ticked), Export CSV as just its 40px download icon, and the + (these leave the title row).
Table view: edge to edge of the window (out through the page padding, lines above and below only), as tall as the rest of the window from 640px (at least 320px; phones: max 65% of the window), scrolls both ways, sticky header; a sticky
40px checkbox column (header box ticks all shown rows) then the sticky date column; ticked rows
tint orange; sessions marked as no session have no checkbox and show their reason across the
row. List view: collapsible rows (date 112px → 144px at sm), details in two columns from 768px;
each row ends with a pencil then a bin (same popup, for that one session).

**`/sessions/tracking` as root**: the wide width (`<WidePage />`: max (window + 992px) ÷ 2), same header, search and actions as above, but no table:
there is no Columns menu and no Table/List switch, and the list holds **every worship team's**
services (Main and Youth together, newest first, `loadAllServices` in
`web/src/lib/tracking-data.ts`). The Filters dropdown becomes one 40px button labelled with what's
shown ("YF, CM, EM" when nothing is ticked) whose menu (176px) has three checkboxes, **YF**, **CM**
and **EM**, plus "Show all" once one is ticked. A Main session for both ministries counts as EM and as CM.
Each row: chevron, date, a pill (YF, EM, CM or EM/CM), then the service in medium weight: EM Sunday
service, CM Sunday service, EM PnP, CM PnP, Youth service, or "Ad hoc · <its name>". The row
ends with a pencil then a bin, as above. Opening a row shows up to three boxes (bordered, 16px
padding, 12px apart, top-aligned): **Media team** (role → names, from the group's media roster
that day; only for EM Sunday service, EM PnP and Youth service), **Worship team** (the band, under
the team's name) and **Session** (songs, livestream links, comments). Three across from 1024px when
there's a media team, otherwise two across from 768px; stacked below that. The pencil swaps the
boxes for the usual record form. On phones the second toolbar row has only Export CSV and the +, at
the right.

**`/services/tracking`** (a media team's lead, nav **Services** › Tracking): **the whole window**,
like the worship team's Tracking. Title "Tracking" (no subtitle); while rows are ticked, the
red-outlined 40px **bin** at the right of the title row (same "Are you sure…?" popup; deleting takes
sessions out of tracking for good, the roster keeps them: `tracking_removed`). No +, no Export CSV,
no List view. Toolbar (wraps): **Filters** (Crew member, Service, Date range; icon only on phones),
search (fills the row, min 192px; plain search only, no query mode), **Columns** (Session: Service;
Crew: each role; remembered on the device). Then the same table (edge to edge, as tall as the rest of the window,
scrolls both ways, sticky header, row count under it): sticky 40px checkbox column (header box
ticks all shown rows), sticky Date column, Service, then one column per role of the team (names,
"-" when nobody); ticked rows tint orange. Every session on the team's published or archived
rosters up to today, newest first, straight from the roster (nothing to confirm); a session marked
as no session has no checkbox and shows its reason across the role columns
(`loadCrewRecords` in `web/src/lib/tracking-data.ts`, `crew-tracking-view.tsx`).

**`/sessions/tracking/pending`** (root): full width. Back link, title "Pending sessions", intro, and
a dark 40px **+** on the right of the title (`new-session.tsx`): a dialog (max 768px, scrolls
within 90% of the window height) to add a whole new session by hand — date (today or earlier),
Session (the team's regular kinds, or "Other (ad-hoc)"), Ministry (EM and CM / EM / CM, only for
Other on teams that split them), Name (placeholder: the kind's name), then the record form — saved
straight into tracking. Accordion list of sessions; each opens the record form straight in the opened row (no box or tint of its own; band 1 → 2 → 4
columns, song rows in four columns from 640px, two link fields), with a red-outlined **Delete**
beside "Save to tracking": it turns into "Delete for good?" with a red Delete and Keep; deleting
takes the session off Pending for good without tracking it, and the next one opens.
- Deleting tracked sessions (Tracking's delete) removes them for good: ones from a roster don't come
  back to Pending (`roster_sessions.tracking_removed`).

#### Customise songsheet (`/sessions/[id]/songsheet/[itemId]`)

For the session's worship leaders only (others get a 404). Wide like the session editor
(`<WidePage />`). **Tablets get the phone layout** (since 9 Dec 2026, owner's request): everything
below that's described as "on phones" applies below **1024px** (`max-lg:`), and the wide layout only
from 1024px (`lg:`); between 640px and 1023px the edge-to-edge parts go out through the 24px gutter
instead of 16px. Only the text sizes (the title and the sheet's) still step up at 640px. View mode: "← Session" on the left and the pencil (Edit) on the right of one row,
with **Publish** right of the pencil while the saved songsheet differs from the published one (from
1024px the session's orange accent "Publish" button; on phones and tablets its paper-plane icon on the accent),
then the title "Customise songsheet" with a pill: amber "Not published" / "Unpublished changes", or
green "Published". Edits save to a working copy; only the published copy replaces the song's
songsheets (in the session and Presentation), so saving never changes what the band sees until
Publish (publishing an emptied sheet takes the published one away). Editing: the session editor's toolbar under the title (on phones
at the top of the screen, full width, hairline under it). From 1024px **Add lyrics** (lines with a
plus) and **Add chords** (a music note), 36px bordered buttons with their names, on the left, and × and
the floppy disk at the right; on phones × and the floppy disk on the left and the Add buttons (icons
only) at the right. Each opens a 288px menu under it (phones: the screen's width less 16px each side) listing the
sections scanned from the songsheets, each with its first line muted; with a secondary song they sit
under small uppercase headers, one per song, then a rule and **Add own lyrics** / **Add own chords**
(a pencil; adds a blank section with a heading box and a text box, selected, its heading focused;
Enter moves to the text box). The menu stays open: each click adds the section (the same one as
often as wanted); lyrics go straight after the selected lyric section (which the new one then
becomes), else at the end; chords always at the end. Esc or a click outside closes it. Same lock, × save prompt, leave prompt,
autosave on a lapsed lock and release on leaving as the session editor.
Below, from 1024px two equal columns 16px apart, each scrolling on its own (held under the nav like
the session editor's song bank: sticky at 72px, at most the window's height less 96px, no scrollbar
showing): on the left the songs' own songsheets (the song, then its secondary) as inline PDF previews,
with no heading (the songsheet has the title); on
phones and tablets they're in a **Songsheets** pull-up (the song bank's bottom sheet, opened from a
floating "Songsheets" button at the bottom right, closed by its ✕), where they run edge to edge
(no side padding, square corners). On the right the new sheet: a white
page (black text, 1px border, 20px padding, 32px from 1024px, at least 384px tall, 576px from 1024px), the title bold
("A Pure Heart (E) + Agnus Dei (A)"), then the lyric sections down the left (14px, headers bold
ending in ":", a secondary song's "Chorus (Agnus Dei)") and the chord box at the top right (38% wide,
1px black border, 11px bold: tempo, the key underlined, a blank line before each section, the
secondary's key underlined before its first section when it differs); on phones the chord box is
above the lyrics, and the page runs edge to edge (out through the 16px gutter, square, lines above
and below only). Editing, each section has a 1px dashed light grey border, a six-dot grip at its left
and an × at its right; clicking it selects it (the border 2px, dashed, in the accent orange; a click
on the page elsewhere clears it). **Editing the words** (since 10 Dec 2026, owner's request): a selected
section (any section, not just "Add own" ones) shows its heading as a bold heading box and its lines
as a text box under it, in place (white, 1px light grey border, orange when focused), the text box
growing with its text. A secondary song's section keeps its song's name, muted, after the heading box
("(Agnus Dei)"). Tapping or clicking the heading or one of the lines selects the section and puts the
cursor at the end of what was tapped (opening the phone's keyboard); selecting it any other way
(adding it from a menu, right-click) shows the boxes without focusing them. Enter in the heading moves
to the lines. Lyrics wrap in the box; chords keep their spacing, one line each (bold). Esc, or a click
elsewhere on the page, finishes (headings editable since the same day). Sections drag up and down their own list (lyrics or chords) with a
mouse from anywhere on them, by touch from the grip. Right-clicking a chord section opens a menu with
**Transpose** (up/down arrows), which opens the 12 keys in a 4-column grid (its current key filled);
picking one rewrites that section's chords in the key, and an underlined key line ("F Major") goes
before any chord section whose key differs from the one before it. In the app's font (the PDF the band
gets is laid out by the worker in the songsheet format's Arial / Times New Roman). Once published it
replaces the song's (and its secondary's) songsheets for this session.

### Songs

**`/songs` (song bank)**: **the whole window wide** (`<WidePage full />`, since 1 Dec 2026: the page
area drops its 992px cap and keeps its 16px / 24px side padding), `space-y-5`, no title.
- **Toolbar: always one row from 768px up** (`flex flex-wrap items-center gap-2 md:flex-nowrap`),
  left to right:
  - search, filling whatever space is left (`md:flex-1`, never under 160px), with the **Filters
    icon inside its right end** (since 1 Dec 2026; was a separate 144px button): a 32px borderless
    icon, grey, **orange (accent) while any filter is on**; tapping it opens one dropdown (`MultiFilterMenu`, same look as FilterMenu) with tick
    boxes, several per group, nothing ticked = all: Language, Type, Artist (every artist in the
    library, A–Z; the list scrolls) and, for people who can review when something needs review,
    Status ("Needs review (N)"; this replaced the old "!" button). Hovering the icon shows the
    picks;
  - "Missing" / "Missing from Drive" (from 1280px), with count;
  - then pushed right (`ml-auto`): Drive sync (the last-sync time, e.g. "4 min ago" (no "Synced" since 1 Dec 2026), shows only from 1024px),
    Updates (a borderless 40px **bell** on every screen size since 1 Dec 2026, light grey tint on
    hover, an orange dot at the bell's top-right when there are new updates), and the dark **+** add menu.
  - Nothing in the row shrinks or wraps except the search. Tested with every button showing (when
    it still had the "!" button): one 40px row at 768, 900, 1024, 1100, 1280 and 1440px windows (search 166–298px wide).
  - Below 768px: the search (with its Filters icon), Drive sync, the Updates bell and the **+** share
    the first row (CSS `order`; since 1 Dec 2026 the sync icon and bell moved up from a second row,
    at the owner's request, so the table sits 20px under the search like Team's); only Missing
    (reviewers, when songs are missing) wraps onto a second row
    (no song count on phones, removed 1 Dec 2026 at the owner's request). On phones "Clear filters" is
    at the bottom of the Filters dropdown, shown whenever any filter or search
    is on, and clears them all. The dropdown sits above the toolbar buttons (Updates, +) below it. The
    separate count line below is hidden on phones (except to show "Scanning…").
- Search results: songs matching on the title first, then on the artist, then lyrics-only
  matches; each group keeps the usual order. Chinese titles also match their Hanyu pinyin
  (spaced or run together, tones optional: "zhu ni", "zhuni", "zhǔ nǐ"; ü as u or v), worked out
  on the server with `pinyin-pro`; a pinyin match counts as a title match.
- Count line ("12 of 368 songs", Clear filters; "Scanning…" on the right). From 768px only; phones show
  no count.
- **Library table** (replaced the cards 1 Dec 2026, after a music-library layout the owner shared):
  a fixed-layout table running **edge to edge of the window** (`-mx-4 sm:-mx-6` out through the page
  padding; lines above and below only, no side borders or rounded box), thin column rules
  (`border-l`) and a header row of small muted labels. Only the title is medium weight; everything
  else is 12px muted. Columns: **#** (64px, from 640px; its left padding matching the page's;
  the position in
  the current list), **Title** (the rest: title in medium weight over the artist in small muted
  text, "· Lyrics match" after the artist when only the lyrics matched; review / missing-from-Drive
  dots after the title), **Type** (176px, plain words: Worship, Praise, Praise / Worship; "–" when not set), **Themes**
  (34%, the words in lowercase separated by commas, "grace & mercy, easter", small muted, up to two lines; "–" when none), **BPM** (80px; accent when the
  search matched it), and a 56px → 64px column with the eye button to preview the songsheet. **Sorting**: tapping a header
  (#, Title, Type, Themes, BPM) sorts by it ascending; tapping the same header again flips to
  descending (and again back). The sorted header turns dark and medium weight with a small ▲/▼ arrow
  at the cell's right edge (`aria-sort`); the whole header cell is the button. Songs with nothing in that column (no type, themes or BPM) go last either way.
  Title sorts by title then artist; # is each song's place in the list's own order (A–Z, or best
  search match first) and moves with the song. Nothing tapped = that order. Clicking a
  row opens the song; the title is also a link for the keyboard. Phones (below 640px): only Title
  (starting at the page's 16px padding) and the eye column; Themes also hides below 768px.
- Search matches title, artist and lyrics (lyrics come from the songsheet scan).
- **Protected** (LAYOUT.md): the one-row toolbar, search/filter/! sizes and the library table's columns. Claude
  Code asks the owner before an edit that would change them.

**`/songs/[id]`**: full width. **Phones and tablets (below 1024px, since 8 Dec 2026, owner's request; tablets added the same day)**: a toolbar at
the top of the screen, above "← Songs", styled like the session editor's (full screen width, a 1px
`--border` line under it, on `--background`, 6px top and bottom; 12px down to "← Songs"): at the right, a bare 36px **transpose** button (a C with a sharp
above and a flat below, drawn as lines, the owner's pick), a bare 36px **flag** (raise an issue; moved here from beside the title
25 Dec 2026, owner's request), then a bare 36px **⋮** (25 Dec 2026, owner's
request) whose 176px dropdown has **Details**, **Scanner** and a red **Delete song**
(opens the same confirm dialog; was a bin in the toolbar), icons all in the text colour. **Transpose** (25 Dec 2026,
owner's request; it used to open `/songs/transpose`) opens a small popup centred under it (`song-key.tsx`, 4px below the toolbar, 4px padding):
− and + (36px, a semitone each) either side of the key the songsheet is in, a 36px tall button that opens a 144px
list of all 12 keys, the sheet's own marked "Original". The songsheet on the page changes to that key (the other keys load in the background once the popup is first opened, nearest first, so changing is instant; 27 Dec 2026, owner's request, `use-key-sheets.ts`); the popup stays open, stuck to the top of the screen (below the nav bar from 768px),
while the page scrolls; a tap outside, or transpose again, closes it and the sheet stays in the picked key, with the transpose button shaded until it's
back in its own. The button isn't shown
if the sheet's key isn't known. Delete and transpose show
only to people allowed to; the toolbar always shows. **Details and the songsheet's card aren't on the
page** (phones and tablets since 25 Dec 2026, every screen since 26 Dec, owner's request): each opens from the ⋮ as a centred
popup (`song-panels.tsx`, max 512px, scrolls inside, a 16px heading bar with ×; the songsheet's is headed "Scanner"), so the page
is just the sheet, or a line saying there isn't one. Below 1024px the sheet runs **edge to edge of the screen** (no side borders
or rounded corners; 25 Dec 2026, owner's request), and tapping it opens a popup (`sheet-tap-popup.tsx`, the same
`SongPanel` as Details, headed with the title and, if transposed, the key) with **Download PDF**, **Download Word (.docx)**, both in the key showing, and
**View full size** (26 Dec 2026, owner's request; a tap used to go straight to full size, as a click still does from 1024px); from 1024px it's a centred, rounded card sized by the window's height, so most of page 1 shows without scrolling: 0.8 × (window height − 176px) wide, at least 576px, at most the page area (26 Dec 2026, owner's request). The Scanner
popup's Download button is hidden below 640px. From 640px the toolbar reaches out past the 24px gutter and its transpose icon lines up with it. From 1024px: no toolbar. Then the back link; title 20px → 24px (sm) (was 36px → 48px until 1 Dec 2026) with, from 1024px
(26 Dec 2026, owner's request; was only the flag), the same three 36px buttons, 4px apart: **transpose**, **flag** (no border or
background, even on hover; red on hover), **⋮**, muted, the ⋮ lined up with the page's right edge, the transpose popup 10px under its button,
at the right, centred on the title's first line (since 2 Dec 2026; was a 40px outlined circle);
artist 14px muted, 4px under the title (`space-y-1`; was 16px, 12px under) (no fact pills). Optional "Missing from Drive", "Two or more songsheets in
Google Drive" (amber; song editors who can add songs get a dark "Compare songsheets" button) and
issues boxes. **Compare songsheets** popup (`duplicate-songsheets.tsx`, max 1152px, scrolls inside;
also opened by `?duplicates=1` from the Updates popup and the Drive sync summary): one column per
Drive file (1 on phones, 2 from 768px, 3 from 1024px when there are 3+), each with its name, Google
Doc/.docx and last change, "In the app now" / "Same file as …" pills, "Open in Drive ↗", an outlined
"Keep this one" button, then the sheet's pages (`PdfSheetPreview`). Choosing one shows a confirm bar
under the header (Cancel, dark "Keep this one"). Then the sheet (until 26 Dec 2026 it shared the page with Details, Songsheet
and Delete song cards from 1024px). Details always opens read-only, all 12px, one column of
one-line rows (label in a 112px muted column, value beside it; 8px apart): Type, Tempo, Language,
Original key, Suggested key, Time signature (if set); then, each with its label above: standard sequence
(drawn as in the session builder's full view, `SequenceView`: || Intro | Verse x2 (High) [Drums] ||),
themes, **Links** (renamed from "Reference links" 2 Dec 2026, here and in the edit form;
`SongLinks`; no separate Edit), then Additional notes (no Sections
list). In the edit form the links also come just before Additional notes: each shows as a plain
link with a small faded pencil; the pencil opens it as a white card with a light grey
border (`border-border bg-surface`) with labelled white inputs (Link title, Link), Up/Down, Done and Remove. New links open as cards straight away. For people who can edit songs or links, a borderless,
faded pencil follows the title (underlined on hover; no hover on phones). It opens the edit form
(`?edit=1`) in the Details popup, where × drops the edits and tapping outside does nothing, with the details and/or the Reference links
rows, whichever they may change, and one Save for both (links are checked first, so a bad link
saves nothing). Saving goes back to the read-only view, and while editing the back link reads "← Back to song"
and does the same (dropping the edits). Leaving the page drops the edits without asking, and there's no cancel button.

**Songsheet views** (the Preview card here, the session song bank's songsheet, the Full size popup, the
song cards' eye popup, and the session PDF popup): each page is shown zoomed in on its white
margins — each side margin halved, top and bottom trimmed by the same share so the page keeps its
shape. Margins are measured per page from its pixels (`web/src/lib/sheet-crop.ts`), never cut
into ink, and all pages of a sheet share one zoom. The song page's sheet card (was the Preview card) has, on every screen
since 2 Dec 2026 at the owner's request, no "Preview" heading, "Full size" link or padding: the sheet
fills the whole card (pages lose their own frame and are ruled apart), and tapping it opens full size. **Session builder only**: in the song bank's song details the songsheet
has no Preview card (no "Preview" heading or "Full size" link; tapping a page still opens full
size).

**`/songs/transpose`**: narrow **768px**. Back link, title "Transpose songsheet", intro (hidden on
"From the library / Upload a songsheet / Input chords" toggle stays on one line on
phones (12px, tighter padding; 14px from 640px) and spans the full width like the step cards
below, each option a third (people without the song library get only the last two, each half);
from 640px it shrinks to fit its text. **Input chords**: step card "1. Chords" holds a textarea,
a "Scan chords" button and, once scanned, the detected key with a Key dropdown to pick another;
"2. New key" as for songsheets; instead of the View / .docx / PDF row, a "3. Transposed to X" card
shows the chords in the new key (updating live) with a Copy button at its top right. Step
cards "1. Songsheet" and "2. New key" (key grid 4 → 6 columns), action row, success box.
Picking a library song's own key opens its stored songsheet's PDF straight away (nothing is
transposed); View / .docx / PDF then give the stored sheet too. Before a key is picked, View / .docx / PDF
give the sheet as it is (since 8 Dec 2026). **Action row on phones** (since 8 Dec 2026, owner's
request): View, .docx and PDF share one row, each a third of the width, 14px text, 8px apart, 8px
padding; while one is busy it reads "Working…" with no icon (so it fits a 320px phone). An error
goes on its own line under them. From 640px: 16px, sized to their text, as before.

**Loading (song pages and songsheet views)**: `/songs`, `/songs/[id]` and `/songs/transpose`
while their data loads, the songsheet preview card, the PDF popup and the transposer's "Working
out the key" show `NoteLoader` (`web/src/components/note-loader.tsx`): three random music symbols
(text characters, the device's own symbol font) bouncing on the spot over "Loading . .. ...". It
fades in after 300ms so quick loads show nothing; with reduce motion the notes stay still.

**Loading (roster pages)**: every `/roster/...` page shows `CalendarLoader`
(`web/src/components/calendar-loader.tsx`) while its data loads, `py-24`: three small calendar
pages, 26×30px to match `NoteLoader`'s symbols and in the same `text-foreground/70` (outline, solid
top strip, day number; no accent colour), for the next three Sundays, each flipping
over on its top edge in turn and coming back as the Sunday three weeks on, over "Loading the
roster . .. ..." (the label names the page). Same 300ms fade-in and reduce-motion rule as
`NoteLoader`. It only shows on a full page load; moving between pages in the app keeps the old
page up until the new one is ready.

**Loading (team and session pages)**: same pattern and style (three 30px items in
`text-foreground/70`, taking turns over a label naming the page, `py-24`, 300ms fade-in,
still with reduce motion). Every `/team/...` page shows `TeamLoader`
(`web/src/components/team-loader.tsx`): a roll call of three solid little people that pop in one
after another, then all fade out. Every `/sessions/...` page shows `SessionLoader`
(`web/src/components/session-loader.tsx`): three 24×30px song sheets (outlined like the calendar
pages) whose three lines draw in left to right in turn.

**Loading (home page)**: `/home` shows `HomeLoader` (`web/src/components/home-loader.tsx`),
`py-24`, same size, colour, label, fade-in and reduce-motion rules: five 30px instruments (mic,
keyboard, acoustic guitar, electric guitar/bass, drums; 10px apart) fly out of the middle to
their places, hold, gather back into the middle and become a plain (empty) Latin cross; the cross
shrinks back as the band flies out again, in a 5s loop with no gap. With reduce motion the band
sits still and the cross isn't shown.

### Root's view

Root is on no team and sees the worship app frame with the bar's name "Brighton Serving", no
Songs link, and **Team** as a plain link (no dropdown) to the Teams overview (`/teams`).
Brighton Serving is outside every team: at login root is in no team, and Home, Schedule → Roster
(root's per-team overview, below), Absences, Services and Tracking cover every team, worship and
media. Root never goes into a team: its bar always reads "Brighton Serving" with a plain "Root"
pill, and session plans open straight from its service cards. Pages about one thing (a roster's
own pages, `/team/[id]`, a permission group or person) switch to that thing's team by themselves.
Pages about a whole team (`/team`, `/team/permissions`, Tracking's Pending) use the team the link
named (Teams page, "Work in (team)"); opened with none, they go to **`/teams/pick`** first:
"Which team?" and a grid of team cards (1 → 2 per row: name, group · kind), each opening that team
at the page asked for. There root can do everything its lead can. Root's `/team` has a "(team name) · Other teams" line above the toolbar;
`/team/[id]` starts its label with the team name, and `/team/permissions` shows it under the title.

**`/teams`** (root; developers via "Manage teams" in the profile menu): 992px column. Title
"Teams", a grid of team cards (1 → 2 per row: name, group · kind, member count, lead or "No lead
yet"), an **Observers** card (one part per group, split by a rule: the observer's name, an
"observer" badge, email, "sees absences" / "no absences" and "manages permissions" / "can't change
permissions", with a collapsible "Remove observer" confirm; or, with none, a 2-column form: name,
email, then "Can see absences" and "Can manage permissions" tick boxes, both ticked for Youth),
then a collapsible "+ New team" form (name, group Main/Youth, worship/media, lead's email
and name, maximum permissions by category).

**`/teams/[slug]`**: 992px column. Back link, team name title with group, kind and member count,
and a "Work in (team)" button on the right. Cards: **Settings** (read-only list from the team's
config: regular sessions, EM/CM split, Sunday/P&P choice, and for media the worship team it works
on), **Lead** (the lead, or a "Create lead" form: email, and name for a new account; "Change lead"
once there is one), **Members** (the heading itself, no arrow; on hover it turns accent and an accent underline grows out from the centre, opens the team's gallery `/team`; names, 1 → 2 → 3
columns, each linking to that member's page; every link switches root to this team first), and a collapsible "Name and maximum permissions" form.

### The observer's view

An observer (one read-only account per group, on no team, created on `/teams`) sees the same frame as root:
"Brighton Serving" with its group's tag (YF for Youth), links Schedule (Roster, Absences), Team and
**Services** (no Songs, no Tracking), and an "Observer" pill next to the profile button (as root
gets "Root" and developers "Dev"; unlike root's, it never adds " · <team>" when a team is open, and
the profile menu has no "In <team>" line, since an observer sees every team in its group).
Everything is limited to its group's teams:

- **Home**: the **wide** page. Greeting and a muted line, then one section per day in the coming
  week (today + 6) with a service: a muted date heading, then that day's service cards (session,
  band, media crew; 1 → 2 per row from 1024px), e.g. the Saturday service and any ad hoc events. A
  day with only a media crew shows it in its own card. No countdown, notices or broadcasts.
- **Roster** and **Services**: root's pages, filtered to the group's teams. A service card (on
  Services and Home) opens the service page at `/sessions/services/<session>`, as a lead's does:
  every team's card on the left and the session on the right (wide page), with no "(your team)"
  and no linking button; "Open plan" opens the plan in the worship team.
- **Absences**: no Create absence button and no "Create absence" in the day popup. An observer that
  sees absences gets a lead's calendar (everyone on the group's teams, every service), but its filter
  icon opens team tick boxes only (e.g. Youth Worship, Youth Media; none ticked = every team), no
  people. One that doesn't gets no absences at all: the calendar shows only the services and
  rehearsals, and the side box is **Upcoming services** (a 3px rounded bar, like a quote block, in a
  deeper shade of the service's Services-page card tint, `SERVICE_BAR`; a rehearsal takes its
  service's), then the date in a 96px muted column, then the name;
  each opens the session panel) instead of Absences, and its Schedule menu calls the page
  **Calendar** instead of Absences. Either way a service the group's worship and media teams both
  serve at (standard: same kind that day; ad hoc: linked) is one event, not one per team; it opens
  the worship team's session and counts for both teams in the team filter.
- **Team**: above the gallery, a row of pill links, one per group team (the current one dark), and
  "Manage permissions" on the right (only an observer that manages permissions); following a pill switches team. The gallery has no "+ User".
- **Manage permissions** (only an observer that manages permissions): as a lead's (team name under the title, Transfer lead at the bottom). A
  lead's page shows the permission list with "Lead: allowed / Deny" for each.

Root sees the observer in the group's directories (a sky "observer" badge, not counted in "N of M
members"); its `/team/[id]` has only a Password card.

### Settings

**`/settings`** (linked from everyone's profile menu, with a gear icon): `mx-auto max-w-2xl`
column, title "Settings" (20px → 24px from 640px), then **one box like the Requests box**
(`components/settings/settings-list.tsx`, since 2 Dec 2026): rounded border, each group headed by
a tinted bar of small grey capitals, rows 48px with lines between. **Display**: Font Size and Type
(its size, grey, on the right), Dark Mode (a switch on the right; changes at once and saves to
their profile), Mobile Navbar, Presentation Mode (since 8 Dec 2026: Scroll, Tap to flip or Swipe to flip, grey, on the right; its page `/settings/presentation` is one card of radio rows like Text size, saved to the profile's `presentation_nav`). **Profile** (since 7 Dec 2026): Birthday ("14 March" or "Not set", grey, on the right;
its page is one card with the member form's Day and Month selects, no year, both or neither, and Save; the same birthday
their lead sets). **Login**: Change Email or Password, Multi-Team Landing Page (the
chosen team kind, grey, for someone on both). Every row but Dark Mode ends in a chevron and opens
its own page.

**Settings pages** (`/settings/text-size`, `/navbar`, `/account`, `/landing`): same column, "←
Settings", title (20px → 24px) with a grey line under it where useful, then cards
(`components/settings/settings-subpage.tsx`). **Font Size and Type**: a Text size
card with three radio rows (Small, Default, Large) and a Font type card with two (Geist and Cormorant,
Spline Sans Mono), each row with a grey hint on the right, applied as soon as one is picked. **Mobile
Navbar**: what was the Bottom bar card: a preview of the phone's bottom bar (black, 56px, the
chosen pages either side of Pages, then Profile, with names), "N of 3 chosen", then one row per
page they have (tick box, icon, name, and its place in the bar once ticked; the chosen ones with an
accent border; the rest fade once 3 are ticked) and Save. **Change Email or Password**: field names as grey placeholder
text in the boxes (no labels above). An Email card (new email only, no current password; works straight away, no confirmation email) and a
Password card (current; a 16px gap; new and confirm 4px apart; no length hint: "Use at least 8 characters." shows only if the new one is too short), each with its button on the left (on the right below 640px). **Multi-Team Landing Page**: two radio rows (Brighton Worship,
Brighton Media) and Save; anyone else sees a line saying they always land on their own team.

The profile menu's Settings and Log out have 16px grey line icons (gear, door-arrow) before them.
Its last links (My profile, Settings, Manage teams, Log out) are 32px rows; on phones (the profile
sheet) 30px rows, with 6px more space above and below the group, inside the lines.

### Team

**`/team`**: **the whole window wide** (`<WidePage full />`, since 1 Dec 2026, like the song
library), no title. Toolbar like the song library's: one search box ("Search by name") filling the
row, with the **Filters icon inside its right end** (32px, grey, orange while a filter is on); it
opens one `MultiFilterMenu` with Instrument (Role on media teams) and EM/CM tick-box groups (nothing
ticked = no filter; EM and CM both ticked = people who serve both) and "Clear filters" (clears the
search too). Leads get a borderless 40px person-with-a-lock icon (Manage permissions; light grey tint on hover) then "+ User" on the right; on phones a black "+ ▾"
dropdown holding "+ New user" and "Manage permissions". Count line ("N of M members", from 640px only:
not on phones, at the owner's request 1 Dec 2026), then a **table** running edge to
edge of the window (lines above and below only), with column headings (small muted) but **no column
rules**: **#** (64px, accent orange numbers, from 640px), **Name** (240px from 640px; 13px medium,
"Inactive" / "Not on the team" small and grey beside it), for leads **Email** (256px, from
1024px; 13px, 90% of the text colour, one line; placeholder addresses show "–"), **EM/CM** (96px; the blue / red / purple
pill; left out on teams with no EM/CM split), **Instruments** (the rest; plain words with commas,
13px, 90% of the text colour, one line, "…" when too long, hover for all), and for leads **Permission groups** (24%,
from 768px; one small grey pill, "admin, member"; clicking it opens a tick-box dropdown of the team's
groups, each tick saved at once; the lead and developers show a fixed "everything (lead)" pill). For leads and root, the whole row opens `/team/[id]`; for everyone else the directory is view only (search and filters, no clickable rows; since 2 Dec 2026). Phones: Name (the
instruments as a small grey line under it) and EM/CM only. Media teams say "role" wherever worship teams say "instrument" (pickers, chips,
the form), and every picker lists only the team's own roles (`config.roles`). The new-user popup
(`max-w-xl`) has a 24px "Create user" heading (`text-2xl`) with the close ✕ top right, no
password note, and its "Create user" button at the right of the bottom row. In the new-user form, an
email that already has an account on another team brings up a link box above the Save row
("… already has an account on Main Worship. Link it to this team?", Yes, link / No, cancel).

**`/team/[id]`**: full width. Leads and root only, apart from a developer's own "My profile" (anyone else gets a 404). Back link; a small label line only when there's something to say
(the team name for root, "also on <team>" for a lead viewing someone on two teams, developer /
observer accounts; no "Member #n"), name title, chip row (instruments orange when rostered for
them, plain when they play it but aren't rostered for it; for leads, a "🎂 14 March" chip once a birthday is set). In "Edit member" (and "Add member"),
**Birthday (optional)** sits under Gender: a 96px Day select and a Month select (no year; both or neither; the days follow
the month, 29 February allowed);
"Serves at" is two tick-box pills (Sunday services, P&P; at least one), and the instruments field
shows only the ones they play, then a round "+" that opens a 224px tick-box dropdown of every
instrument (roles on Main Media). On teams with personal rules (Main and Youth Worship, Main
Media), clicking a pill switches it between orange (rostered) and plain (can play, not rostered);
the separate Personal rule card was removed 1 Dec 2026. **Advanced config** (8 Dec 2026, owner's
request; edit only, teams with EM/CM or "serves at", i.e. Main Worship): a tick box directly above
Active, with a 12px muted line under it. Ticked, the instruments, Ministry and Serves at sections give way to
one stacked list: each instrument pill on its own line (same pills, clicking still turns rostering
orange / plain), the "+" last; under each rostered one, indented 24px (`ml-6`), a **Sunday services**
and a **P&P** pill (orange = can serve there), each that's on followed on the same line by its own EM ↔ CM
slider with the summary ("EM 70% · CM 30%", 14px muted, 112px) beside it rather than under it
(wraps under the pill on narrow screens). Ticking it starts from their saved advanced settings, or a copy of the
simple ones; unticking fills the simple ones in from a summary and keeps the advanced settings. Root sees
two columns from 1024px (3 : 2): "Edit member" left (ending with an **Active** tick box: inactive
members aren't put on new rosters or emailed but can still sign in and stay on rosters they're on; moved here from Manage permissions 1 Dec 2026); the
Permissions card and, under it, the "Roster rules" card (just its rule list; no "serves at" or
"share of the load" line, no footnote; the rules as a plain 13px bulleted list, no badges,
hard/soft, weight or default/quarter labels) right. At the bottom of the right column, level with the
under it a "Password" card (heading, "Puts their password back to the team's default.", an
outlined "Reset password" button). "Delete" (solid red, white text, same size as Save; for
someone on another team too it only takes them off this team) sits at the right end of the edit
card's Save row. The Password and Delete
cards and the "Edit member" heading were removed 1 Dec 2026. Others see the Roster rules card full width
(if they can edit rosters) and one details card.

**`/team/permissions`** (the team's lead, root, developers): **the whole window wide**
(`<WidePage full />`, since 1 Dec 2026). Back link, title "Manage permissions" (no intro text), then
two columns from 1024px (stacked below): a **320px left column** with the Permission groups as stacked
link cards (name, "N people" on the right, description) and the collapsible "New permission group"
form; and on the right a **Users** table in a bordered box
(headings, no column rules): Name (13px medium; lead / developer / inactive tags), Email (34%, from 768px; under
the name on phones) and Permission groups (30%): one grey pill, "admin, member", that opens a
tick-box dropdown of the team's groups, each tick saved at once (the lead and developers show a fixed
"everything (lead)" / "everything (developer)" pill). Clicking a row opens that person's **access dropdown** under it (no toggle symbol; the
open row's name turns orange, the row itself isn't tinted);
clicking it again closes it, and only one is open at a time. Clicks in the pill or its dropdown
don't open it. `?open=<id>` opens a row on arrival (links from the Team member page; the old `/team/permissions/users/[id]` address forwards there). The Team table's Permission groups column uses the same pill.
Pill colours: each group has its own (by its place among the team's groups A–Z: amber, fuchsia,
teal, lime, orange, cyan, so "admin" is amber and "member" fuchsia), anyone in two or more groups is indigo, no groups is grey, the lead's
"everything (lead)" is green and developers' grey (avoiding the EM/CM pills' sky, rose and violet).
The dropdown (224px) hangs from the pill's left edge, so it stays put as the pill grows or shrinks;
each group's name is on the left and its tick box on the right. While it's open a clear layer
covers the rest of the page (nav included): hovering there does nothing and a click there only
closes the dropdown (as do the pill and Escape).

**A permission group** (`/team/permissions?group=<id>`; was the `/team/permissions/groups/[id]`
page until 1 Dec 2026, which now forwards here): clicking a group card swaps the **Users** section for
that group, without leaving the page. The open group's card has an orange (accent) border. Right
column: the group's name as the heading with "← Users" on the right and its description under it
(14px muted, "Add a description" when empty). Both are plain text you click to edit in place (no box on hover or while typing, just the cursor); no separate Name/Description card. Then a box of the permissions as tick boxes by category (no "What this group can do" title or intro) (compact `py-1.5` rows, 13px regular text; grey
category bars), and, on its right from 1280px (under it before), a 416px **Members** box: a grey "MEMBERS" bar
with a **+** after the word and the count on the right. The + opens a 256px dropdown (hanging from the
box's top left, over the page) of the team's people not in the group (not the lead or developers),
scrolling at 240px, each with a tick box; tick any number, then **Add** ("N selected" beside it)
adds them at once and closes it. A click outside or Escape closes it. Under the bar, the group's people two per row (13px, no lines between rows, in member-number
order like Users), each with a ticked box. **Unticking takes them out of the group at once** (not
with Save group); they stay listed, unticked and greyed, until you leave the group, so ticking again
puts them back. Each name opens their row in Users. Empty: "No one is in this group yet." The box is no taller than the permissions box beside it (from
1280px; 320px max when stacked) and scrolls inside with no visible scrollbar (`no-scrollbar` in
globals.css); with few people it is only as tall as they need.
"Save group" is under both. The two columns stretch to the same height, and clicking blank space in the
left column (not a card or the New permission group form) goes back to Users. Creating a group opens it here.

**Access dropdown** (under a row in Manage permissions; was the `/team/permissions/users/[id]`
page until 1 Dec 2026): the permissions by category in a bordered box, each with "has access" /
"no access", where it comes from and a dropdown (From groups / Allow / Deny; for the lead, seen by
root, developers or the observer: Lead: allowed / Deny). **Saves by itself** when a dropdown
changes (no Save button; a small "Saving…" / "Saved." line under the list). Its contents sit
straight in the dropdown (no inner box or padding frame; Transfer lead follows under a rule). Groups aren't here (the
pill sets them), nor the name or Active (the Team member page). Developers' own
rows say they always have full access (the lead's row has no such line). On the lead's row, **Transfer lead** follows,
compact: a small uppercase heading bar like the permission categories (`bg-background`; the open row itself is pure white, `bg-white`, since 1 Dec 2026), then one row (wrapping when
narrow) of New lead, where the old lead goes, password and a red "Transfer" button, all 32px-tall
controls like the override dropdowns.

## Notes for future changes

- New pages: use the full page area unless the content is a single reading column (then
  `max-w-2xl` or `max-w-3xl`); never widen past `max-w-page`.
- Card grids of people or songs: reuse the gallery grid above so they match.
- Changing `max-w-page`, the nav, or anything listed in LAYOUT.md needs the owner's OK.
- Page widths and the nav bar width: only when the owner specifically asks. If Claude thinks one
  must change, warn, explain why, and ask permission **before** editing (not just in a summary).
