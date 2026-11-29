# 3D bookshelf — plan

Prepared November 28, 2026. Planning only; no code has changed.

## 1. Goal and boundaries

A new `/shelf` screen shows the signed-in user's photo books standing on a 3D bookshelf. Picking a book takes it off the shelf and opens it. Its pages turn with a real paper curl. Each page is a free-form layout of photos and text that the user arranges themselves.

- **Shelf:** add, rename/restyle and delete books.
- **Cover:** a title styled with the shared text popup (font, size, color, weight, alignment), plus a cover color. The title also shows on the spine.
- **Pages:** add, edit and delete. On a page, add photos from the library, then move, scale and rotate them freely. Tap anywhere on a page to add a text note in the same popup.
- **Out of scope for the first release:** reordering pages, undo/redo in the page editor, sharing or casting books, books in event albums, stickers/shapes/drawing on pages, photo filters inside a book (use `/edit` first), printing/PDF export, and more than one shelf style.

## 2. Current state this builds on

| Piece | Where | Used for |
|---|---|---|
| Lazy routes in `Suspense` | `client/src/App.js` | The `/shelf` route and all 3D code load only when someone opens it |
| `ProtectedRoute` | `client/src/App.js` | Signed-in only, like `/album_display` and `/events` |
| `useLibraryImages`, `toPhoto`, `thumbUrl` | `client/src/components/Album/` | The photo picker in the page editor |
| `ConfirmDialog` | `client/src/components/common/` | Delete book, delete page, discard unsaved page edits |
| Host auth (`authenticateHost`) and the `hostOnly` route pattern | `server/auth/hostAuth.js`, `server/routes/events.js` | Book API auth by Firebase uid |
| Firestore plus `memoryFirestore` for tests | `server/db/` | Book storage and server tests |
| Feature flags in `config.js` (`eventAlbumsEnabled`) | `server/config.js` | A `booksEnabled` flag returning `feature_disabled` |
| Grove tokens as CSS vars, light/dark | `client/src/` theme | All 2D UI. Scene lighting gets a dark variant too |

The project has no 3D or canvas-layout dependencies today.

## 3. Approach

### 3.1 Libraries

| Package | Why |
|---|---|
| `three`, `@react-three/fiber` (v9, supports React 19.0–19.3) | The 3D scene, in React |
| `konva` (v10), `react-konva` (pinned `~19.0.10`: later 19.x needs React 19.2+, the app is on 19.1) | The 2D page editor. Its `Transformer` gives move, scale and rotate handles for free. The 3D book draws pages with `drawPage.js` instead, following the same layout rules |

drei was planned but isn't needed so far: the camera move, hover cursor and textures are a few lines each on plain three.js.

No other packages. Easing uses three's own `MathUtils.damp`.

### 3.2 Two modes, one route

1. **Shelf and reading (3D, `<Canvas>`):** the bookshelf, the books on it, and the open book with page turning.
2. **Page editing (2D, full-screen overlay):** a Konva stage for one page, with the MUI toolbar and the text popup. The 3D canvas stays mounted underneath but stops rendering (`frameloop="demand"`) while the overlay is open.

Editing on the curved 3D page is deliberately avoided. Hit-testing through bones, text input and accessibility are all far harder there for no gain to the user.

### 3.3 Data model (Firestore)

Two documents per book: `photoBooks/{bookId}` holds what the shelf needs (`ownerUid`, title, cover color, order, page count, version), and `photoBooks/{bookId}/content/pages` holds the pages. Listing the shelf never loads page contents. The shape below is the combined view the API returns.

