# Collaborative event albums — implementation plan

Prepared October 11, 2026, against the current Albumio checkout. Planning only; no application behavior or infrastructure has been changed.

## Goal

A host creates an event album, shares a private link or QR code, and guests contribute photos from their phones without creating accounts. The host decides which invitations allow adding, viewing, and downloading. Weddings, trips, reunions, and parties should all use the same simple flow.

Build on the existing Lagoon light/dark design, photo cards, upload dialog, viewer, and slideshow. Keep React/MUI, Firebase Hosting, Express, and ImageKit. This is a feature extension of the completed library redesign, not another visual redesign.

## 1. Product decisions for the first release

- A host must sign in to create or manage an event. Guests need only an active invitation link and a display name to upload; names are attribution, not verified identities.
- An event is a first-class album with a stable ID, title, optional date, cover, owner, and photo list. It is distinct from today's collection string and saved slideshow preset.
- Hosts see an `Event albums` destination alongside `My library`, with album-cover cards, photo count, and collecting/closed status. Event photos stay separate from personal photos.
- Each event can have multiple named invitations, such as `Reception QR`, `Trip contributors`, and `Family viewing`. Each invitation has separate **Can add**, **Can view**, and **Can download** switches. Download requires View. The host can share upload-only invitations.
- Default invitation: Add on, View on, Download off; explicit expiry, initially 30 days from creation. Show “Anyone with this link has these permissions.” The QR encodes the same link and confers exactly the same access.
- For the MVP, access is controlled by invitation group, not a verified list of named guests. Revoking a link revokes sessions created from that link. Optional blocking of one guest session can stop that session, but the person can rejoin with an active shared link; do not describe this as a person-level ban.
- A host can close uploads while keeping viewing available, disable all guest access, revoke one invitation, or create a replacement link. Existing revoked links never become valid again.
- Valid uploads appear immediately. Hosts can hide or remove any photo, choose the cover, and download originals. Guest editing, deleting, renaming, and moving photos are excluded initially.
- Guest download starts with individual photos. ZIP downloads, comments, likes, email invitations, co-hosts, guest accounts, approval queues, video, and importing personal collections are later work.

### Permission rules

| Action | Host | Guest invitation |
| --- | --- | --- |
| Edit event, manage invitations/access | Yes | No |
| Upload | Yes, while event is active | Add enabled AND uploads open |
| Browse/preview/slideshow | Yes | View enabled; visible photos only |
| Download original | Yes | View AND Download enabled; visible photos only |
| View hidden photos, hide/remove, change cover | Yes | No |
| Edit personal library or use its APIs | Own library only | No |

Event-wide restrictions override every invitation. Disabled guest access, expired/revoked invitations, or expired/blocked sessions deny all guest requests. Hiding controls in the UI is not permission enforcement.

## 2. Foundation required by the current code

`server/index.js` trusts email parameters for listing, uploading, renaming, deleting, collections, and presets. Login returns success without a server-verifiable session. `client/src/store/store.js` persists a client flag. `server/googleSheets.js` stores and compares plaintext passwords and keys preset photos by preset name without owner scope. Private collaboration cannot safely use those patterns.

`server/imageKit.js` stores images under sanitized email folders, uses `useUniqueFileName: false`, and identifies most mutations by filename. It writes `photoId` but its list response reads `customMetadata.id`, while the upload route expects `result.id`. Address stable identity and same-name overwrites for new event photos before accepting guest uploads.

Recommended foundation:

