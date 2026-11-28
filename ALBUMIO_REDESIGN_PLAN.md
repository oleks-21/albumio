# Albumio layout and experience redesign — implementation brief for Opus 5.5

Reviewed October 6, 2026. This is an implementation plan, not an implemented redesign.

## 1. Objective and scope

Turn Albumio into a polished personal photo gallery: easy to enter, easy to browse, and memorable when displaying photos. Prioritize `/` and `/album_display`; update the preview, uploader, saved selections, and editor/slideshow surfaces needed for a coherent experience.

Keep React, MUI, Redux, React Router, existing routes, and existing API contracts. Do not migrate frameworks or add a UI kit. Preserve existing upload, collection filtering, saved preset, rename, collection update, editing, and slideshow behavior. Deploying is a separate task. Use test fixtures for development and validation; do not modify the supplied review account's photos or saved selections.

## 2. Review findings and limits

The live homepage and authenticated library were reviewed at desktop width and the homepage at a narrow mobile width. Login succeeded; the account contained 11 photo entries and four collections. The collection panel, image preview, and editor entry were inspected without saving changes. The slideshow implementation was reviewed in source. A full navigation to the protected URL subsequently returned to the homepage, indicating the deployed session did not survive that reload.

Live behavior differs from the checkout: deployed navigation buttons lacked accessible names, and its account menu remained above the login dialog. Local `TopBar.js` already labels icon controls and closes that menu before opening authentication; `Login.js` already uses a proper dialog/form with validation; `Album.js` has keyboard preview support and loading/error/empty states; the store already restores a client login flag. Preserve these improvements instead of recreating the deployed version.

Photo metadata loaded, but library images and the preview remained blank during inspection, with inspected image elements reporting `complete: false` and zero natural dimensions. This does not establish a CDN or application defect. Separate pending image requests, broken URLs, connectivity, and browser conditions during implementation. Provide bounded loading and explicit failure UI either way.

| Finding | User impact | Source to change |
| --- | --- | --- |
| Text-only opening with no hero action | Visitors cannot immediately try the product or see its output | `MainPage/MainPage.js`, `.css` |
| Four autoplay carousels with unrelated third-party imagery | Generic identity, visual distraction, fragile assets | `MainPage/MainPage.js` |
| Desktop navigation hidden in a hamburger; mobile authentication hidden in an overflow menu | Important destinations take extra effort to discover | `TopBar/TopBar.js` |
| Upload/filter/preset tabs precede the photos; no library heading/search/count | The workspace feels like a form rather than a photo library | `Album/Album.js` |
| Large reserved control area and isolated slideshow button | Photos begin too far down the page | `Album/Album.css` |
| Thumbnail cards all have a red delete cross | Destructive actions visually dominate browsing and can be triggered accidentally | `Album/Album.js` |
| One-column mobile gallery, fixed 20em panels, competing `!important` dimensions | Low density and awkward scaling | `Album/Album.css`, `FileSelect/FileSelect.js` |
| Random pastel collection colors and filename-only preset selection | Inconsistent selection cues and difficult visual curation | `CollectionDisplay`, `Preset` |
| Small preview with 10–12px controls and no explicit close button | The image is secondary; changes lack clear feedback | `Preview/Preview.js`, `.css` |
| Editor assigns roughly half the width to tools and puts fields/save far below | Editing interrupts the photo-focused workflow | `EditImage/EditImage.js` |
| Global carousel/MUI selectors in album CSS | Styling one route can alter another | `Album/Album.css`, `Slideshow/Slideshow.css` |
| Gradient headings, indigo glow, and dark template styling throughout | Brand resembles a general software template | `theme.js`, common headings, page CSS |

Source paths above are relative to `client/src/components/` except `theme.js`, which is in `client/src/`.

## 3. Inspiration and original direction

Use patterns, not copied layouts, assets, or brand identity:

