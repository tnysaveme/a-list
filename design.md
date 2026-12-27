<!-- Hallmark · pre-emit critique: P5 H5 E4 S5 R5 V4 -->

# Design — A-List

The approved shared system for the entire app. Extend this file and `tokens.css` together; individual screens share the same visual language.

## Genre and structure

Modern-minimal: quiet, precise and functional. Audience: the owner and friends. The main action is finding and saving a movie, then following its sourced US home-release dates through a private calendar.

- App: Workbench — compact navigation, useful collection controls, real film artwork and aligned metadata. Routine navigation has no decorative hero or entrance choreography. Successful sign-in has one brief welcome.
- Authentication: the user-selected film still fills the left side of desktop sign-in, beside a focused form. Confirmation uses its own supplied still within the same shell. On phones it becomes a short image masthead above the form. The shared wordmark and direct action hierarchy remain.
- Privacy: Long Document with a comfortable reading measure.
- Navigation: a full-width glass bar holds the wordmark, search field and account/calendar controls, aligned to the page. My Library and Discover sit beside the wordmark from 960px. Below that they float in a glass capsule at the bottom of the screen, within reach of the thumb. The wordmark opens My Library, or Discover while nothing is saved, as the app itself does. The page title shares its row with the shelf switch on desktop. Footer: compact wordmark.

## Brand and typography

The wordmark is exactly **A-List**, in Figtree 600 with tight tracking. It is text only, without an icon, monogram or decorative punctuation. A shared `Wordmark` component owns its rendering. Browser and home-screen icons are the exception: a bold A on a solid rounded tile remains legible at 16px. The SVG icon inverts its tile and letter for the browser color scheme; a neutral keyline and solid background keep the raster fallback visible on either theme.

The welcome greeting also uses Figtree. Other interface text uses Inter: headings, metadata, forms, controls, status labels and body copy. Fonts come from Google Fonts, self-hosted by Next.js. All headings are upright. Display tracking is -0.035em, heading tracking -0.022em, wordmark tracking -0.045em. Interface weights are 400, 500 and 600. Data uses tabular numerals. No third typeface.

## Theme

Light: pure white canvas and surfaces, charcoal text and neutral grey secondary text. Very light neutral grey fills secondary controls and grouped content; tone separates surfaces before any border does. Dark: near-black canvas, raised graphite surfaces, near-white text. Posters carry a one-pixel inner hairline, so dark artwork keeps its edge on a dark page. Glass (the bar and the floating tabs) is opaque enough for secondary text to pass 4.5:1 over any poster. Appearance defaults to System and follows the device. A Light / Dark / System segmented pill in Account settings overrides it for this browser. The preference persists locally, syncs between tabs, and applies before the first paint on every route; explicit choices also set native controls and browser chrome to the selected palette. Film posters supply visual colour; interface primary actions are monochrome. Blue is reserved for keyboard focus. Semantic green, amber and red distinguish success, uncertainty and destructive actions, always with text.

All web colours and font families reference named tokens from `tokens.css`. Framework aliases in `app/globals.css` map to those tokens. Email uses sRGB equivalents and font-stack fallbacks because email clients cannot consistently resolve CSS variables or web fonts.

## Spacing and shape

4-point named spacing scale. Controls and touch targets are at least 44 px. Page gutters expand from 16 px on phones to 48 px on desktop. Controls use a 22 px radius: a capsule on one line, a soft rectangle once a label wraps. Posters use 12 px, panels 20 px, dialogs 28 px. Floating surfaces use the shared raised, float and dialog shadows instead of borders. Secondary metadata is 13 px; page titles range from 32 to 48 px, section titles are 24 px. Layout tracks containing images use `minmax(0, 1fr)`. Dialogs fit the viewport and scroll internally. Below 640px they anchor to the bottom edge, with safe-area padding and a persistent Done action below their internally scrolling content. Desktop dialogs remain centered. Root overflow uses clip, never hidden. When enlarged text leaves too little room for search, the header places search on a second row while keeping the wordmark and account controls together. Navigation groups and action labels wrap when necessary to remain readable and reachable.

## Motion and states