```js
{
  title: { text: 'Summer 2026', font: 'Fraunces', size: 48, color: '#3b2a20', bold: true, italic: false, align: 'center' },
  coverColor: '#8a4b2d',
  order: 3,                    // position on the shelf
  createdAt, updatedAt, version,
  pages: [                     // array order is page order
    {
      id: 'pg_…',
      background: '#fbf6ee',
      items: [                 // array order is stacking order (last on top)
        { id: 'it_…', type: 'photo', photo: 'IMG_2031.jpg', x: 0.12, y: 0.08, w: 0.6, h: 0.45, rotation: -4 },
        { id: 'it_…', type: 'text', text: 'Lake day', font: 'Caveat', size: 28, color: '#3b2a20',
          bold: false, italic: false, align: 'left', x: 0.15, y: 0.6, w: 0.5, rotation: 0 }
      ]
    }
  ]
}
```

- **Positions are fractions of the page size** (0–1), not pixels. The same page then renders correctly at editor size, at texture size and on any screen. `size` is in points at a fixed 1000-unit-wide reference page, scaled on render. `x`/`y` is the item's top-left corner and items rotate about that corner (Konva's default pivot; CSS uses `transform-origin: top left`). The rules live in `pageLayout.js`.
- **Photos are referenced by library name, not by URL.** The client resolves them through `useLibraryImages`. Arbitrary URLs never reach the server, and a deleted library photo shows a "Photo removed" placeholder instead of a broken image.
- **Each save rewrites both documents in one transaction**, so saves are atomic. Limits that keep the pages document under Firestore's 1 MB cap: 60 pages per book, 30 items per page, 500 characters per text item, 50 books per user, and a 900 KB size check on every save. They are in `config.limits` next to the event limits.
- **Fonts are a fixed list of six**, stored by name: Fraunces and Lora (serif), Inter and Work Sans (sans), Caveat and Kalam (handwriting). The server rejects any other value.

### 3.4 API (`server/routes/books.js`, `server/services/books.js`)

All routes are `hostOnly`, scoped to `req.principal.uid`, and gated by `booksEnabled` (`BOOKS_ENABLED=true`). Every change except deleting a book sends the book's `version`, and every change returns the whole updated book.

| Method and path | Does |
|---|---|
| `GET /api/books` | List books (cover fields and page count, no page contents) |
| `POST /api/books` | Create a book with a title, cover color and one blank page |
| `GET /api/books/:bookId` | Full book with pages |
| `PATCH /api/books/:bookId` | Title, title style, cover color, shelf `order` |
| `DELETE /api/books/:bookId` | Delete the book. Library photos are untouched |
| `POST /api/books/:bookId/pages` | Insert a blank page after `after` (a page id), or first when `after` is null |
| `PUT /api/books/:bookId/pages/:pageId` | Replace one page's `background` and `items` |
| `DELETE /api/books/:bookId/pages/:pageId` | Delete a page (`{ version }` in the body). The last page can't be deleted, so a book never has zero pages |

- **Validation (trust boundary):** `validatePage` and `validateTextStyle` check every field's type and range: positions within −0.5…1.5 so items can overhang the edge, sizes 0.01…2, rotation −180…180, colors as `#rrggbb`, fonts from the list, unique item ids, text length (notes keep line breaks) and item count. Unknown fields are dropped.
- **Concurrency:** the same `version` check event albums use. A stale write gets `409 version_conflict`. The client then loads the latest book and asks the person to try again. The page editor keeps its changes, and is fixed to the page id it opened with, so saving again keeps that version of that page. That is enough for a single owner using several tabs.

### 3.5 The scene (`client/src/components/Shelf/`)

