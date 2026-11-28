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
| `three`, `@react-three/fiber` (v9, for React 19), `@react-three/drei` | The 3D scene, in React. drei provides `useTexture`, `CameraControls`, `Html` and `useCursor` |
| `konva`, `react-konva` (v19) | The 2D page editor. Its `Transformer` gives move, scale and rotate handles for free, and `stage.toCanvas()` renders the finished page into the texture the 3D book shows. One renderer for editing and for display, so they can't drift apart |

Check before installing: the React 19 peer ranges of `@react-three/fiber`, `drei` and `react-konva` at their current versions.

No other packages. Easing uses `maath/easing`, which drei already depends on.

### 3.2 Two modes, one route

1. **Shelf and reading (3D, `<Canvas>`):** the bookshelf, the books on it, and the open book with page turning.
2. **Page editing (2D, full-screen overlay):** a Konva stage for one page, with the MUI toolbar and the text popup. The 3D canvas stays mounted underneath but stops rendering (`frameloop="demand"`) while the overlay is open.

Editing on the curved 3D page is deliberately avoided. Hit-testing through bones, text input and accessibility are all far harder there for no gain to the user.

### 3.3 Data model (Firestore)

One document per book: `users/{uid}/books/{bookId}`.

```js
{
  title: { text: 'Summer 2026', font: 'Fraunces', size: 48, color: '#3b2a20', bold: true, italic: false, align: 'center' },
  coverColor: '#8a4b2d',
  order: 3,                    // position on the shelf
  createdAt, updatedAt,
  pages: [                     // array order is page order
    {
      id: 'pg_…',
      background: '#fbf6ee',
      items: [
        { id: 'it_…', type: 'photo', photo: 'IMG_2031.jpg', x: 0.12, y: 0.08, w: 0.6, h: 0.45, rotation: -4, z: 0 },
        { id: 'it_…', type: 'text', text: 'Lake day', font: 'Caveat', size: 28, color: '#3b2a20',
          bold: false, italic: false, align: 'left', x: 0.15, y: 0.6, w: 0.5, rotation: 0, z: 1 }
      ]
    }
  ]
}
```

- **Positions are fractions of the page size** (0–1), not pixels. The same page then renders correctly at editor size, at texture size and on any screen. `size` is in points at a fixed 1000-unit-wide reference page, scaled on render.
- **Photos are referenced by library name, not by URL.** The client resolves them through `useLibraryImages`. Arbitrary URLs never reach the server, and a deleted library photo shows a "Photo removed" placeholder instead of a broken image.
- **One document per book** keeps saves atomic and reads to one request. Limits that keep it well under Firestore's 1 MB cap: 60 pages per book, 30 items per page, 500 characters per text item, 50 books per user. They go in `config.limits` next to the event limits.
- **Fonts are a fixed list of six** (two serif, two sans, two handwriting, the Grove fonts among them), stored by name. The server rejects any other value.

### 3.4 API (`server/routes/books.js`, `server/services/books.js`)

All routes are `hostOnly`, scoped to `req.principal.uid`, and gated by `booksEnabled`.

| Method and path | Does |
|---|---|
| `GET /api/books` | List books (cover fields and page count, no page contents) |
| `POST /api/books` | Create a book with a title, cover color and one blank page |
| `GET /api/books/:bookId` | Full book with pages |
| `PATCH /api/books/:bookId` | Title, title style, cover color, shelf `order` |
| `DELETE /api/books/:bookId` | Delete the book. Library photos are untouched |
| `POST /api/books/:bookId/pages` | Insert a blank page `{ after: pageId \| null }` |
| `PUT /api/books/:bookId/pages/:pageId` | Replace one page's `background` and `items` |
| `DELETE /api/books/:bookId/pages/:pageId` | Delete a page. The last page can't be deleted, so a book never has zero pages |

- **Validation (trust boundary):** one `validatePage` function checks every field's type and range: fractions within −0.5…1.5 so items can overhang the edge, rotation −180…180, colors as `#rrggbb`, fonts from the list, text length, item count. Unknown fields are dropped. It is shared by `PUT` and the tests.
- **Concurrency:** each page write runs in a Firestore transaction and carries the book's `updatedAt` as `If-Match`. A stale write gets `409` and the client says "This book changed in another tab — reload to continue." That is enough for a single owner using several tabs.