Routine page loads do not play entrance sequences or image zoom. Poster buttons lift 4px on fine-pointer hover; a 350ms intentional hover opens a collision-aware film preview, with a 320ms opacity/scale entrance. Tabbing to a poster opens it too; focus returned by a closing dialog does not. The preview contains existing metadata, the same bounded synopsis and release information in Library and Discover, and never fetches details. Discover restores missing stored synopses for only the displayed page in one authenticated batch; unavailable text uses a shared, explicit fallback. Escape dismisses it; clicking opens full details. Preview state unmounts for touch, disabled and selection modes. Touch opens full details directly. Reduced motion removes the lift and preview entrance. Explicit action controls, and posters on touch screens, use a subtle 0.97 scale with 120ms press and 320ms release; primary section switches fade in live content with a directional 24px entrance over 380ms while navigation stays fixed. A copy of the outgoing content stays in place and fades over the first 42% of that time, moving 24px the other way, so the page is never empty. My Library and Discover each reopen where they were left, and start at the top the first time. Selected segments and filter chips travel to the chosen control without stretching. Choosing the current section returns to its top. A list that is updating shows a 16px ring beside its count (in place of the count on phones), without visible text: it turns every 1.1s while its arc grows and shrinks, fades in after 120ms so instant replies never show it, and pulses in place for reduced motion. The words stay in a live region. User-requested filter/sort results blend into the list they replace with opacity only over 280ms once data arrives; polling and pagination do not replay this transition. Arriving content is always live, never a snapshot: loading states and decoded images remain visible throughout. Lists one tap away are read ahead while the page is idle, and a list seen earlier the same day is shown at once and then checked. Destination requests start with navigation so an unloaded section shows its skeleton from the first frame. Leaving Privacy shows the library's outline from the tap. Cold posters fade in over 240ms after decoding; cached posters appear immediately, with no replayed placeholder or fade. Loading tiles use a quiet film icon; unavailable artwork retains its explicit label. Grid/list switches move card positions and uniformly scale poster artwork over 420ms, leaving text unscaled. Keyboard changes are immediate, reduced motion uses brief fades, and repeated pointer changes interrupt from the current position. Dialogs fade and settle from 97% scale over 380ms and leave in 140ms, before the films behind them start to move, retaining modality and content until exit finishes. Mobile sheets slide from the bottom over 460ms in and 280ms out on the sheet curve, fast at first and slow to settle. A film opened with a pointer carries its own poster from the card or This Week row to its place in the details (`lib/poster-flight.ts`), and that artwork stands in until the larger one downloads. Reduced motion uses a 140ms opacity transition and no flight; keyboard actions are immediate. Mobile sheets expose a drag handle alongside their explicit close controls. Menus use 140ms opacity; pointer-opened search enters with an 8px, 98% scale movement over 320ms, while keyboard search opens immediately. Transitions reverse from their current state. Focus rings appear immediately, and closing overlays never steal focus from a newly chosen control. Reduced motion removes spatial feedback, retains brief opacity continuity, and uses static pending icons with readable labels. Loading indicators convey actual pending work. Initial collections use noninteractive poster and text skeletons that breathe slowly, or stay static with reduced motion, matching grid/list geometry, with a single accessible loading announcement. Loaded collections stay visible during background refresh. Save confirmation is distinct from ancillary refresh, and background refresh preserves loaded pages and the visible film position. Confirmed library changes draw the save check, fade removed cards and move nearby films over 240–380ms. Undo reverses from the current visual position. Temporary exit copies are inert and hidden from assistive technology; failures and routine refreshes do not replay membership motion. Every interactive family distinguishes default, hover, focus, active, disabled, loading, error and success states where applicable. Shared hover styles live in `app/interactions.css`: a 200ms change of surface, border or text contrast, without shifting the surrounding layout. Poster hover is the explicit exception: the artwork lifts within its reserved space while metadata and neighboring cards remain fixed. Neutral hover tokens derive from the active theme; text actions retain readable ink and reveal an underline. Inactive segments show a stronger neutral tone while selected segments retain their marker. Destructive actions retain their semantic colour. Fine-pointer hover is gated by both hover capability and pointer precision. Keyboard focus reveals poster actions and has an immediate blue outline; reduced motion makes control-state changes immediate.

Authentication artwork starts with a small embedded, softly blurred preview. The decoded full image reveals over 1200ms using the shared ease-in-out curve, including cached images. A CSS animation starts reliably even if decoding finishes before the first painted frame. The form and image caption remain available throughout, failed decorative artwork retains its preview, and reduced motion shortens the fade to 120ms. The blur is static, never animated.

After successful email confirmation or the legacy sign-in callback, a unique, non-sensitive arrival marker enables a one-time “Welcome home.” greeting. The wordmark and greeting enter over 400ms, with an 8px translation. A 1600ms reading beat precedes an 800ms opacity crossfade into the live site; data and posters load underneath. Ordinary visits and reloads do not replay it. The marker is removed from the URL, repeat markers are remembered in optional session storage, and keyboard/pointer input can skip the greeting. Reduced motion bypasses the hold and spatial movement. CSS completes the reveal even without hydration, with a bounded JavaScript cleanup fallback. The greeting never traps focus or waits for every image.

## Actions and copy

Use title case for interface headings, navigation, menu items, form labels, short
actions and short facts or statuses (Your Library, US Release Dates, Available Now, In 3 Days,
Show All 5 Releases). Keep articles, conjunctions and
short prepositions lowercase within titles. Explanatory text, full-sentence status
messages and errors stay in sentence case. Preserve source-provided movie titles
and the exact link-preview description. Never apply CSS capitalization to content.

Primary: solid charcoal (light) or near-white (dark), clear action verb. Secondary: neutral filled capsule. Destructive: red with an existing explicit confirmation flow. Saving, removing and moving films between shelves always shows the result at once: the list, counts and buttons change on the tap, a failure puts the film back with the reason, and Undo appears only after the server confirms. Do not add spinners or dim the pressed button for these actions. Multi-select uses one round mark: an empty ring, then a filled disc with a tick. It stays a native checkbox with a 44px target. Preserve Undo, source certainty, release-date semantics, private-account behavior and calendar identities. Avoid decorative slogans where a functional label is clearer.

## Screen allowances

Movie details use a 940px composition on desktop: a 240px poster beside the title, a compact save/watched action group and the synopsis, with aligned release rows underneath. At tablet width the poster is 176px and the synopsis spans the reading column's full width. Below 640px, a 112px poster shares the identity row in a scrollable bottom sheet; actions wrap at small widths, and Done stays reachable. All main listing, release evidence and synopsis links live in a dedicated button row near the bottom. Matching source buttons show their purpose and provider; duplicate URLs appear once. The row wraps on smaller screens. One final row says “Sources Checked on [actual date]” using the recorded check date, and releases repeat it only when they were checked on different days, with no visible Sources heading or repeated disclaimer. Long source names wrap, and missing artwork has an explicit fallback. Mutation and refresh errors appear beside the personal actions; release uncertainty stays beside the release record. Calendar/account use grouped settings rows. Search keeps its keyboard controls. Real posters are product content, not enrichment. Privacy and emails share the typography and brand. No screen invents a new palette or changes the meaning of a release status.

Your Library separates To Watch, Downloaded and Watched with the shared segmented-control pattern and counts. A film sits on exactly one shelf. Downloaded is for films the viewer already has: they stay saved and unwatched but need no release reminders. Watched is personal history. Both sort by most recent arrival by default, and their cards show that date instead of release metadata. Details offer Mark as Downloaded and Mark as Watched in To Watch, Move to To Watch and Mark as Watched in Downloaded, and Mark as Unwatched in Watched. Only To Watch films feed release calendars and upcoming summaries. Watching a downloaded film keeps its downloaded date, so marking it unwatched returns it to Downloaded. Undo after removal preserves both dates. Shelf switches keep the displayed heading, summary, controls and films coherent until the destination is ready, then fade the new content together with no spatial entrance. The shelf tabs remain stationary and the requested tab shows pending feedback. Fresh visited library queries retain their appended pages for up to one minute in bounded, account-local memory; mutations, revisions and release-day changes invalidate them. Known empty destinations open immediately. Empty shelves remain visible during replacement requests, and To Watch explains when every saved film is downloaded or watched.