- **Bookshelf:** built in code from boxes (sides, back, planks) with a wood grain drawn in code (`woodTexture` in `bookTextures.js`), so there's no downloaded asset to license or ship. A portrait screen gets a narrower shelf with more rows. The number of planks grows with the book count, so there is no fixed-size model to outgrow. A downloaded GLB bookcase can replace it later without touching anything else.
- **Books on the shelf:** a box per book, with the cover color as material and the title drawn onto a canvas texture for the spine and front. A pure `shelfLayout(books, shelfWidth)` places them left to right and wraps to the next plank. Thickness grows a little with page count.
- **Opening:** clicking a book (or Enter on its list item, §3.8) eases it forward off the plank, turns it to face the camera, and moves the camera in, then opens the book view (immediately with reduced motion). Coming back to the shelf doesn't animate the book back in yet.
- **Open book (`BookScene.js`):** a stack of two-sided sheets (`bookSpread.js`): the cover, pages 1–2, 3–4… and the back cover. Each sheet is a `SkinnedMesh`: a thin box split into 30 segments with a bone chain. Turning rotates the root bone toward the camera, and the other bones add a curl that peaks mid-turn. The reader still moves page by page: Prev/Next, the arrow keys, tapping the right or left half, and swiping. A sheet turns only when the page is on the next spread, and the other page of the spread is dimmed so it's clear which page "Edit page" changes. Phones show the same two-page spread, scaled to fit.
- **Page textures:** `drawPage.js` draws a page straight onto a 2D canvas, following the same rules as the editor (`pageLayout.js`, line height 1.25, the same text wrapping). This keeps Konva out of the 3D download. Textures are 1024×1448 (768 wide on small screens), built only for the open spread and two sheets either side, and disposed when they leave that window. Other sheets show plain paper. An edited page redraws because its texture is keyed on its content.
- **Rendering:** `frameloop="demand"` on the Canvas, so the GPU idles unless something is moving. `dpr={[1, 2]}`.

### 3.6 Page editor (`PageEditor.js`)

Opened with "Edit page" while a book is open. It edits the page on the right (or the single visible page on phones).

- **Stage:** the page at its real aspect ratio, fitted to the screen, using the same render function as the texture.
- **Add photo:** opens a picker sheet with the library grid (`useLibraryImages`, `thumbUrl`). The photo drops at the center at 50% page width, keeping its aspect ratio.
- **Arrange:** tap to select. The `Transformer` gives move, corner scale (aspect locked for photos, Shift for free) and a rotate handle that snaps to 0/90/180/270°. Notes have side handles only, which change the wrap width. Every change is clamped to the server's ranges (`clampItem`). Toolbar for the selection: Bring forward, Send back (both reorder the items array), Delete. Keyboard: arrows nudge, Delete removes, Escape deselects.
- **Add text:** the "Add text" button opens the text popup and places the note at the left of the page, or double-tap empty paper to open it right there. Confirming creates the note. Double-tapping existing text reopens the popup to edit it. Text items can be moved, rotated and resized like photos (resizing changes the wrap width; size stays a popup setting).
- **Page background:** a few paper colors in the toolbar.
- **Save / Cancel:** Save does `PUT` and refreshes that page's texture. Cancel with unsaved changes asks through `ConfirmDialog`. A `beforeunload` guard covers tab close, as planned for `/edit`.

Toolbar and list targets are at least 44px; canvas handles are 16px. An "On this page" list beside the canvas selects any item by keyboard or screen reader. Touch uses the Transformer handles; pinch and two-finger rotate are not built. Check handle size on a phone before deciding whether they're needed.

### 3.7 Text popup (`TextStyleDialog.js`)

One small MUI popover used for both cover titles and page notes. It has no other modes.

- Text field (multi-line for notes, single-line for titles)
- Font: the six fonts, each shown in its own face
- Size: slider plus number
- Color: eight swatches from the Grove palette plus a native `<input type="color">`
- Bold and italic toggles, and left/center/right alignment
- Live preview in the field. Done / Cancel / (for notes) Delete

Fonts are loaded with `document.fonts.load()` before any canvas render. Without that, the first texture renders in a fallback font.

### 3.8 Accessibility and fallbacks

- **Alongside the canvas:** the canvas is `aria-hidden`; a visible "On your shelf" list under it has the same books as links and, while a book is open, page Previous/Next buttons with "Page 3 of 12". Keyboard and screen-reader users get the same actions as pointer users. The page editor is ordinary DOM and MUI apart from the stage, and every toolbar action works on the selected item.
- **`prefers-reduced-motion`:** pages switch with a short fade instead of the curl. The camera cuts instead of flying.
- **No WebGL, or the 3D code fails to load, throws, or loses its WebGL context:** the route switches to a plain 2D version: a grid of covers, and pages as images from the same render function. All editing still works.

