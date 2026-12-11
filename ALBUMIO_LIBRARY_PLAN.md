# Albumio "Reading Room" redesign plan

Written 2026-12-11. This plan has not been implemented yet. It follows the Grove restyle (2026-11-27).

## 1. Goal

Albumio should feel like a warm, old public library that has been well looked after. It should also be easier to use on a phone, better organized, and gently animated. The Grove palette stays exactly as it is. What changes is the *material*: paper, card stock, ink, brass, cloth spines. What also changes is how pages are put together.

The rules that still apply:

- All color comes from `tokens` or `var(--color-*)`, so dark mode keeps working.
- Text keeps AA contrast.
- No glow, no gradient text, no glass panels.
- Workspace titles use Inter 600. Fraunces is only for display headings.
- Every animation follows `prefers-reduced-motion`.
- No new runtime dependencies. Motion uses CSS and the browser's View Transitions API.
- Routes, the API and Redux stay as they are.

## 2. What is wrong today

| Area | Problem | Where |
| --- | --- | --- |
| Identity | It is a clean editorial site, but nothing says *library*. The 3D shelf is the only library-like part, and it sits deep inside the app. | `MainPage`, `Album`, `Events` |
| Mobile nav | Every destination is behind a hamburger. Signed-in users switch between Library, Events, Books and Map all the time. | `TopBar/TopBar.js` |
| Page structure | Each page builds its own header, empty state and loading state with different markup and CSS. | `Album`, `EventAlbums`, `Bookshelf`, `BookMap` |
| Library on mobile | The collections sidebar becomes a drawer you have to discover, and the selection bar competes with the content. | `Album/Album.js`, `Album.css` |
| Breakpoints | The CSS mixes 600, 768, 900, 1024, 1100 and 1280 px with no system. | all `*.css` |
| Motion | Only 5 keyframes and `Reveal` fade-ups. Route changes are instant cuts, and saving gives no feedback. | `index.css`, `Reveal.js` |
| Dialogs | `fullScreen` on xs is applied in some dialogs and not others, because some use `useMediaQuery` and some do not. | `Login`, `Events/*`, `Books/*Dialog` |

## 3. The design language

Every motif below is CSS, an inline SVG, or a token. None is an image file.

1. **Paper grain.** Body text sits on a faint grain made from an SVG `feTurbulence` data URI. It is a new `--paper-grain` variable with about 4% opacity on light pages and about 3% on dark ones. It goes on `body` and on card surfaces, never on photos.
2. **Catalog cards.** Collections, saved slideshows and event albums look like index cards:
   - a punched hole at the bottom center,
   - a thin ruled line under the title,
   - the count set in a typewriter monospace (see 5).
   They replace the current flat rows and pills.
3. **Bookplates.** Empty states, the sign-in prompt and the account menu header use one "Ex Libris" frame: a double rule, corner ornaments and a serif italic line. One `Bookplate` component replaces the ad-hoc `library-state`, `book-state` and `HostSignInPrompt` boxes.
4. **Date stamps.** Upload dates and event dates are shown as a rotated (−2°), ink-colored, rounded-rectangle due-date stamp. It is used only in metadata, never on buttons.
5. **Typewriter labels.** Add exactly one font, **Courier Prime**, used only for small catalog metadata: counts, dates, call numbers such as `COLL · 014`. It never appears in headings or body text. Load it the same way as Inter and Fraunces in `public/index.html`.
6. **Ribbon bookmark.** The active nav item and the active sidebar collection get a small cloth ribbon (a CSS `clip-path` notch, in `--color-accent`) instead of the apricot pill. The apricot `highlight` stays for selection.
7. **Brass label holders.** Section headings inside workspaces sit in a thin frame drawn with a border and two "screw" dots. Use them sparingly, on page headers only.
8. **Spines.** Event albums and photo books share a spine treatment: cloth texture, gilt title and tilt on hover. The 2D shelf fallback looks like the 3D shelf.

Typography stays as it is: Fraunces for display with italic `.serif-em`, Inter for UI, plus Courier Prime for metadata only. Small caps (`font-variant: small-caps`) are used for eyebrows instead of the dot-plus-text eyebrow.

## 4. Structure and organization

### Shared building blocks (`components/common/`)

- `PageHeader`: eyebrow (small caps), title, a count in Courier, a right-aligned action slot, and an optional search field. Used by Library, Events, Shelf and Map, so every workspace page starts the same way.
- `Bookplate`: the empty, sign-in and error state. It takes `title`, `children` and `action`.
- `CatalogCard`: the index card surface. It is selectable, uses the ribbon when active and shows the hole-punch detail.
- `useStamp()`: one app-wide Snackbar (MUI `Snackbar`, already installed) styled as an ink stamp ("Saved", "Added to shelf"). It replaces ad-hoc success messages.

### Breakpoints

Use only MUI's breakpoints in CSS and `sx`: `sm 600`, `md 900`, `lg 1200`. Replace the 768, 1024, 1100 and 1280 queries. Add `--space-page: clamp(16px, 4vw, 48px)` for horizontal page padding everywhere.

### Navigation

- **Desktop:** keep the floating pill header. Mark the active link with the ribbon, and group the links as *Reading room* (Library, Events) and *Stacks* (Books, Map).
- **Mobile, signed in:** add a bottom **library card tab bar** with Library, Events, Books, Map and Account, each 56 px tall with a `env(safe-area-inset-bottom)` pad. It looks like the tabs of a card-catalog drawer, and the active tab is raised. The hamburger keeps only About, the theme, the screen controls and sign out.
- **Mobile, guest:** keep the current header with Sign in visible. There is no tab bar.