This Week uses a compact release agenda: prominent tabular day numerals, small portrait artwork, clear film titles and understated release metadata. Three neutral cards form a row on desktop and a horizontal, edge-to-edge scroll-snapping strip below 900px, keeping the film shelf near the first screen. Titles keep enough width for a 13-letter word; below 352px the arrow goes and the artwork narrows to make that room. Quiet weeks use a subtle neutral surface with the next release separated below; dates retain their uncertainty labels. The entire release row opens the film, with no decorative colour.

Dates Changed sits above This Week only while saved films have dates the viewer has not dismissed. One neutral panel holds a small poster, the title and the change for each film: the old date muted, an arrow, then the new one, or plain words for a first, confirmed or withdrawn date. It shows three films (one row on desktop) before Show All. It is part of the first render and never appears under a reader; dismissing it fades it and closes its space over 280ms, and focus moves to the selected shelf.

Calendar settings place Subscribe and copy/download controls before summary counts and optional Setup help. Feed inclusion never claims that an external calendar is connected; tentative upcoming dates retain an explicit Unconfirmed label. A dismissible, nonmodal setup reminder appears after a confirmed first save during the visit, without shifting an existing library on initial load. Available uses newest-first release dates; Coming Soon remains nearest-first.

Collections and Home Releases state that dates follow US listings. Film titles and their metadata open details through one accessible action, separate from save and selection controls. Cards lead with when the film can be watched (see Release wording on cards). The poster's corner button adds an unsaved film to the library and removes a saved one, with Undo for each removal; details offer the same Remove from Library action. The poster and title open details.

A list's heading and count stay on one line at every width: up to 388px wide, Select shows only its icon and keeps its name. In a quiet week, the next release sits below the message until there is room for both side by side, from 1120px.

On phones the page title is compact and This Week starts collapsed, with a release count and an explicit expand control. Desktop keeps the agenda visible. Expanding it preserves the same release rows and certainty labels. Long mobile film titles use the full reading width beneath their artwork; enlarged text also switches short identities to that layout when the remaining column becomes too narrow. Detail titles remain complete, actions wrap when needed, and Done remains reachable.

Calendar previews include production years, label tentative dates Unconfirmed, and open the corresponding film with a clean modal handoff. The subscription action has an always-visible explanation of the 1pm GMT, 30-minute reminder and its optional alert. Counts use singular labels when appropriate. Inline Privacy links are underlined at rest, and labelled button groups expose their group role.

Sign-in success identifies the destination email and offers Resend Link separately from Use Another Email. Resend waits at least 60 seconds after a successful send and respects server Retry-After responses. The countdown is not a live region; successful sends and failures are announced without repeating the timer each second. Existing server rate limits and authentication checks remain authoritative.

## Verification

Inspect 320 / 375 / 414 / 768 px and desktop in light and dark. Check horizontal overflow, nonwrapping control labels, touch targets, focus, long titles and dialog scrolling. Run existing checks, build and isolated browser flows. Keep routes, component ownership and application logic intact.

## Exports

Load Figtree and Inter before using these portable exports. The app’s `tokens.css` uses Next.js font variables for metric-adjusted fallbacks. Dark appearance overrides the same roles.

### tokens.css