1. **Firebase Authentication for hosts.** The client obtains Firebase ID tokens; Express verifies them using the Admin SDK and derives the host UID server-side. Redux reflects authentication state, including an initial loading state, rather than deciding authorization. [Firebase token verification](https://firebase.google.com/docs/auth/admin/verify-id-tokens).
2. **Firestore for event records, invitations, sessions, photo metadata, and upload reservations.** All access goes through Express initially; deny direct client reads/writes. Admin SDK calls bypass Firestore Security Rules, so route/service authorization is mandatory. [Firestore access conditions](https://firebase.google.com/docs/firestore/security/rules-conditions).
3. **Keep ImageKit for bytes, with private event files.** Use server-generated storage names and paths based on album/photo IDs; retain the original filename as metadata. Require signed, expiring delivery for private files and test alternate transformation URLs. Named transformations can provide access to private images, so account configuration must not permit an unsigned bypass. [ImageKit delivery security](https://imagekit.io/docs/media-delivery-basic-security).

This is a recommended architecture, not a claim that Auth/Firestore are already enabled. Validate project configuration, quotas, and operating cost before provisioning. Firebase Hosting is the only Firebase capability confirmed in this checkout.

### Existing account compatibility

Before enabling events, migrate host identity and gate every legacy route with verified host authentication. New accounts use Firebase email/password authentication. Existing accounts use a verified-email/password-reset enrollment, with a server-controlled mapping from legacy records to UID; never attach legacy photos solely because the browser claims an email. Audit duplicate/case-variant legacy emails and folder-name collisions before mapping. Do not import plaintext passwords into the new store. Keep a restricted backup for migration recovery, then retire plaintext credential access after validation.

Legacy personal-photo lookup may temporarily use the server-mapped legacy email, but the request's email is ignored or rejected when mismatched. Scope preset lookups and mutations to the authenticated owner; resolve ambiguous same-name legacy presets before enabling affected operations. Guest sessions are rejected from all legacy APIs. Apply auth updates to direct `fetch` calls as well as `request()`—the current components do not all use the wrapper.

Personal photos do not become shared automatically. Event uploads use a separate private storage namespace and separate API. No event response includes host email, account details, personal collections, or permanent original URLs.

## 3. Screens and user flows

### Host

`Event albums` → `Create event album` → enter title/date → create empty private album → `Invite guests`.

Event page: cover/title/date, photo count, `Add photos`, `Invite guests`, `Play slideshow`, and `Settings`. Reuse the responsive grid and viewer. Display guest attribution on event photo details and upload timestamps for sorting; do not imply display names are verified.

Invitation dialog: label, permission switches with plain explanations, expiry, `Create link`, then Copy link and a downloadable printable QR card with title and short instructions. Generate QR locally; do not send secret links to a third-party QR service. Host invitation list shows label, permissions, expiry, and Revoke. Store only hashed invitation secrets: display a newly created raw link once, keep it in component memory for copying, and explain that returning later requires creating a replacement. Do not pretend an old secret can be recovered from a hash.

Settings has explicit controls: `Accept guest uploads`, `Allow guest access`, and event quota/status. Closing uploads explains “Guests can still view this album if their invitation permits it.” Confirm revocation/removal. Hiding a photo removes it from guest views/download authorization; if it was the cover, select another visible photo or fall back to a neutral cover.

### Guest

Scan QR/open link → exchange invitation → show event title and allowed actions → choose photos → enter display name → upload → per-file results → `Add more photos` or `View album` if permitted.

No login wall or personal-library navigation. On phones, keep a prominent `Add photos` action, two-column grid where usable, large tap targets, and current light/dark styling. Upload-only guests see the upload form and their current upload receipts, never the gallery, cover photo, other guest names, or photo counts. Event title/date are the minimal information allowed by any valid invitation.

Reuse uploader status/retry behavior, but remove the collection selector and personal email dependency. Support JPEG, PNG, and WebP first; reject unsupported input with a readable explanation. HEIC/HEIF conversion is a high-value follow-up for iPhones; either implement and test it explicitly before launch or show an honest format limitation. Do not accept formats the delivery/validation pipeline cannot handle.

Handle invalid/expired/revoked link, closed uploads, unavailable album, quota exhausted, offline state, and partial success. Preserve failed files for retry. A retry must not duplicate successful uploads. Viewing guests get the existing preview/slideshow with guest actions only. Download-disabled copy should say that original downloads are unavailable; a visible photo can still be captured or saved as a preview.

## 4. Invitations, sessions, and media privacy

Invitation link format: `/join#invite=<random-secret>` with at least 32 cryptographically random bytes encoded as base64url. The fragment avoids sending the secret in the initial HTTP URL/referrer; this is not protection from scripts running on the page. Read it once, strip it with `history.replaceState`, and POST it to the exchange endpoint. Keep invitation values out of logs, analytics, error reporting, link previews, and page metadata. Use a generic join-page preview and a restrictive referrer policy.

Store a SHA-256 hash, not the raw invite secret. Exchange creates a scoped opaque guest bearer session; store its hash server-side, return its token once, and keep it in memory/sessionStorage for tab refresh continuity. Do not persist it in Redux/localStorage or put it in future URLs. Return the safe album route `/events/:albumId` after exchange. Sessions expire after 24 hours or invitation expiry, whichever comes first; guests can revisit the original link. Check current invitation/album/session status on every request, including uploads and media access, so permission changes affect existing sessions.

Use `Authorization: Bearer` with distinct, validated host/guest principal types; middleware must never interpret guest tokens as host identity. Restrict CORS to configured frontend origins, but do not rely on CORS as authorization. Apply request limits, exchange/upload rate limits, and structured error responses. Logs record IDs/actions/results without secrets or private filenames where unnecessary.

Serve viewer thumbnails and previews through explicitly sized signed URLs, initially expiring after two minutes; refresh them while an authorized viewer is active. Download authorization produces a similarly short-lived original URL or streams the original. Never accept arbitrary storage paths/transformations to sign; look up the photo by album ID and photo ID and whitelist allowed variants. Check permission, visibility, and deletion status first. Invalid/missing permissions must not leak original URLs via list, preview, or upload responses.

Revocation stops new API access immediately after the policy update; already issued signed URLs may remain usable for up to their remaining lifetime. Already viewed/downloaded bytes cannot be recalled. State that limit in host settings and verify it in tests. If strict immediate media revocation becomes a requirement, use an authenticated media proxy with appropriate cache controls instead of claiming signed URLs provide it.

## 5. Data and API contracts

All IDs are stable generated IDs, never filenames, emails, or display names.

| Record | Key fields |
| --- | --- |
| Event album | `id`, `ownerUid`, `title`, `eventDate?`, `coverPhotoId?`, `guestAccessEnabled`, `uploadsOpen`, `status`, quota/counters, timestamps, `version` |
| Invitation | `id`, `albumId`, `tokenHash`, label, `canAdd`, `canView`, `canDownload`, `expiresAt`, `revokedAt?` |
| Guest session | `id`, `tokenHash`, `albumId`, `invitationId`, display name, expiry, `blockedAt?` |
| Event photo | `id`, `albumId`, contributor principal ID/type and display name snapshot, original name, ImageKit file ID/path, bytes/type/dimensions, upload time, `status`, visibility |
| Upload reservation | request/idempotency key, album/principal/photo IDs, reserved bytes, state, expiry, failure/result |

Suggested Express routes under `/api/events` (all server-authorized):

| Route | Purpose |
| --- | --- |
| `GET/POST /api/events` | List owned events / create event; host only |
| `GET/PATCH /api/events/:id` | Read safe event details / host settings; optimistic version check |
| `POST /api/events/:id/invitations` | Host creates invitation and receives one-time raw link |
| `GET /api/events/:id/invitations` | Host lists safe metadata without secrets |
| `PATCH /api/events/:id/invitations/:inviteId` | Host updates permissions/expiry or revokes; shortening expiry affects active sessions |
| `POST /api/event-invitations/exchange` | Validate secret and issue guest session; rate-limited |
| `GET /api/events/:id/photos?cursor=…` | Authorized, paginated photos; guests receive visible photos only |
| `POST /api/events/:id/photos` | Multipart single-file upload with idempotency key |
| `PATCH /api/events/:id/photos/:photoId` | Host visibility/caption management; allowlisted fields |
| `DELETE /api/events/:id/photos/:photoId` | Host removes photo and schedules storage cleanup |
| `POST /api/events/:id/photos/:photoId/media` | Authorized preview URL refresh; fixed variants |
| `POST /api/events/:id/photos/:photoId/download` | Authorize original download |

Return effective capabilities with safe event responses to drive UI. Recheck them on the server for actions. Use 401 for expired/missing sessions, 403 for disallowed actions, 409 for version/state conflicts, 413/415 for size/type rejection, and 429 for throttling. Invalid invitation errors remain generic. Limit lists to 50 photos per page with deterministic `(uploadedAt, id)` ordering; indexes and count updates are part of implementation.

## 6. Reliable concurrent uploads

Initial configurable product limits: 20 MB per file, 50 megapixels decoded, 2,000 photos and 5 GB per event. These are proposed launch limits, not current provider constraints; validate processing capacity and costs before rollout. No unlimited-storage promise.

Keep one file per request and at most three concurrent client uploads. Apply multipart/request limits before buffering; inspect actual image signatures, decode safely, normalize orientation, and strip location metadata from shared previews and downloadable event originals. Do not trust a browser MIME value. Use bounded image processing and exclude SVG/executable content. Store the processed original privately with a generated name, preventing same-name overwrites from different phones.

Reserve bytes/count transactionally before ImageKit storage, keyed by album/principal/idempotency key; count in-flight reservations against quota. Store an uploading photo record. After provider success, finalize in another transaction that rechecks access, uploads-open state, visibility defaults, and reservation ownership. If access closed mid-upload, reject publication and clean up the private orphan. Do not put provider calls inside retried Firestore transaction callbacks. [Firestore transactions](https://firebase.google.com/docs/firestore/manage-data/transactions).

Retries return the original result for completed keys; pending requests return a retryable status. Handle uncertain provider success through the deterministic storage key and a reconciliation worker, rather than uploading duplicates. Expire abandoned reservations and clean orphaned files. Release reserved bytes/count exactly once on failure; adjust finalized counters on deletion. Storage deletion failures stay in a retry queue after immediate metadata hiding. A worker/maintenance job and persistent cleanup records are required, not a manual cleanup promise.

## 7. File changes and delivery phases

### Phase 1 — authenticated foundation

- Add `client/src/auth/` Firebase initialization/provider; update `Login/Login.js`, `store/store.js`, route guards in `App.js`, and logout in `TopBar`.
- Update `api.js` for host/guest bearer headers, capability errors, and single retry after host token refresh where appropriate. Convert affected direct fetch calls.
- Split `server/index.js` into route registration and an importable app for tests. Add `server/auth/`, `middleware/`, and Firebase Admin initialization. Protect legacy routes and implement the account-mapping migration.
- Add Firestore rules/indexes/config and environment documentation. Develop with emulators and fake ImageKit storage; do not provision production services or send account emails merely to implement the plan.
- Exit check: forged emails/client flags and guest tokens cannot access any personal-library or host endpoint.

### Phase 2 — host events

- Add `EventAlbums`, `EventAlbum`, `CreateEventDialog`, `EventSettingsDialog`, and event data hooks under `client/src/components/Events/`.
- Add `/events` and `/events/:albumId` routes; add `Event albums` navigation without changing `/album_display` personal-library semantics.
- Implement event repository, ownership checks, paginated photos, host uploader, private media signing, cover, hide/remove, and cleanup services.
- Exit check: two hosts cannot read or mutate each other's events, including via photo/storage IDs.

### Phase 3 — invites and guests

- Add `InviteGuestsDialog`, `InvitationList`, and `GuestJoin` for `/join`; QR generation uses a maintained local library.
- Implement hashed invites/sessions and the exchange flow, all effective permission combinations, expiry/revocation, upload reservations/idempotency, and rate limits.
- Generalize `FileSelect` with an injected upload handler and explicit event context; it must not require host email or collection in guest mode.
- Generalize `Album/PhotoCard.js`, `Preview`, and `Slideshow` to accept explicit capabilities/action callbacks. Use ID-based event state; do not accidentally reuse filename-based personal selection logic or expose `/edit` for guests.
- Exit check: one guest invitation can collect photos while another provides view-only access, and revocation affects already-open tabs.

### Phase 4 — complete the phone experience and validate

- Add network/partial-failure/closed states, access-change handling, signed-image refresh, share/copy fallbacks, accessible QR instructions, and printable QR output. Test actual phone-camera scans of the final HTTPS link.
- Refresh guest galleries on foreground/resume and with a modest interval only while visible and authorized. Polling is sufficient initially; do not make a real-time infrastructure dependency.
- Add host album-count refresh, responsive light/dark layouts, and a small homepage event-album explanation only when the feature works.
- Run client build, client workflow tests, new server integration tests, auth/database emulator tests, and isolated provider tests. Produce screenshots plus a migration/rollback/runbook document.
- Release behind `EVENT_ALBUMS_ENABLED` in a non-production environment first. Auth protection remains enabled if the event feature is rolled back. Production provisioning/migration and deployment are separate execution steps.

## 8. Acceptance tests and definition of done

1. Host creates an empty event, creates a link, downloads its QR, and a second phone joins without an account and uploads photos that the host can see.
2. Exhaustively test the six valid Add/View/Download combinations, host overrides, expiry, revoked/blocked sessions, upload closure, and guest-access disablement. Download without View is rejected in both UI and API.
3. Test denied requests directly against every endpoint, tampered IDs/body permissions, cross-album photo access, forged owner emails, and all legacy routes. No unsigned/private-original or named-transformation bypass succeeds.
4. Upload-only sessions cannot list photos or fetch preview/original URLs. Successful receipts contain no forbidden media URL; their own local previews remain usable without server gallery access.
5. Same-filename uploads produce distinct photos. Concurrent quota-bound uploads cannot exceed configured reservations. Retry/timeouts/provider failures never produce duplicate visible photos or permanently leak reservations.
6. Revoking during an upload prevents publication. Revoking/changing permissions in another tab denies subsequent requests and stops new signed-URL issuance; document the bounded lifetime of issued URLs.
7. Hidden/removed photos cannot get new guest media/download URLs and disappear from covers, lists, and slideshow navigation. Test cleanup retries separately.
8. On iOS Safari and Android Chrome, scan QR, choose multiple photos, retry partial failure, browse, and download where allowed. Test format limits/HEIC messaging, portrait orientation, 360/390/768/1440px layouts, light/dark, keyboard access, focus, and readable upload announcements.
9. A gallery exceeding one page loads and refreshes without skipping/duplicating photos. Expired signed URLs recover only after renewed authorization.
10. Existing personal library, saved slideshows, editor, and uploads still work after identity migration. Test legacy name collisions and owner-scoped preset operations.

Deliverable: a working private host/guest event flow, tested authorization and media access, reliable upload accounting, phone screenshots, and documented migration/operating limits. No guest account, personal-data import, or event publication is necessary to demonstrate the feature with isolated fixtures.