### 3.5 The scene (`client/src/components/Shelf/`)

- **Bookshelf:** built in code from boxes (sides, back, planks) with a CC0 wood texture from Poly Haven, stored under `client/public/textures/`. The number of planks grows with the book count, so there is no fixed-size model to outgrow. A downloaded GLB bookcase can replace it later without touching anything else.
- **Books on the shelf:** a box per book, with the cover color as material and the title drawn onto a canvas texture for the spine and front. A pure `shelfLayout(books, shelfWidth)` places them left to right and wraps to the next plank. Thickness grows a little with page count.
- **Opening:** clicking a book (or Enter on its list item, §3.8) eases it forward off the plank, turns it to face the camera, and moves the camera in with `CameraControls`. Back reverses this.
- **Open book:** the cover and each page are a `SkinnedMesh`: a thin box split into about 30 segments along its width, with a bone chain. Turning a page rotates the bones in sequence for the curl. This is the technique from Wawa Sensei's free R3F "3D Book Slider" tutorial. Pages turn by clicking/tapping the right or left half, by swiping, with the arrow keys, or with on-screen Previous/Next buttons.
- **Page textures:** each page's Konva layout is rendered off-screen to a canvas (`stage.toCanvas({ pixelRatio })`) at 1024×1448 and used as a `CanvasTexture`. Only the open spread and two pages either side get full textures. Other pages get a plain paper texture until they come near. Textures are disposed when they move out of range, so memory stays flat on long books.
- **Rendering:** `frameloop="demand"` on the Canvas, so the GPU idles unless something is moving. `dpr={[1, 2]}`.

### 3.6 Page editor (`PageEditor.js`)

Opened with "Edit page" while a book is open. It edits the page on the right (or the single visible page on phones).

- **Stage:** the page at its real aspect ratio, fitted to the screen, using the same render function as the texture.
- **Add photo:** opens a picker sheet with the library grid (`useLibraryImages`, `thumbUrl`). The photo drops at the center at 50% page width, keeping its aspect ratio.
- **Arrange:** tap to select. The `Transformer` gives move, corner scale (aspect locked for photos, Shift for free) and a rotate handle with 15° snapping on Shift. Toolbar for the selection: Bring forward, Send back, Delete. Keyboard: arrows nudge, Delete removes, Escape deselects.
- **Add text:** a "Text" tool, then tap anywhere on the page. The text popup opens at that spot. Confirming creates a text item there. Double-tapping existing text reopens the popup to edit it. Text items can be moved, rotated and resized like photos (resizing changes the wrap width; size stays a popup setting).
- **Page background:** a few paper colors in the toolbar.
- **Save / Cancel:** Save does `PUT` and refreshes that page's texture. Cancel with unsaved changes asks through `ConfirmDialog`. A `beforeunload` guard covers tab close, as planned for `/edit`.

Handles and touch targets are at least 44px. Pinch-to-scale and two-finger rotate on touch come with the Transformer on Konva's touch events. Check this on iOS during Phase 3.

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

- **Alongside the canvas:** a visually hidden but focusable list of books (buttons) and, while a book is open, page Previous/Next buttons with "Page 3 of 12". Keyboard and screen-reader users get the same actions as pointer users. The page editor is ordinary DOM and MUI apart from the stage, and every toolbar action works on the selected item.
- **`prefers-reduced-motion`:** pages switch with a short fade instead of the curl. The camera cuts instead of flying.
- **No WebGL:** the route shows a plain 2D version: a grid of covers, and pages as images from the same render function. All editing still works.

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
  - A stale `If-Match` returns `409`.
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
- **Bundle size:** three + fiber + drei + konva add roughly 250–300 KB gzipped. They load only on `/shelf` through the lazy route, so other screens are unaffected.
- **React 19 compatibility** of `react-konva` and fiber v9: confirm before Phase 3/4. If `react-konva` lags, use plain `konva` from a ref inside one component.
- **Data loss:** a page save failing keeps the editor open with its changes and an error message. Only a confirmed `PUT` closes the editor. Deleting a book is confirmed and permanent.
