# “Find that photo” — visual search implementation plan

Prepared October 11, 2026, for implementation by Opus 5.5. Planning only: no photos have been processed, infrastructure provisioned, or application behavior changed.

## 1. Product goal and first release

Let people find their own photos with descriptions such as “red canoe”, “dog on the beach”, or “birthday cake”. Keep the existing filename/collection search available without visual processing. Build on Albumio’s Lagoon design, responsive library, photo viewer, and slideshow.

Recommended first release:

- Personal libraries only, with visual search off until the owner explicitly enables it.
- A clearly labeled search mode: **Name & collection** or **Photo contents**. Keep the first mode as the default; remember mode only after consent, and never change modes silently.
- Short English descriptions, relevance-ranked results, existing collection filters, and partial-indexing status.
- Separate choices for indexing selected existing photos and automatically indexing future uploads. Both are unchecked initially.
- Per-photo exclusion, pause processing, and “Turn off and remove visual search data”.
- Asynchronous processing: uploading, viewing, editing, and ordinary search continue when indexing is unavailable.

Defer combined metadata/visual ranking, face recognition, person identification, OCR search, video, image-to-image search, and generated captions. An embedding can reflect visible people or text, but this release must not offer identity matching or claim to suppress all such information. Event-album search is a later integration with its own contributor disclosures and viewing permissions; turning on personal search must never enable it automatically.

## 2. Current project findings and dependencies

`client/src/components/Album/Album.js` performs case-insensitive substring matching against `img.name` and `img.collection`, then sorts by name. Its current scope is the active saved slideshow, otherwise the selected collections, otherwise all photos. Preserve that precedence.

`LibraryToolbar.js` holds the search input, result summary, sort control, and filter chips. `useLibraryImages.js` drops server IDs during normalization and uses names for mutations and replacement. Photo selection, preview sequences, and saved slideshows also use names. Visual indexing needs an immutable photo ID and a separate content revision: rename must not cause reprocessing, while replacing or editing pixels must.

The backend is a separate repository under `server/`, ignored by the frontend repository. Changes need separate backend and frontend commits/delivery instructions. At inspection, the backend contains new Firebase authentication, account mapping, image validation, access, and private-storage modules, but `server/index.js` still references the former `googleSheets.js` and `imageKit.js` paths and exposes the previous email-based API. Treat this as unfinished integration, not a working authenticated foundation. Reinspect the checkout before implementation because these files may change independently.

Before processing real libraries:

1. Finish connecting verified host authentication to every personal-library API; derive ownership from the verified UID/server account mapping, never a submitted email. Replace the client’s local login flag as the authority and attach tokens to all requests, including direct fetch calls.
2. Establish canonical personal photo records with stable IDs, provider file IDs, ownership, and content revisions. Preserve existing files and correctly map legacy IDs; audit duplicate IDs and same-name overwrites. `server/legacy/library.js` currently generates a new `photoId` on each upload, so replacement must explicitly retain canonical identity and increment revision.
3. Supply a server-authorized byte-fetch operation for indexing. Resolve storage from a canonical photo record; do not accept arbitrary URLs or paths. Respect byte/time/decode limits, allowed hosts, redirects, and private-file delivery. The new event-storage adapter is not yet a personal-library adapter.
4. Ensure edited/same-name uploads notify the same indexing lifecycle as new uploads. Migrate filename-based preset references to stable IDs, or provide a tested server compatibility mapping before exposing visual search within saved slideshows.

Reuse the identity/privacy foundations from `COLLABORATIVE_EVENT_ALBUMS_PLAN.md` where already implemented. Visual search does not depend on shipping collaborative events.

## 3. Processing decision and architecture

Use **multimodal embeddings**: encode photo pixels once and encode each submitted description into a compatible vector space. Search for similar vectors. A text-only embedding of filenames or automatically guessed tags will not deliver the requested feature.

| Processing option | User-facing meaning | Recommendation |
| --- | --- | --- |
| Off | Search filenames and collections; no photos or queries sent for visual analysis | Default and permanent fallback |
| Managed cloud model | Albumio sends reduced photo copies and submitted descriptions to a named processor | Recommended MVP, subject to quality, cost, region, and retention checks |
| Model operated by Albumio | Analysis runs on Albumio-operated servers, still using hosting/storage infrastructure | Evaluate later if managed processing is unsuitable; requires model hosting and operational capacity |
| On this device | Analysis and index remain on the device; performance and availability vary | Future option; do not display a nonfunctional choice |