```css
:root {
  --color-paper: oklch(100% 0 0);
  --color-surface: oklch(100% 0 0);
  --color-paper-2: oklch(96.8% 0.002 265);
  --color-ink: oklch(21% 0 0);
  --color-text-secondary: oklch(48% 0 0);
  --color-muted: var(--color-text-secondary);
  --color-rule: oklch(91.5% 0.002 265);
  --color-rule-strong: oklch(66% 0 0);
  --color-action: oklch(25% 0 0);
  --color-accent: var(--color-action);
  --color-accent-hover: oklch(35% 0 0);
  --color-accent-wash: oklch(96% 0 0);
  --color-accent-ink: oklch(100% 0 0);
  --color-focus: oklch(53% 0.19 255);
  --color-green: oklch(41% 0.09 155);
  --color-green-wash: oklch(95% 0.025 155);
  --color-amber: oklch(43% 0.08 75);
  --color-amber-wash: oklch(96% 0.025 80);
  --color-danger: oklch(47% 0.16 25);
  --color-danger-wash: oklch(96% 0.018 25);
  --color-overlay: oklch(15% 0 0 / 0.36);
  --color-shadow: oklch(15% 0 0 / 0.12);
  --color-glass: oklch(100% 0 0 / 0.88);
  --color-ring: oklch(15% 0 0 / 0.08);
  --color-on-dark: oklch(100% 0 0);
  --color-on-dark-muted: oklch(85% 0 0);
  --color-artwork-scrim: oklch(14% 0 0 / 0.8);
  --color-artwork-veil: oklch(14% 0 0 / 0.5);
  --color-artwork-surface: oklch(100% 0 0 / 0.96);
  --color-artwork-ink: oklch(21% 0 0);
  --color-clear: oklch(0% 0 0 / 0);
  --color-hover: color-mix(in oklch, var(--color-ink) 6%, var(--color-surface));
  --color-hover-strong: color-mix(in oklch, var(--color-ink) 11%, var(--color-surface));
  --color-on-action-hover: color-mix(in oklch, var(--color-accent-ink) 12%, var(--color-action));
  --color-raised: var(--color-surface);
  --font-brand: 'Figtree', sans-serif;
  --font-body: 'Inter', sans-serif;
  --font-display: 'Inter', sans-serif;
  --font-code: 'Inter', sans-serif;
  --space-2xs: 4px;
  --space-xs: 8px;
  --space-sm: 12px;
  --space-md: 16px;
  --space-compact: 20px;
  --space-lg: 24px;
  --space-comfortable: 28px;
  --space-xl: 32px;
  --space-inset: 36px;
  --space-section: 40px;
  --space-control: 44px;
  --space-2xl: 48px;
  --space-panel: 56px;
  --space-3xl: 64px;
  --space-page: 72px;
  --space-wide: 80px;
  --text-xs: 0.8125rem;
  --text-sm: 0.875rem;
  --text-base: 1rem;
  --text-md: 1.125rem;
  --text-lg: 1.25rem;
  --text-xl: 1.75rem;
  --text-title: clamp(1.75rem, 1.4rem + 1.4vw, 2.25rem);
  --text-display: clamp(2rem, 1.4rem + 2.2vw, 3rem);
  --track-display: -0.035em;
  --track-heading: -0.022em;
  --radius-sm: 8px;
  --radius-md: 12px;
  --radius-control: 22px;
  --radius-lg: 20px;
  --radius-xl: 28px;
  --radius-poster: 12px;
  --radius-round: 100px;
  --rule-hair: 1px;
  --ease-out: cubic-bezier(0.22, 1, 0.36, 1);
  --ease-sheet: cubic-bezier(0.32, 0.72, 0, 1);
  --ease-in: cubic-bezier(0.7, 0, 0.84, 1);
  --ease-in-out: cubic-bezier(0.65, 0, 0.35, 1);
  --dur-short: 140ms;
  --dur-hover: 200ms;
  --dur-medium: 240ms;
  --dur-press: 120ms;
  --dur-release: 320ms;
  --dur-view: 380ms;
  --dur-results: 280ms;
  --dur-layout: 420ms;
  --dur-sheet: 460ms;
  --dur-sheet-exit: 280ms;
  --shadow-raised: 0 1px 2px var(--color-shadow), 0 12px 28px -12px var(--color-shadow);
  --shadow-float: 0 0 0 1px var(--color-ring), 0 16px 48px -12px var(--color-shadow);
  --shadow-dialog: 0 0 0 1px var(--color-ring), 0 32px 96px -24px oklch(0% 0 0 / 0.4);
  --z-dropdown: 40;
  --color-paper: oklch(14.5% 0.003 265);
  --color-surface: oklch(19.5% 0.004 265);
  --color-paper-2: oklch(24% 0.005 265);
  --color-ink: oklch(96% 0.002 265);
  --color-text-secondary: oklch(72% 0.006 250);
  --color-rule: oklch(29% 0.005 265);
  --color-rule-strong: oklch(54% 0.006 250);
  --color-action: oklch(96% 0.002 265);
  --color-accent-hover: oklch(83% 0.003 250);
  --color-accent-ink: oklch(21% 0.004 250);
  --color-accent-wash: oklch(26% 0.005 265);
  --color-focus: oklch(73% 0.14 255);
  --color-green: oklch(78% 0.1 155);
  --color-green-wash: oklch(28% 0.03 155);
  --color-amber: oklch(81% 0.1 80);
  --color-amber-wash: oklch(29% 0.025 80);
  --color-danger: oklch(77% 0.13 25);
  --color-danger-wash: oklch(28% 0.035 25);
  --color-overlay: oklch(5% 0.003 265 / 0.64);
  --color-shadow: oklch(5% 0.002 265 / 0.5);
  --color-glass: oklch(14.5% 0.003 265 / 0.84);
  --color-ring: oklch(100% 0 0 / 0.1);
  --color-raised: oklch(33% 0.006 265);
}
@media (prefers-color-scheme: dark) {
  :root {
    --color-paper: oklch(14.5% 0.003 265);
    --color-surface: oklch(19.5% 0.004 265);
    --color-paper-2: oklch(24% 0.005 265);
    --color-ink: oklch(96% 0.002 265);
    --color-text-secondary: oklch(72% 0.006 250);
    --color-rule: oklch(29% 0.005 265);
    --color-rule-strong: oklch(54% 0.006 250);
    --color-action: oklch(96% 0.002 265);
    --color-accent-hover: oklch(83% 0.003 250);
    --color-accent-ink: oklch(21% 0.004 250);
    --color-accent-wash: oklch(26% 0.005 265);
    --color-focus: oklch(73% 0.14 255);
    --color-green: oklch(78% 0.1 155);
    --color-green-wash: oklch(28% 0.03 155);
    --color-amber: oklch(81% 0.1 80);
    --color-amber-wash: oklch(29% 0.025 80);
    --color-danger: oklch(77% 0.13 25);
    --color-danger-wash: oklch(28% 0.035 25);
    --color-overlay: oklch(5% 0.003 265 / 0.64);
    --color-shadow: oklch(5% 0.002 265 / 0.5);
    --color-glass: oklch(14.5% 0.003 265 / 0.84);
    --color-ring: oklch(100% 0 0 / 0.1);
    --color-raised: oklch(33% 0.006 265);
  }
}
```

### Tailwind v4

Use with the root tokens and their dark override.