## 4. Implementation order (one commit per step)

1. **Server: `books` service, validation, routes, flag, tests.** Ships dark behind `booksEnabled`.
2. **Client data:** `useBooks` hook (list, create, patch, delete, page add/put/delete), the `/shelf` lazy route behind `ProtectedRoute`, and the 2D fallback view (covers grid and a plain page viewer). This is already a usable product without 3D.
3. **Page editor and text popup:** Konva stage, photo picker, transform, text tool, save. Works in the 2D view.
4. **3D shelf:** bookshelf, `shelfLayout`, spine and cover textures, opening animation, hidden accessible list.
5. **Page turning:** skinned pages, page textures with the near-pages window, input handling, reduced-motion fade.
6. **Polish:** dark-mode lighting, loading states, `409` handling, empty states ("Add your first book").

Steps 2 and 3 come before any 3D work on purpose. All the data and editing behavior gets proven in plain DOM first, and the 3D layer only displays it.

Delivery follows the event-albums setup: `main` auto-deploys on Render, so server work lands on a feature branch (or `main` with the flag off) until it's ready. The client is deployed manually to Firebase as usual.

## 5. Verification

- **Server tests (`server/test/books.test.js`, using `memoryFirestore`):**
  - Another user's book returns `404` on every route.
  - `validatePage` rejects bad colors, unknown fonts, too many items, over-long text and out-of-range numbers, and drops unknown fields.
  - Limits on books per user, pages per book and items per page.
  - The last page can't be deleted.
  - A stale `version` returns `409`.
  - The flag off returns `feature_disabled`.
- **Client unit tests:**
  - `shelfLayout` wraps to the next plank and never overlaps books.
  - Fraction ↔ pixel conversion round-trips at different stage sizes.
  - A photo referencing a missing library name renders the placeholder.
- **Manual checks**, on desktop Chrome and Safari, iOS Safari and Android Chrome:
  - Create, rename and delete a book.
  - Add and delete pages.
  - Photos keep their position, scale and rotation after reload and look the same in the editor and on the 3D page.
  - Text in each font renders correctly on the first page view.
  - Page turning holds about 60 fps on a mid-range phone with a 60-page book.
  - Memory stays flat after flipping through the whole book twice.
  - Light and dark mode.
- **Accessibility:** the whole flow (open a book, turn pages, edit a page, add text, save) works by keyboard only. All controls have labels. Toggles use `aria-pressed`.

## 6. Risks

- **Cross-origin images in textures:** WebGL refuses textures from images without CORS headers. Library photos must load with `crossOrigin="anonymous"` (as `EditImage` already does), and the ImageKit URLs must return `Access-Control-Allow-Origin`. Check this first in Phase 3. It decides whether pages can show photos at all.
- **Phone GPU memory:** a full-resolution texture per page would crash older phones. The near-pages window and fixed 1024×1448 textures deal with this. If that's still too heavy, drop to 768 px wide on small screens.
- **Bundle size (measured):** the three.js + fiber chunk is about 250 KB gzipped, and Konva about 100 KB. Both are lazy: three.js loads only on `/shelf` with WebGL, Konva only when a page is edited. The main bundle is unaffected.
- **React 19 compatibility:** `react-konva` is pinned to `~19.0.10` for React 19.1. Upgrading React to 19.3+ allows the newest `react-konva`. Check fiber v9's range before Phase 4.
- **Data loss:** a page save failing keeps the editor open with its changes and an error message. Only a confirmed `PUT` closes the editor. Deleting a book is confirmed and permanent.

## 7. Additions after launch (November 28, 2026)