Implement one production backend initially, behind a provider interface (`embedImage`, `embedText`, model identity, dimensions, input limits). Never switch provider or region automatically during an outage.

**Initial managed candidate:** Google Cloud’s `multimodalembedding@001`, using 512-dimensional image and text vectors. Its documented inputs include English text with a 32-token limit and images resized to 512×512; image/text vectors share a semantic space. Prototype with metadata-free JPEGs bounded to a 512-pixel longest edge, and test alternate aspect-preserving preprocessing when quality warrants it. Pin the model, dimension, preprocessing version, and region; confirm availability before deployment. [Google multimodal embedding documentation](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/embeddings/get-multimodal-embeddings).

Validate the candidate on Albumio’s examples before committing to it. The adapter must enforce the actual token budget and reject overly long descriptions with a helpful message; character count alone is insufficient. If reliable input-limit enforcement or retrieval quality is inadequate, select a better supported multimodal model during the prototype and update the disclosure before rollout. Do not silently truncate or translate queries.

Use Firestore for canonical metadata, processing jobs, preferences, and vectors if the Firebase foundation is completed. Run nearest-neighbor queries through the backend with an owner/scope prefilter and the required composite vector indexes. Firestore supports server-side Node.js vector search and prefilters; it does not generate embeddings itself or provide vector realtime listeners. Use polling only while the status UI is open. Verify query/index behavior against a staging Firestore database; a memory fake is insufficient. [Firestore vector search](https://firebase.google.com/docs/firestore/vector-search).

ImageKit continues to store photo bytes. A separate durable worker processes jobs; the web request does not wait for inference. Use server credentials and least-privilege IAM. No model keys, vectors, storage paths, or embeddings are returned to browsers.

For a later self-operated option, benchmark a supported image/text model and review its license and deployment guidance. CLIP is a useful evaluation baseline, but its published model card calls for task-specific testing and documents deployment/language limitations; it is not an automatic production substitute. [CLIP model card](https://huggingface.co/openai/clip-vit-base-patch32).

## 4. Consent, exclusions, and deletion

The first **Photo contents** selection opens a setup dialog. Name the actual provider and processing region, explain what leaves Albumio, identify where the index is stored, and show the choices before any job is queued. Example copy, to be finalized after deployment configuration is verified:

> Find photos by describing what you see. Albumio sends smaller copies of the photos you choose and your submitted search descriptions to Google Cloud for analysis. We store a private visual search index for your account. Processing runs in [configured region]. This does not change who can view your photos.

Replace the region placeholder with verified information; if storage and processing regions differ, disclose both. Explain that removing EXIF does not hide information visible in the pixels. Never say “on your device”, “anonymous”, or “end-to-end encrypted” for this architecture. Embeddings are sensitive derived photo data, not anonymized records.

Google documents a restriction on training without customer permission/instruction, but retention depends on the service and enabled features. Verify the exact embedding endpoint, contractual terms, request logging, and operational retention before publishing a no-training or zero-retention promise. Do not assume one implies the other. [Google data governance](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/data-governance).

Settings and lifecycle rules:

- **Enable:** record disclosure version, provider/region, owner, timestamp, and a consent generation. Existing-photo scope and future-upload choice are explicit; no retrospective whole-library backfill by default.
- **Pause processing:** stop new job claims/provider calls, keep completed vectors searchable, and label that behavior. Already dispatched requests may finish; check current state before storing outputs.
- **Exclude a photo:** deny visual results immediately, invalidate its work, and queue derived-data deletion. It remains in ordinary search and the library.
- **Turn off and remove data:** immediately block visual queries/publication, increment consent generation, cancel outstanding work, and purge vectors, jobs containing derived payloads, and search caches. Keep original photos. Re-enabling starts with new consent and cannot revive old jobs.
- **Delete photo/account:** enforce the same immediate denial, followed by idempotent cleanup. Restoring a backup must reapply consent/deletion tombstones before serving or restarting jobs.

Target active-store removal within 24 hours with a monitored retry queue; distinguish “removal requested” from “removed”. Define actual backup expiry and provider retention in the launch runbook and privacy page. Do not claim immediate deletion from every system.

Do not store raw queries in analytics or logs, including at proxies/error trackers. POST search text in a body rather than a URL. Keep any query-vector cache in bounded memory, scoped by owner, consent generation, and model, with a short TTL; no search history in the MVP. Operational metrics contain counts/timings/error categories, not photos, filenames, URLs, vectors, or descriptions.

## 5. Search experience and result behavior

Keep the toolbar compact with an accessible mode selector beside the existing input. **Name & collection** retains instant matching and current sorting. **Photo contents** changes the placeholder to `Try “red canoe” or “dog on the beach”` and uses Enter or a labeled Search button. Send only submitted descriptions, not every keystroke; this avoids unnecessary disclosure and inference cost.

Visual results use the existing grid, Fit/Crop toggle, preview, and slideshow. Default sort is **Best match**; an explicit Name A–Z/Z–A sort reorders the current returned candidates only and says so. Applying a saved slideshow restricts candidates to that slideshow, while result order is relevance unless the person selects saved order. Clearing search restores the normal scope/order. Selection remains independent of filtering.

Treat collection OR filters and slideshow membership as constraints on retrieval, not a filter applied only after selecting global top results. Show scope and index coverage: `Possible matches in Summer trip · 84 of 120 eligible photos ready`. Excluded photos are counted separately in settings. Do not show a total match count that has not actually been computed.

Suggested states:

- Off: explain setup with **Enable visual search**, plus immediate access to ordinary search.
- Preparing: show ready/pending/failed counts; allow searching the ready subset and viewing all photos.
- Results: label **Possible matches** and explain that details can be missed. Avoid confidence percentages or fabricated “recognized tags”.
- Empty: `No close matches found. Try a simpler description or search by name.` Distinguish this from no indexed photos.
- Failure: retain typed text and filters, provide Retry and an explicit switch to ordinary search. Do not silently present filename results as visual results.

Cancel/ignore stale responses on new submission, scope change, consent change, or logout. Use polite live announcements without repeated progress chatter. Verify keyboard use, focus restoration, 360–1440px layouts, and both color schemes.

## 6. Data contracts and reliable indexing

| Record | Minimum fields |
| --- | --- |
| Canonical photo | `photoId`, `ownerUid`, storage reference/file ID, name, collection, `contentRevision`, deletion state, timestamps |
| Visual preferences | `ownerUid`, enabled, processingPaused, autoIndexNew, provider/model/region, disclosure version, `consentGeneration`, removal status |
| Per-photo eligibility | owner/photo ID, included/excluded, current revision, pending/processing/ready/failed/removing state, safe error code |
| Vector document | owner/photo ID, vector, dimension, model/preprocessing versions, content revision, consent generation, scope metadata |
| Durable job | deterministic photo/revision/model/generation key, state, attempts, lease expiry, next attempt, timestamps; no raw photo bytes |
| Cleanup/tombstone | owner/photo or consent generation, deletion time, pending cleanup targets, attempts/completion |

Use a durable queue or Firestore job records with transactional leases, bounded concurrency, retry backoff, dead-letter state, and a reconciliation process. Never rely on an in-process array or a timer surviving a server restart.

On a completed upload or pixel replacement, transactionally update canonical revision/eligibility and enqueue work when current consent permits it. A worker rechecks consent and photo state, fetches bytes using the server adapter, safely decodes/orients/re-encodes to metadata-free JPEG, calls the model, and validates finite vector values/dimension. Keep temporary derivatives in bounded memory or restricted temporary storage and remove them on success/failure. Never send originals, names, email, EXIF, or permanent ImageKit URLs to inference.

Before publishing, transactionally verify the photo still exists, inclusion is unchanged, consent generation/model match, revision is current, and the job lease is owned. Reject stale output from an overwrite, exclusion, logout-related account deletion, or consent withdrawal. Make retries idempotent; acknowledge that an uncertain provider response may incur duplicate inference cost even when only one index write is published.

Rename/collection move updates metadata and scope without regenerating vectors. Edited pixels invalidate the old vector immediately and queue the new revision. Delete removes eligibility immediately and cleans the vector later. A reconciliation scan repairs missed enqueue/cleanup work and expired leases without resurrecting tombstoned records.

Never mix different model versions/dimensions. Model upgrades build a separate versioned index under existing compatible consent, test quality, then switch atomically; changing provider/data handling requires renewed disclosure/consent. Limit retained duplicate indexes and delete the old version after cutover.

## 7. API and retrieval rules

All routes require a verified host principal; guests cannot use personal-library search. Preferences, IDs, and scope are owner-authorized server-side.

| Route | Purpose |
| --- | --- |
| `GET /api/visual-search/settings` | Disclosure/configuration, consent, and coverage status |
| `PUT /api/visual-search/settings` | Enable with disclosure version; set future-upload choice or pause |
| `POST /api/visual-search/index` | Include explicit owned photo IDs, or an explicitly confirmed bounded scope; queue processing |
| `PATCH /api/photos/:photoId/visual-search` | Include/exclude an owned photo; exclusion immediately denies visual retrieval |
| `DELETE /api/visual-search/data` | Disable and initiate idempotent derived-data removal; return operation/status |
| `POST /api/visual-search/retry` | Retry eligible failed jobs under current consent and quotas |
| `POST /api/photos/search` | Submit description, validated scope, and bounded result options |

Return safe photo records, stable IDs, coverage, retrieval version, `hasMore`, and a short-lived opaque pagination token. No vectors or unrestricted original URLs. Keep the existing authenticated metadata search path available.

Search sequence:

1. Validate consent, input budget, collection/slideshow scope, and account request quotas before inference. Whitelist fields; ignore client-supplied ownership, model, vector, or storage reference.
2. Encode the description using the same model/version/dimension as ready images.
3. Retrieve candidates with owner, eligibility/generation, model, and scope prefilters. Implement and test the necessary composite indexes. For slideshow-ID/filter sets exceeding Firestore query limits, use bounded partitioned queries and merge by distance, with documented limits; do not search globally then discard out-of-scope results.
4. Revalidate canonical ownership, deletion, inclusion, content revision, and current consent before returning media. Do not leak unauthorized counts or result-cache entries. Retry/fill from additional scoped candidates where stale records reduce a page.
5. Rank by similarity with stable ID tie-breaking. Calibrate a conservative weak-match policy on held-out examples; similarity is not a probability and no universal confidence threshold should be invented.

For MVP, cap retrieval to 200 candidates per submitted query and display 40 at a time. Store only authorized candidate IDs/order in a short-lived server result cache bound to owner/scope/model/generation; paginate with an opaque token and reauthorize every page. If capped, label `Showing the best 200 possible matches`, not `200 total matches`. Cache expiry prompts a fresh search. Prototype this bounded approach against expected library sizes before rollout.

Use 401 for invalid sign-in, generic 404 for another owner’s IDs, 409 for disabled/stale configuration, 413/422 for invalid input, 429 for quota, and 503 for provider/index unavailability. Empty results are a successful response, never a disguised outage.

## 8. Implementation phases and file map

### Phase A — integrate foundations and validate the approach

- Reinspect `server/index.js`, `auth/`, `db/`, `legacy/`, `storage/`, and any newly completed application factory/routes. Finish auth integration and canonical personal-photo storage without rebuilding completed event work.
- Update `client/src/api.js`, Login/auth state, and direct callers to use verified authentication. Preserve current library access through tested legacy mapping.
- Add stable IDs/revisions to `useLibraryImages.js`, grid/preview selection, uploader/editor saves, and preset compatibility.
- Build a disposable prototype with licensed or explicitly consented fixtures, never silently use production photos. Measure retrieval quality, provider input limits, region availability, latency, and current pricing. Record the selected model/dimension/preprocessing and privacy disclosure.

Exit: spoofed emails cannot access libraries; identity survives rename/replacement; the prototype retrieves the two requested examples from plausible distractors. Provisioning/billing is a separate rollout decision after the result is reviewable.

### Phase B — consent and durable processing

- Add proposed backend modules `search/preferences.js`, `search/jobs.js`, `search/worker.js`, `search/providers/google.js`, `search/photoIndex.js`, and `routes/visualSearch.js`; adjust paths to the integrated server structure.
- Extend `server/config.js` with feature flag, model/region/dimension, concurrency, daily budgets, retention, and worker settings. Reuse bounded image-processing primitives without changing upload output formats accidentally.
- Add indexes/rules/IAM, lease recovery, cleanup, and reconciliation. Use a fake provider for deterministic tests and no-cost local development.
- Add client `components/Search/VisualSearchSettings.js`, `IndexingStatus.js`, and a reusable settings dialog entry. Include explicit existing-photo selection, future choice, exclusion, pause, and removal progress.

Exit: no inference without consent; pause/exclude/disable races cannot publish stale data; restart/retry and removal complete safely.

### Phase C — library search integration

- Add backend `search/query.js`, scoped vector retrieval, result cache/pagination, canonical revalidation, and rate limiting.
- Add client `components/Search/useVisualSearch.js`; extend `api.js` to compose caller cancellation with timeout rather than discarding a caller’s signal.
- Update `Album.js` and `LibraryToolbar.js` with modes, submission, coverage, best-match sort, scoped results, and stale-response protection. Adapt `PhotoCard.js`/`Preview.js` with an owned-photo indexing/exclusion control; keep selection, slideshow, editing, and ordinary search working.

Exit: text descriptions return actual visual matches; filters/slideshows constrain retrieval; failures remain clear; both themes and phone layouts work.

### Phase D — controlled launch and follow-ups

- Launch behind `VISUAL_SEARCH_ENABLED`, first with internal consenting accounts and limited budgets. No automatic backfill or automatic new-upload processing.
- Ship a privacy/data-flow page and support runbook covering cost caps, provider failures, deletion lag, backups, model upgrades, and rollback. Update homepage claims only after the feature works.
- Later, integrate events by reusing current event `canView` checks for every search/page/media request. Upload-only guests receive no search access, counts, or suggestions. Contributors need clear processing disclosure and an exclusion policy before the host can index their photos; do not inherit personal-library consent.

## 9. Verification and launch criteria

Use deterministic fake-provider tests for authorization, state, and retries, plus a small budgeted staging integration suite for actual vectors/indexes. The current backend test script is a placeholder: establish a real test harness. Do not claim memory-store tests verify Firestore vector queries.

1. **Quality:** curate at least 200 licensed/consented photos and 40 judged queries, including red/blue canoes, dogs on beaches versus indoors, small objects, low light, portraits/landscapes, crops, confusing backgrounds, and no-match queries. Separate threshold tuning from held-out evaluation. Proposed gate: a relevant photo appears in the top five for at least 85% of answerable held-out queries; publish category failures rather than claiming perfect recognition.
2. **Privacy:** no photo/query inference while off; only explicitly included photos processed; future uploads follow their separate choice. Inspect real outbound payloads and logging. Exclude/disable/delete during active inference never publishes or serves obsolete data; cleanup survives failure/restart.
3. **Isolation:** another owner’s IDs/scopes/pagination tokens never return records, media, counts, or vectors. Guest tokens fail personal routes. Recheck every page after consent withdrawal or photo deletion.
4. **Lifecycle:** rename/move requires no inference; pixel replacement reindexes once per revision; late old jobs cannot overwrite new vectors; repeated retries do not duplicate index records; signed media expiry refresh preserves viewer/slideshow behavior.
5. **Search:** filename mode unchanged; visual mode respects collection OR and slideshow scope, supports sparse-ready libraries and no close matches, and does not substitute metadata matches on failure. Test model/token limits, out-of-order responses, and pagination expiry/caps.
6. **Experience:** keyboard/screen-reader controls, focus, phone widths, both themes, reduced motion, and partial processing states are verified. Proposed warm-search target: p95 under three seconds at representative 2,000-photo libraries; measure against the chosen hosting/provider setup before promising it.
7. **Operations:** enforce daily image/query limits and a global spend ceiling; stop dispatching when exhausted and leave ordinary search operational. Estimate initial backfill + new/replaced images + submitted queries + retries + vector reads/storage + worker/egress cost using current rates. Monitor queue age, ready coverage, error rates, inference latency, cleanup age, and spend without content telemetry.

Done means a documented, consented visual-search flow with safe ownership, reliable indexing/removal, measurable retrieval quality, and the existing library/editor/slideshow intact. Deliver frontend/backend commits, configuration/index instructions, sample-data tests, responsive screenshots, and a rollout/rollback runbook. Disabling the feature must stop inference without undoing authenticated access or disabling requested deletion.