```css
@theme inline {
  --color-paper: oklch(100% 0 0);
  --color-surface: oklch(100% 0 0);
  --color-paper-2: oklch(96.8% 0.002 265);
  --color-ink: oklch(21% 0 0);
  --color-text-secondary: oklch(48% 0 0);
  --color-muted: var(--color-text-secondary);
  --color-rule: oklch(91.5% 0.002 265);
  --color-rule-strong: oklch(66% 0 0);
  --color-action: oklch(25% 0 0);
  --color-accent: var(--color-action);
  --color-accent-hover: oklch(35% 0 0);
  --color-accent-wash: oklch(96% 0 0);
  --color-accent-ink: oklch(100% 0 0);
  --color-focus: oklch(53% 0.19 255);
  --color-green: oklch(41% 0.09 155);
  --color-green-wash: oklch(95% 0.025 155);
  --color-amber: oklch(43% 0.08 75);
  --color-amber-wash: oklch(96% 0.025 80);
  --color-danger: oklch(47% 0.16 25);
  --color-danger-wash: oklch(96% 0.018 25);
  --color-overlay: oklch(15% 0 0 / 0.36);
  --color-shadow: oklch(15% 0 0 / 0.12);
  --color-glass: oklch(100% 0 0 / 0.88);
  --color-ring: oklch(15% 0 0 / 0.08);
  --color-on-dark: oklch(100% 0 0);
  --color-on-dark-muted: oklch(85% 0 0);
  --color-artwork-scrim: oklch(14% 0 0 / 0.8);
  --color-artwork-veil: oklch(14% 0 0 / 0.5);
  --color-artwork-surface: oklch(100% 0 0 / 0.96);
  --color-artwork-ink: oklch(21% 0 0);
  --color-clear: oklch(0% 0 0 / 0);
  --color-hover: color-mix(in oklch, var(--color-ink) 6%, var(--color-surface));
  --color-hover-strong: color-mix(in oklch, var(--color-ink) 11%, var(--color-surface));
  --color-on-action-hover: color-mix(in oklch, var(--color-accent-ink) 12%, var(--color-action));
  --color-raised: var(--color-surface);
  --font-brand: 'Figtree', sans-serif;
  --font-body: 'Inter', sans-serif;
  --font-display: 'Inter', sans-serif;
  --font-code: 'Inter', sans-serif;
  --spacing-2xs: 4px;
  --spacing-xs: 8px;
  --spacing-sm: 12px;
  --spacing-md: 16px;
  --spacing-compact: 20px;
  --spacing-lg: 24px;
  --spacing-comfortable: 28px;
  --spacing-xl: 32px;
  --spacing-inset: 36px;
  --spacing-section: 40px;
  --spacing-control: 44px;
  --spacing-2xl: 48px;
  --spacing-panel: 56px;
  --spacing-3xl: 64px;
  --spacing-page: 72px;
  --spacing-wide: 80px;
  --text-xs: 0.8125rem;
  --text-sm: 0.875rem;
  --text-base: 1rem;
  --text-md: 1.125rem;
  --text-lg: 1.25rem;
  --text-xl: 1.75rem;
  --text-title: clamp(1.75rem, 1.4rem + 1.4vw, 2.25rem);
  --text-display: clamp(2rem, 1.4rem + 2.2vw, 3rem);
  --track-display: -0.035em;
  --track-heading: -0.022em;
  --radius-sm: 8px;
  --radius-md: 12px;
  --radius-control: 22px;
  --radius-lg: 20px;
  --radius-xl: 28px;
  --radius-poster: 12px;
  --radius-round: 100px;
  --rule-hair: 1px;
  --ease-out: cubic-bezier(0.22, 1, 0.36, 1);
  --ease-sheet: cubic-bezier(0.32, 0.72, 0, 1);
  --ease-in: cubic-bezier(0.7, 0, 0.84, 1);
  --ease-in-out: cubic-bezier(0.65, 0, 0.35, 1);
  --dur-short: 140ms;
  --dur-hover: 200ms;
  --dur-medium: 240ms;
  --dur-press: 120ms;
  --dur-release: 320ms;
  --dur-view: 380ms;
  --dur-results: 280ms;
  --dur-layout: 420ms;
  --dur-sheet: 460ms;
  --dur-sheet-exit: 280ms;
  --shadow-raised: 0 1px 2px var(--color-shadow), 0 12px 28px -12px var(--color-shadow);
  --shadow-float: 0 0 0 1px var(--color-ring), 0 16px 48px -12px var(--color-shadow);
  --shadow-dialog: 0 0 0 1px var(--color-ring), 0 32px 96px -24px oklch(0% 0 0 / 0.4);
  --z-dropdown: 40;
  --color-paper: oklch(14.5% 0.003 265);
  --color-surface: oklch(19.5% 0.004 265);
  --color-paper-2: oklch(24% 0.005 265);
  --color-ink: oklch(96% 0.002 265);
  --color-text-secondary: oklch(72% 0.006 250);
  --color-rule: oklch(29% 0.005 265);
  --color-rule-strong: oklch(54% 0.006 250);
  --color-action: oklch(96% 0.002 265);
  --color-accent-hover: oklch(83% 0.003 250);
  --color-accent-ink: oklch(21% 0.004 250);
  --color-accent-wash: oklch(26% 0.005 265);
  --color-focus: oklch(73% 0.14 255);
  --color-green: oklch(78% 0.1 155);
  --color-green-wash: oklch(28% 0.03 155);
  --color-amber: oklch(81% 0.1 80);
  --color-amber-wash: oklch(29% 0.025 80);
  --color-danger: oklch(77% 0.13 25);
  --color-danger-wash: oklch(28% 0.035 25);
  --color-overlay: oklch(5% 0.003 265 / 0.64);
  --color-shadow: oklch(5% 0.002 265 / 0.5);
  --color-glass: oklch(14.5% 0.003 265 / 0.84);
  --color-ring: oklch(100% 0 0 / 0.1);
  --color-raised: oklch(33% 0.006 265);
}
```

### DTCG tokens.json

Light defaults; dark values remain in the CSS export.