- **Page styling:** seven paper colors plus a custom color, and a background pattern (`pattern`: none, ruled, columns, grid — shown as "Squares" — or dots).
- **Page numbers:** a book-wide `numbering` setting `{ enabled, position, format }`, edited in "Edit book". Positions: bottom center, bottom outer corner, top outer corner. Styles: `3`, `Page 3`, `— 3 —`. Pages 1, 3, 5… are right-hand pages, as in the 3D book.
- **Drawing:** a Draw mode in the page editor that uses the photo editor's brush controls and stroke types, moved to `components/common/drawingTools.js` and `strokeTypes.js`. Strokes are stored as vectors in `page.strokes` (`type`, `color`, `size` in points on a 1000-unit page, `opacity`, flat `points` in page fractions). At most 300 strokes per page and 1000 points per stroke; longer strokes continue as a new stroke. The eraser is a stroke type that only erases drawing.
- **Guides:** the photo editor's Off/Thirds/Grid/Center overlay, shared from `drawingTools.js`, shown over the page while editing and never saved.
- **Photo borders:** `frame` on photo items: none, shadow, polaroid, tape, frame.
- **Cursors:** a move cursor over items, a grabbing cursor while dragging, Konva's resize cursors on the handles, and a rotate cursor on the rotate handle. The handle's cursor is kept for the whole gesture.
- **One renderer:** `drawPage.js` draws background, pattern, borders, notes, strokes and numbers onto a native 2D context. The 2D reader (now a canvas with a hidden text description), the 3D textures and the editor (through Konva `Shape`s) all use it.
- **Server:** the new fields are optional with defaults, so older pages and clients stay valid.

## 8. Second round of additions (November 28, 2026)

- **Reading by spreads:** the reader opens closed on the front cover. Each tap, swipe, arrow key or Next/Previous turns one sheet, so the whole spread changes at once (`bookSpread.js`: `sidesFor`, `lastSpread`, `spreadLabel`). Under the book are edit buttons for each side in view ("Edit cover", "Edit inside cover", "Edit page 3" with its own delete button), plus "Add page after N". Without WebGL, the 2D reader shows the same spread as two canvases side by side.
- **Inside cover:** the inside of the front cover is an editable, unnumbered page. It's stored as `inside` in the book's content document and saved with `PUT /api/books/:bookId/inside`. Books from before this change get a plain Sand page.
- **Cover title placement:** titles have a center `x`/`y` (cover fractions, default 0.5). In "Edit book", drag the title on the preview (it snaps near the middle) or nudge it with the arrow keys. The title's width narrows near the edges (`titleBox`). The 2D cover, 3D cover and shelf all use it.
- **Text effects:** `effect` (none, outline, shadow) and `effectColor` on titles and notes, drawn by `fillStyledText` (canvas), Konva text props and CSS (`textEffectStyle`). While editing, the text box adds a thin light or dark halo when the text color would disappear on the popup background. The halo is never saved.
- **Fonts:** 18 Google fonts in five groups (`FONT_GROUPS` in `pageLayout.js`, matching `BOOK_FONTS` on the server).
- **Editor layout:** one toolbar row that scrolls sideways instead of wrapping. A side panel with Page, Draw and Layers tabs. Option groups are wrapping grids (`wrapGroupSx`), shared with the photo editor's stroke types. On narrow portrait screens the panel sits under the page and scrolls.
- **Snapping:** dragged items snap (6 px) to the page edges and center, the guides, the squared paper's grid and other items' edges and centers, with a dashed pink guide line while snapped. Resizing doesn't snap.
- **Shapes:** line, arrow, rectangle and ellipse in the Draw tab. They're saved as ordinary strokes (`shapePoints`), so no new data type was needed. Duplicate (Ctrl+D) and "Center on the page" act on the selected item.
- **3D fixes:** page faces are unlit and skip tone mapping, which removes the grey tint; a turning sheet darkens slightly mid-turn. Animation steps are capped at 1/30 s, so the first turn or pull-out after an idle spell animates instead of jumping to the end.
- **Zoom:** zoom buttons (1× to 3×) and Ctrl+wheel or trackpad pinch. When zoomed in, dragging pans the view and taps still turn pages. The scene's height follows both the screen height and the page width.