- [Pixieset Client Gallery](https://pixieset.com/client-gallery/): photographic covers, clear hierarchy, restrained supporting text, and visible entry actions. Apply this to the homepage and collection covers.
- [Pixieset dashboard redesign](https://blog.pixieset.com/blog/client-gallery-dashboard/): contextual selection actions, immersive lightboxes, and uploads that do not monopolize the workspace. Apply these interaction patterns to browsing, upload, and saved selections. Albumio does not need Pixieset's commerce or client-management features.
- [SmugMug photography websites](https://www.smugmug.com/features/photo-sharing/photography-website-builder): an identifiable gallery presentation with organization supporting the photographs. Apply a consistent visual identity across marketing, collections, and display.
- [Adobe Lightroom library workflow](https://helpx.adobe.com/lightroom-classic/desktop/help/library-module-basic-workflow.html): a clear division between library overview, individual image inspection, and editing. Apply that division without importing the complexity of a professional desktop editor.

Recommended direction: **The Memory Gallery**. Warm paper backgrounds for marketing and organization; charcoal for full-image viewing; deep teal actions; small photographic framing details. Album-cover compositions and a simple original overlapping-frame mark provide the signature. Use the brand spelling **Albumio** consistently. Avoid glowing purple backgrounds, animated gradient text, glass panels, and decorative dashboard statistics.

Proposed semantic tokens, centralized in `theme.js` and matching CSS custom properties:

| Role | Value / rule |
| --- | --- |
| Page / surface / subtle surface | `#F6F4EF` / `#FFFFFF` / `#ECE9E2` |
| Primary / secondary text | `#202723` / `#5D665F` |
| Accent / accent hover | `#246653` / `#194B3D` |
| Selected surface | `#E5EFE9`, paired with checkmark and outline |
| Border | `#D8DDD5` |
| Viewer background / text | `#151918` / `#F6F4EF` |
| Destructive | `#B42318`, used only in explicit destructive actions |
| Typography | Existing Inter stack for UI; Georgia serif for homepage headline and occasional collection titles |
| Body / labels / buttons | 16px / 14px minimum / 14–16px |
| Spacing | 4, 8, 12, 16, 24, 32, 48, 64px |
| Radius | 8px controls, 12px cards, 16px dialogs |

Verify contrast in final use, especially secondary text, focused inputs, and disabled states. Photography supplies most of the color. One primary action per action group; secondary actions use outline or text treatments.

## 4. Target homepage `/`

Desktop layout: 72px header, centered content up to 1200px, 24–48px page gutters. Brand left; `How it works` anchor and `About` link; `Log in` and primary `Create account` right. Signed-in users get `Open library`. Brand links to `/`. On mobile retain a visible primary action and put secondary links in a labeled menu.

Hero: two columns, approximately 45% copy / 55% imagery. Headline: **“Your photos. Beautifully together.”** Supporting text: “Organize your photos into collections, make a few edits, and enjoy them as a slideshow.” Primary `Create your gallery` opens the existing registration dialog; signed-in equivalent opens the library. Secondary `See how it works` scrolls to a product walkthrough. No fake interactive demo or dead button.

Visual: a deliberate composition of one large landscape and two smaller photo frames, plus a restrained collection label. Use a coherent set of licensed, bundled sample photos. Do not reuse account photos publicly or copy competitor images. Include descriptive alternative text; decorative duplicates have empty alt text. Avoid looping hero motion.

Below hero: a short three-step walkthrough—**Add photos → Organize collections → Enjoy a slideshow**—using actual product screenshots from non-private fixtures. Then one large sample gallery composition showing the product's output. Finish with a short signup action and a modest footer containing real destinations. Remove the four autoplay stock-image carousels, repetitive paragraphs, spelling errors, and unsupported sharing/casting/combine claims. The inspected code supports draw, crop, and color adjustment; market those accurately.

Mobile: stack copy, actions, and image composition; 32–40px headline, 16px body, 16px gutters, no horizontal overflow. A clear headline, action, and meaningful photographic content should be visible within the opening screen at 390×844.

## 5. Target library `/album_display`

Desktop structure:

```text
Brand / Home / My library                                    Account menu
Collections sidebar | My library                 Play slideshow  Add photos
                    | Search photos…             Name A–Z        View mode
                    | All photos / active filters / result count
                    | Photo grid
```

Use a 232–256px sidebar at widths ≥1024px. Keep the main content fluid with 24–32px padding. Sidebar has `All photos`, collection rows with counts, and a `Saved slideshows` section. The all-photos count and collection counts come from loaded records. Do not show storage usage, capture dates, or upload dates without real data.

Default landing state is **All photos**, with photos immediately below a compact toolbar. Remove the three existing workflow tabs and permanently visible upload form. `Add photos` opens the uploader; collection selection stays available while browsing. Desktop first row should begin within roughly 260px from the viewport top at 1440×900.

Search filters loaded filenames and collection names, case-insensitively. Sort choices are `Name A–Z` and `Name Z–A`; default to A–Z. Use `localeCompare` so multilingual names work. Preserve the original server order for existing saved slideshow playback unless an explicit ordering contract is introduced. Do not invent a “recent” sort from filenames.

Collection filtering remains multi-select, with OR semantics as today. Selected collections show a checkmark, count, and an obvious `Clear filters` action. Always expose an `All photos` reset. When a saved slideshow is applied, show its name and `Exit saved slideshow`; switching collection filters clears that saved-selection context. Explain search/filter result counts with text, not color alone.

Photo grid: scoped CSS Grid, 12–16px gaps, four columns on large desktops, three on medium screens, two on phones, one only when cards would become unusably narrow. Equal 4:3 thumbnail frames using `object-fit: cover`; full image remains uncropped in preview. Provide an optional `Fit photos` view using `contain` for users who need uncropped thumbnail composition. Filenames and collection labels appear beneath the frame and truncate safely; full filename is available to assistive technology and in the viewer.

Use a real thumbnail button to open the viewer. Separate selection checkbox and overflow menu from that button; no nested interactive elements. Hover/focus can reveal secondary controls on desktop; touch controls remain discoverable. Replace the red delete cross with an overflow `Delete photo` action and a confirmation that names the photo. Do not promise Undo or Trash: the existing API performs deletion without a recovery contract.

At <1024px replace sidebar with a `Collections` button opening a drawer/sheet. At phone width stack heading/actions and toolbar as needed, preserve two-column density, and keep tap targets at least 44px. Use accessible pressed/checked states and focus indicators.

## 6. Supporting workflows

### Upload (`FileSelect`)

Use a MUI dialog, full screen on small phones. Drag/drop area plus a keyboard-accessible file chooser; folder selection is secondary and shown where supported. Require a trimmed collection name as the current UI does, offer existing collection names, and explain that it organizes the upload. Include chosen-file thumbnails, filename, size, removal before upload, and status per file.

Continue using the current per-file upload endpoint. Disable repeated submission while uploading, display honest per-file activity/completion rather than invented byte percentages, retain failed files with Retry, and report partial success. Revoke object URLs after previews are discarded. Update photos and collection counts after successful uploads without a reload. Treat format/size constraints as server-confirmed values; do not invent limits. A closed dialog must not silently lose an active upload—either keep its state in the library or prevent closing with a clear explanation.

### Saved slideshows (`Preset`)

Rename the visible concept to **Saved slideshows**; keep existing preset API names/data. The current presets save image selections, not editing effects. Replace filename-only selection dropdown with photo-grid selection mode. A contextual bar shows `N selected`, `Save slideshow`, and `Cancel selection`. This selection mode is separate from library filtering: unchecked items must remain available to select.

Saving opens a name dialog and only dismisses after confirmed API success. Refresh the saved list after save/delete; applying an existing selection updates the active filter and visible context. Confirm preset deletion. Do not add bulk photo deletion or move actions in this pass.

### Preview (`Preview`)

Replace custom fixed overlay with MUI Dialog. Desktop: large contained image area plus a ~300px details panel; phone: image first with collapsible details below. Explicit close, previous/next, image position, and `Edit photo` action. Navigation follows the current visible photo list. Escape closes, arrows navigate when not editing a field, and focus returns to the originating thumbnail.

Rename and collection inputs have visible labels, readable sizes, pending/success/error feedback. Keep their saves separate because the API has separate operations. On rename success update the canonical filename before future collection requests; do not submit the stale original name. Notify the parent to reconcile photos, collection counts, filter membership, and saved-selection state. Verify existing presets after rename; if the backend stores filenames and does not update them, track that dependency explicitly rather than silently breaking saved slideshows.

### Slideshow (`Slideshow`)

Charcoal/black image stage, `contain` sizing, compact control dock with Previous, Play/Pause, Next, position, interval, and Close. Keep existing 2–15s interval capability. Start paused and allow explicit autoplay. Disable entry for an empty result. Name the scope in the launch action/helper: all photos, current filters, or saved slideshow.

Hide controls only after pointer inactivity; restore on movement, touch, or keyboard interaction. Never hide a focused control. Space toggles playback outside input controls; arrows navigate; Escape closes. Respect reduced motion, stop timers on unmount, restore previous scroll state, and use MUI's overlay stacking rather than extreme z-index values. Fullscreen API support is optional and must be labeled separately from the viewport overlay.

### Editor (`EditImage`)

Keep canvas drawing, crop, color logic, export, and save behavior intact. Add `Back to library` and a compact header with filename and `Save changes`. Desktop image takes most available space; tools use a 280–320px panel. Mobile uses image above tool tabs/panel, with accessible sliders and readable labels. Metadata goes in a labeled details section, not giant unlabeled fields below the workspace. Keep save/CORS error feedback; add explicit image failure and missing-route-state recovery.

If image display dimensions change on resize or when tools open, recalculate overlay size and canvas coordinate mapping without resetting artwork. Do not add fake Undo/Redo, rotate, or combine tools. Confirm the current save replacement/copy behavior before changing its wording or offering save-as-copy.

## 7. Implementation order and file ownership

1. **Baseline:** inspect current branch/instructions; record local desktop/mobile screenshots with fixture data; compare live/source differences. Trace blank image behavior separately. Read existing API contracts; never copy credentials into source, fixtures, screenshots, or this brief.
2. **Foundation:** replace template-specific tokens in `client/src/theme.js` with semantic tokens; add a dark viewer theme if needed. Align `index.css`, `App.css`, and MUI baseline. Change the routed `<header>` in `App.js` to a semantic `<main>`; keep real page navigation in the header. Make fixed header height and spacer consistent at each breakpoint. Replace gradient heading styling and ensure reduced-motion handling in `common/Reveal.js` and `useScrollReveal.js`.
3. **Navigation/homepage:** edit `TopBar/TopBar.js`, `MainPage/MainPage.js`, `.css`; reuse the existing auth dialog through lifted state or explicit callbacks so hero and header open the same form. Add bundled assets under `client/public/images/` and document license/source. Scope registration/login styling to the new theme.
4. **Library shell/grid:** refactor `Album/Album.js`, `.css`, and `CollectionDisplay`. Extract small components such as `LibraryToolbar`, `CollectionSidebar`, and `PhotoCard` under the album directory. Centralize search, filters, saved selection, grid selection, and upload state in the library or a dedicated hook. Avoid a single ambiguous selection variable.
5. **Upload/saved selections:** refactor `FileSelect/FileSelect.js` and `Preset/Preset.js`; refresh collection and preset lists from successful mutations. Preserve API payloads. Fix stale MUI Grid props where touched: this project uses MUI 7, and newer components already use `size` rather than legacy `item/xs` patterns.
6. **Viewer/display:** update `Preview.js/.css` and `Slideshow.js/.css`; add mutation callbacks and accessibility behavior. Remove global `.react-multi-carousel-track` and `.MuiImageListItem-standard` overrides from album CSS; scope remaining carousel styles to slideshow.
7. **Editor continuity:** restructure `EditImage.js` presentation, populate its currently empty CSS file where appropriate, and validate canvas scaling. Keep rendering/export logic changes minimal and separately reviewed.
8. **Validation/delivery:** complete the checklist below, capture final screenshots, and report actual changes and any remaining data/backend dependencies. No production deployment in this task.

Keep new CSS selectors component-scoped. MUI `sx` handles component layout; CSS handles page-level grids and media rules. Use the central semantic tokens for both. Remove obsolete rules instead of layering additional `!important` overrides. Preserve route splitting and lazy image loading. Avoid adding another carousel, animation library, or state library.

## 8. Acceptance checks

- At 360, 390, 768, 1024, and 1440px widths, pages have no horizontal scroll, clipped actions, or overlaps. Check portrait and landscape phone slideshow views.
- Homepage displays photography, a clear product promise, and a working primary action. Logged-in users can reach the library directly. No unsupported feature promises or unlicensed hotlinks remain.
- Library defaults to All photos. Photos occupy the opening screen; upload is available in one click. Counts/search/sort/filter reset work together, including multilingual collections and long filenames.
- Verify loaded, slow, broken, and missing images. Skeletons have stable dimensions; failures resolve to a labeled placeholder with Retry. Blank indefinite tiles are unacceptable. One failed image does not prevent browsing the rest.
- Verify empty library, empty collection, no search matches, saved slideshow containing unavailable photos, API failure/retry, and a single-image slideshow.
- Upload fixtures into an isolated test account/environment: multiple files, unsupported input, duplicate submissions, partial failure, retry, and collection-list refresh. Do not perform these mutations on the review account.
- Saving/applying/deleting a saved slideshow works with confirmed response status; failures preserve user input. Cancelling selection restores browsing without silently changing filters.
- Rename and collection saves immediately update the library and subsequent requests. Confirm filename-based preset behavior. Delete runs only after explicit confirmation; API failure keeps the photo visible.
- Keyboard-only navigation covers auth, drawers, uploads, selection, preview, and slideshow. Dialogs trap focus and restore it; icon controls and sliders have names; color does not carry selection alone. Check text contrast and reduced motion.
- Editor drawing/crop locations match pointer/touch after resizing; color adjustments and export remain correct. Save failure does not falsely navigate away; direct `/edit` entry offers recovery.
- Preserve the source's session restoration and verify refresh on `/album_display`. The stored client flag is UX state, not backend authorization; do not expand it into a new authentication design in this layout task.
- Run `npm run build` from `client`. Replace the obsolete “learn react link” test in `App.test.js` with meaningful workflow checks using router/store providers and mocked requests. Cover filter/selection separation, failed saves/uploads, rename reconciliation, and modal keyboard behavior. Record actual test results rather than claiming unrun tests passed.

Deliver desktop/mobile screenshots of homepage and library, upload dialog, photo viewer, slideshow, and editor using fixture photos. Include a concise changed-file summary and any unresolved image-delivery/backend issues. The redesign is complete only when the current workflows remain functional and the opening screens visibly prioritize photography.