```json
{
  "color": {
    "paper": {
      "$type": "color",
      "$value": "oklch(14.5% 0.003 265)"
    },
    "surface": {
      "$type": "color",
      "$value": "oklch(19.5% 0.004 265)"
    },
    "paper-2": {
      "$type": "color",
      "$value": "oklch(24% 0.005 265)"
    },
    "ink": {
      "$type": "color",
      "$value": "oklch(96% 0.002 265)"
    },
    "text-secondary": {
      "$type": "color",
      "$value": "oklch(72% 0.006 250)"
    },
    "muted": {
      "$type": "color",
      "$value": "oklch(72% 0.006 250)"
    },
    "rule": {
      "$type": "color",
      "$value": "oklch(29% 0.005 265)"
    },
    "rule-strong": {
      "$type": "color",
      "$value": "oklch(54% 0.006 250)"
    },
    "action": {
      "$type": "color",
      "$value": "oklch(96% 0.002 265)"
    },
    "accent": {
      "$type": "color",
      "$value": "oklch(96% 0.002 265)"
    },
    "accent-hover": {
      "$type": "color",
      "$value": "oklch(83% 0.003 250)"
    },
    "accent-wash": {
      "$type": "color",
      "$value": "oklch(26% 0.005 265)"
    },
    "accent-ink": {
      "$type": "color",
      "$value": "oklch(21% 0.004 250)"
    },
    "focus": {
      "$type": "color",
      "$value": "oklch(73% 0.14 255)"
    },
    "green": {
      "$type": "color",
      "$value": "oklch(78% 0.1 155)"
    },
    "green-wash": {
      "$type": "color",
      "$value": "oklch(28% 0.03 155)"
    },
    "amber": {
      "$type": "color",
      "$value": "oklch(81% 0.1 80)"
    },
    "amber-wash": {
      "$type": "color",
      "$value": "oklch(29% 0.025 80)"
    },
    "danger": {
      "$type": "color",
      "$value": "oklch(77% 0.13 25)"
    },
    "danger-wash": {
      "$type": "color",
      "$value": "oklch(28% 0.035 25)"
    },
    "overlay": {
      "$type": "color",
      "$value": "oklch(5% 0.003 265 / 0.64)"
    },
    "shadow": {
      "$type": "color",
      "$value": "oklch(5% 0.002 265 / 0.5)"
    },
    "glass": {
      "$type": "color",
      "$value": "oklch(14.5% 0.003 265 / 0.84)"
    },
    "ring": {
      "$type": "color",
      "$value": "oklch(100% 0 0 / 0.1)"
    },
    "on-dark": {
      "$type": "color",
      "$value": "oklch(100% 0 0)"
    },
    "on-dark-muted": {
      "$type": "color",
      "$value": "oklch(85% 0 0)"
    },
    "artwork-scrim": {
      "$type": "color",
      "$value": "oklch(14% 0 0 / 0.8)"
    },
    "artwork-veil": {
      "$type": "color",
      "$value": "oklch(14% 0 0 / 0.5)"
    },
    "artwork-surface": {
      "$type": "color",
      "$value": "oklch(100% 0 0 / 0.96)"
    },
    "artwork-ink": {
      "$type": "color",
      "$value": "oklch(21% 0 0)"
    },
    "clear": {
      "$type": "color",
      "$value": "oklch(0% 0 0 / 0)"
    },
    "hover": {
      "$type": "color",
      "$value": "color-mix(in oklch, var(--color-ink) 6%, var(--color-surface))"
    },
    "hover-strong": {
      "$type": "color",
      "$value": "color-mix(in oklch, var(--color-ink) 11%, var(--color-surface))"
    },
    "on-action-hover": {
      "$type": "color",
      "$value": "color-mix(in oklch, var(--color-accent-ink) 12%, var(--color-action))"
    },
    "raised": {
      "$type": "color",
      "$value": "oklch(33% 0.006 265)"
    }
  },
  "font": {
    "brand": {
      "$type": "fontFamily",
      "$value": "'Figtree', sans-serif"
    },
    "body": {
      "$type": "fontFamily",
      "$value": "'Inter', sans-serif"
    },
    "display": {
      "$type": "fontFamily",
      "$value": "'Inter', sans-serif"
    },
    "code": {
      "$type": "fontFamily",
      "$value": "'Inter', sans-serif"
    }
  },
  "space": {
    "2xs": {
      "$type": "dimension",
      "$value": "4px"
    },
    "xs": {
      "$type": "dimension",
      "$value": "8px"
    },
    "sm": {
      "$type": "dimension",
      "$value": "12px"
    },
    "md": {
      "$type": "dimension",
      "$value": "16px"
    },
    "compact": {
      "$type": "dimension",
      "$value": "20px"
    },
    "lg": {
      "$type": "dimension",
      "$value": "24px"
    },
    "comfortable": {
      "$type": "dimension",
      "$value": "28px"
    },
    "xl": {
      "$type": "dimension",
      "$value": "32px"
    },
    "inset": {
      "$type": "dimension",
      "$value": "36px"
    },
    "section": {
      "$type": "dimension",
      "$value": "40px"
    },
    "control": {
      "$type": "dimension",
      "$value": "44px"
    },
    "2xl": {
      "$type": "dimension",
      "$value": "48px"
    },
    "panel": {
      "$type": "dimension",
      "$value": "56px"
    },
    "3xl": {
      "$type": "dimension",
      "$value": "64px"
    },
    "page": {
      "$type": "dimension",
      "$value": "72px"
    },
    "wide": {
      "$type": "dimension",
      "$value": "80px"
    }
  },
  "text": {
    "xs": {
      "$type": "dimension",
      "$value": "0.8125rem"
    },
    "sm": {
      "$type": "dimension",
      "$value": "0.875rem"
    },
    "base": {
      "$type": "dimension",
      "$value": "1rem"
    },
    "md": {
      "$type": "dimension",
      "$value": "1.125rem"
    },
    "lg": {
      "$type": "dimension",
      "$value": "1.25rem"
    },
    "xl": {
      "$type": "dimension",
      "$value": "1.75rem"
    },
    "title": {
      "$type": "dimension",
      "$value": "clamp(1.75rem, 1.4rem + 1.4vw, 2.25rem)"
    },
    "display": {
      "$type": "dimension",
      "$value": "clamp(2rem, 1.4rem + 2.2vw, 3rem)"
    }
  },
  "track": {
    "display": {
      "$type": "dimension",
      "$value": "-0.035em"
    },
    "heading": {
      "$type": "dimension",
      "$value": "-0.022em"
    }
  },
  "radius": {
    "sm": {
      "$type": "dimension",
      "$value": "8px"
    },
    "md": {
      "$type": "dimension",
      "$value": "12px"
    },
    "control": {
      "$type": "dimension",
      "$value": "22px"
    },
    "lg": {
      "$type": "dimension",
      "$value": "20px"
    },
    "xl": {
      "$type": "dimension",
      "$value": "28px"
    },
    "poster": {
      "$type": "dimension",
      "$value": "12px"
    },
    "round": {
      "$type": "dimension",
      "$value": "100px"
    }
  },
  "rule": {
    "hair": {
      "$type": "dimension",
      "$value": "1px"
    }
  },
  "ease": {
    "out": {
      "$type": "string",
      "$value": "cubic-bezier(0.22, 1, 0.36, 1)"
    },
    "sheet": {
      "$type": "string",
      "$value": "cubic-bezier(0.32, 0.72, 0, 1)"
    },
    "in": {
      "$type": "string",
      "$value": "cubic-bezier(0.7, 0, 0.84, 1)"
    },
    "in-out": {
      "$type": "string",
      "$value": "cubic-bezier(0.65, 0, 0.35, 1)"
    }
  },
  "dur": {
    "short": {
      "$type": "duration",
      "$value": "140ms"
    },
    "hover": {
      "$type": "duration",
      "$value": "200ms"
    },
    "medium": {
      "$type": "duration",
      "$value": "240ms"
    },
    "press": {
      "$type": "duration",
      "$value": "120ms"
    },
    "release": {
      "$type": "duration",
      "$value": "320ms"
    },
    "view": {
      "$type": "duration",
      "$value": "380ms"
    },
    "results": {
      "$type": "duration",
      "$value": "280ms"
    },
    "layout": {
      "$type": "duration",
      "$value": "420ms"
    },
    "sheet": {
      "$type": "duration",
      "$value": "460ms"
    },
    "sheet-exit": {
      "$type": "duration",
      "$value": "280ms"
    }
  },
  "shadow": {
    "raised": {
      "$type": "string",
      "$value": "0 1px 2px var(--color-shadow), 0 12px 28px -12px var(--color-shadow)"
    },
    "float": {
      "$type": "string",
      "$value": "0 0 0 1px var(--color-ring), 0 16px 48px -12px var(--color-shadow)"
    },
    "dialog": {
      "$type": "string",
      "$value": "0 0 0 1px var(--color-ring), 0 32px 96px -24px oklch(0% 0 0 / 0.4)"
    }
  },
  "z": {
    "dropdown": {
      "$type": "string",
      "$value": "40"
    }
  }
}
```