### Library (`/album_display`)

- **≥ md:** the sidebar becomes a "card catalog drawer": a stack of `CatalogCard`s with the ribbon on the active one.
- **< md:** collections become a horizontally scrolling row of catalog tabs under `PageHeader`, with snap scrolling. Saved slideshows move into a bottom sheet (a MUI `Drawer` with `anchor="bottom"`) opened from the header.
- Upload becomes a FAB in the thumb zone on mobile, styled as a round brass button. On desktop it stays in the header.
- The selection bar docks above the tab bar on mobile, and uses `position: sticky` at the bottom of the main column on desktop.
- Grid columns: `repeat(auto-fill, minmax(clamp(140px, 28vw, 220px), 1fr))`, which gives 2 columns on a phone and is fluid above that.

### Dialogs

There is one rule, set in the theme: every dialog is full-screen below `sm`, with a sticky action footer.

1. Give the shared dialogs a `fullScreen` prop driven by one `useMediaQuery` in a tiny `useCompact()` hook.
2. Delete the per-file copies of that query.

Dialogs are styled like a card pulled from the catalog, with the hole punch at the top.

## 5. Motion

Each animation has one job. Durations are 150–350 ms with `cubic-bezier(.2,.7,.2,1)` easing, kept in `--ease-paper` and `--dur-*` variables.

| Moment | Motion | How |
| --- | --- | --- |
| Route change | Page "turns": a slight slide and fade, with the old page tilting −1° away | View Transitions API through a small `navigate` wrapper. Browsers without it just cut. |
| Grid and shelf load | Cards "file in" with a stagger of 30 ms each, capped at 12 | Extend `Reveal` with a CSS `--i` index |
| Hover on a catalog card or photo | Lifts 3 px and tilts 0.5° as if pulled from the drawer; the shadow deepens | CSS `transform`, only under `@media (hover: hover)` |
| Spine hover (2D shelf, events) | The spine tips out by about 4° | CSS |
| Save or create | The stamp thunks in: scale 1.3 → 1 and rotate −6° → −2°, then fades | `useStamp` keyframe |
| Active nav change | The ribbon drops down from the top | CSS keyframe on the active state |
| Skeletons | The shimmer becomes a slow "page leafing" sweep in the grain color | Replace `photo-card-shimmer` |
| Bottom sheet or drawer | Slides out like a catalog drawer, with a slight overshoot | MUI `Drawer` `transitionDuration` + easing |

When reduced motion is on, all of the above becomes instant. The global rule in `index.css` already covers this. The View Transitions wrapper also checks the media query.

## 6. Homepage

Keep the sections that already exist. Restyle them; do not rebuild them.

- **Hero:** the filmstrip becomes photos tucked into a "reading table" layout, with slight rotations, a paper-clip SVG on one print and a date stamp on another. The headline stays in Fraunces.
- **How it works:** the bento steps become three catalog cards with Courier numbers `No. 1`, `No. 2`, `No. 3`.
- **Event split:** a guest-book page with ruled lines, the points written on the rules, and a QR code as a "library card" stub.
- **Closing CTA band:** a cloth book cover, with a texture over `--color-band-*` and a gilt rule.
- Recapture the screenshots in `public/images/walkthrough/` after the restyle, as the earlier redesign memory notes.

## 7. Rollout

The work goes in focused, chunked commits with the user as sole author. Each step is shippable on its own.

1. **Foundation:**
   - grain, motion and space variables in `index.css`,
   - the Courier Prime font,
   - breakpoint cleanup,
   - the `useCompact` dialog rule.
2. **Shared components:** `PageHeader`, `Bookplate`, `CatalogCard`, `useStamp`, plus Jest render tests for each.
3. **Navigation:** the ribbon active state, the mobile tab bar and the slimmer hamburger. Update `App.test.js` nav assertions.
4. **Library:** the catalog drawer sidebar, the mobile catalog tabs and bottom sheet, the FAB, the selection-bar docking and the fluid grid.
5. **Events, Shelf and Map:** move them to `PageHeader`, `Bookplate` and the spine treatment.
6. **Motion pass:** route page-turn, file-in stagger, stamp and drawer easing.
7. **Homepage restyle** and walkthrough screenshot recapture.
8. **Dialog pass:** apply the catalog-card styling to the shared dialogs.

## 8. Verification for each step

- `npm test` passes.
- Playwright Chromium and WebKit (per the earlier browser-check notes), at **375×812, 768×1024 and 1280×800**, in light and dark, with screenshots. Check:
  - nothing overflows horizontally,
  - the tab bar does not cover content or the selection bar,
  - touch targets are ≥ 44 px,
  - focus rings are visible.
- Run once with reduced motion emulated. Nothing should animate and nothing should stay hidden.
- Contrast: Courier metadata on paper, and the stamp ink on both schemes, must reach ≥ 4.5:1.
- Spot-check the map: OSM tiles still load (the referrer note still applies).

## 9. Out of scope

- palette changes,
- a new animation library (framer-motion etc.),
- sound effects,
- a skeuomorphic page-curl in the 2D UI (the 3D book reader already does this),
- a redesign of the editor (`EditImage`) internals,
- a redesign of the slideshow and viewer, which stay dark and photo-first.