### shadcn/ui aliases

Use with the root tokens above.

```css
:root {
  --background: var(--color-paper);
  --foreground: var(--color-ink);
  --card: var(--color-surface);
  --card-foreground: var(--color-ink);
  --primary: var(--color-action);
  --primary-foreground: var(--color-accent-ink);
  --secondary: var(--color-paper-2);
  --secondary-foreground: var(--color-ink);
  --muted: var(--color-paper-2);
  --muted-foreground: var(--color-text-secondary);
  --destructive: var(--color-danger);
  --border: var(--color-rule);
  --ring: var(--color-focus);
}
```

The A-List tagline is “Cinema at Home”, used on authentication screens and the library footer.

## Shared terminology and inline search

The library's “This week” summary initially shows three saved films releasing in the
next seven days, with today included in the US release timezone. When more films qualify,
“Show all N releases” expands the complete week, and “Show fewer releases” restores the
preview. Desktop adds rows; phones keep a horizontally scrollable list. No database cap
silently hides additional films. It comes from the
full private library, independent of the visible page and filter, and respects
the unconfirmed-date preference. Compact date blocks lead to film details. Fine-pointer
hover gives each row a stronger neutral surface, lifts its artwork 2px and nudges its
arrow. Gaps separate the items, without divider lines beside hover highlights; reduced motion keeps the surface feedback without movement. Empty weeks say so
and retain the next known release when available.

Collection view and selection actions sit beside the collection heading. Below 640px,
filtering uses a menu alongside sorting, exposing every filter without a
horizontal strip; larger screens keep the animated filter tabs. Both presentations
share the same query state. Filter and sort open the header menu's surface, rows and
motion (`components/choice-control.tsx`), with a check on the current choice; the site
uses no native drop-down lists. A tap outside only closes the menu, and never opens the
film beneath it. Grid/list controls have 44px targets for every input type.
Mobile
intro and toolbar spacing is tighter so artwork appears earlier in the viewport.

### Release wording on cards

A card in the grid answers one question, "when can I watch this?" (`lib/card-release.ts`):

- **Available:** `Available Now`.
- **Upcoming:** the date, with a countdown in the last two weeks (`Dec 29 In 3 Days`), or `Tomorrow`.
- **Unconfirmed:** the date with an amber `Unconfirmed`, and never a countdown.

List rows and hover previews add where, and since when: `Hulu · Since Jan 20`. Streaming comes before a rental, whichever is newer. A film to rent or buy names no service, unless it reaches one later: `Netflix Jan 1`. This Week's cards name no service either.

List rows, previews, search results, Next on Your Horizon and Dates Changed name a streaming service or subscription, or nothing (`streamingService`). They never say Digital, PVOD or "rent or buy"; film details do. Your Library's grid also leaves out the year, which Discover's grid keeps. Cards have no coloured dots: words carry the certainty, and the note under the films explains them.

Use **Available**, **Coming Soon**, and **TBA** for release timing throughout the app. **Unconfirmed** is a certainty qualifier, replacing the ambiguous “Reported” label; it must never imply a verified release or availability. Storage/API confidence values stay unchanged. A film with no home date shows its US theatre date when a source lists one: `In Theatres Dec 25`, `In Theatres Since Nov 6`, or `Opened in Theatres Mar 20` after 60 days. A bold **TBA** always stays visible on the line below, in ink. `Est` follows it, with the time smaller and muted (`TBA · Est Mid Jan – Early Feb`). It is a guess from the usual 18–46 day gap: parts of months (early, mid, late), never an exact day, narrowing as days pass, and removed once that window passes. Neither value may enter releases, filters, counts, sorting or the calendar. They never use amber, which belongs to unconfirmed home dates. Calendar titles use `[Unconfirmed]` and preserve their existing event identities and 1pm GMT alarms.

The bar contains a real search field between the text wordmark and calendar/account controls. Results open in an anchored, non-modal panel; typing stays focused in the field, arrow keys navigate, Enter opens, Escape dismisses, and Cmd/Ctrl+K focuses search. Each result has the same add/remove button as a poster. Saving or removing there keeps the panel, query and list order in place, so several films can be added in a row; on a fine pointer the query is selected afterwards, so typing starts the next search. Cmd/Ctrl+Enter saves or removes the highlighted (or first) film. Right Arrow at the end of the text moves to its save button, where Up/Down change film and Enter saves; Left Arrow returns to the film. The results are a grid because a listbox option cannot contain a button. Messages about a save sit above the on-screen keyboard and leave the results open. Search state belongs to the header, so typing does not rerender the film collection. The panel uses restrained opacity/position feedback and respects reduced motion.

Search focus never changes navbar geometry. Calendar/account controls remain visible on narrow screens, the desktop shortcut/clear slot has a fixed width, and phone clear/close controls live in the results panel. The input retains the same position and width when focused, typed into, cleared, or dismissed.

Posters appear once decoded, even before the app has started: a small script in the
page head reveals server-rendered artwork. Failed posters keep their placeholder.

On touch, pressing artwork never reveals the mouse-only View Film cue. Home Releases stacks
the provider, date, certainty and source-check information in one reading column.
Film sheets expose a 44px drag-handle target for swipe-down dismissal. Native
modality, title focus, focus return, and explicit close controls remain available;
scrolling the details content does not start a drag. Reduced motion keeps direct
finger tracking and uses a brief settle without a momentum animation.

Mobile sheets share a swipe-down handle and a browser-history entry. Back closes
an active sheet before navigating the collection; handoffs replace that entry.
Busy irreversible account actions retain their dismissal guard. Film Save/Remove,
Downloaded and Watched actions live beside Done in the phone footer, with a single
accessible set of controls for each viewport. There and in the phone selection bar, icons
sit over one-word labels so every action keeps one line and one height; full names remain
available to assistive technology. Below 384px, shelf counts sit under their labels. Select keeps a visible phone label and a live
selection count. Search results fit the visual viewport with the keyboard open;
pointer-opened details return focus to a non-input control to avoid reopening it.

A-List can be installed from the browser's home-screen/install action. A separate
public offline shell reads a minimal IndexedDB snapshot of the whole authenticated
library: titles, years, watch state and release dates. It labels the copy read-only
and shows when it was last confirmed against the library. The worker caches only that public shell and its
assets, never authenticated HTML, API responses or calendar feeds. The snapshot
excludes email, auth tokens and calendar links. Logout, account deletion, session
loss and account changes clear it. Owner/epoch checks reject late writes after a
clear, including from another tab. Account settings provides installation help,
a link to offline reading and a remove-copy control. Storage failures do not block
normal online browsing. Browser keyboard and touch feel still require hardware.

Pointer theme changes interpolate the visible surfaces, text, borders and native
backdrop together over the shared 240ms medium duration and ease-out curve. Live
paint keeps native-dialog hit targets available throughout. Poster pixels and
geometry stay fixed. Reversals read the currently rendered colors before replacing
the running animations; selection and persistence update immediately. Keyboard
changes, reduced motion, initial paint, hidden tabs and browsers without Web
Animations switch immediately. System and cross-tab changes follow the same rule
when visible. Enabling reduced motion settles on the committed palette. Only
visible elements animate, with no per-frame React updates or theme-variable writes.

The bar stays pinned to the top of the viewport while the collection scrolls
beneath its translucent, blurred surface. Its bottom hairline appears only once the
page has scrolled. Anchored and focused content clears it through root scroll
padding. Focus in search rings the whole field. The glass belongs to the bar and to
the tabs separately, because a blurred ancestor would trap the floating tabs. Those
tabs step aside while search is open or films are selected, messages sit above them,
and the page ends with enough space for the footer to clear them.

Opening a dialog must restyle the page only once. `components/dialog.css` cancels a
page-wide `pointer-events` switch made by the sheet library, and page-level `:has()`
rules must not depend on focus.

In Your Library every film is saved, so on hover-capable pointers the grid's
saved badge waits for hover or keyboard focus; touch, list view and Discover keep
it visible. From 900px, list rows read as a table: title and year on the left,
release date, status and platform in a second column. Disclosures (Setup Help,
Date Changes) are plain labelled rows with a trailing indicator and no native
marker. The drag handle belongs to phone sheets only. Error and not-found pages
use one centred column without the sign-in artwork track.

Shelf changes carry the same ten-second Undo as removal, and Select offers the same
shelf actions as film details beside Remove. Undo returns the original downloaded and
watched dates. Selected posters use one ink outline; the focus colour means focus only.
Feedback sits above the selection bar while films are selected. Undo sits behind the modal film details, so its
time starts once they close; a failed Undo stays available for the films it missed.

Search matches loaded library and Discover films at once. A quick lookup then adds up
to eight from the whole library and all of Discover, before outside sources answer. An
exact title leads, then your own films, and results already on screen keep their
place when the complete response arrives. "Searching…" stays until it does. Accents, punctuation and word breaks are ignored
for finding films only; they never decide identity.

Upcoming films state how soon they arrive ("Coming Soon · in 5 days") in details and
in the next-release summary, beside the full date. Past dates and dates more than a
year away show no countdown. The phone footer pairs Remove with a bin icon; the save
check is reserved for confirming a save.
