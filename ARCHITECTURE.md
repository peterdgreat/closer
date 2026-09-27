# Closer Architecture

## V0.2.2 Exact Duplicate Protection

Selected supported files are fingerprinted before archive lookup or R2 upload using SHA-256 from `@noble/hashes`. Hashing reads one 1 MiB `File.slice()` at a time, processes files sequentially (one hash in progress), and yields to the browser every four chunks. The review reports progress once per completed file, not per chunk. This avoids allocating a full-file `ArrayBuffer` for large videos and bounds extra hash memory to approximately one chunk. The current supported video-size limit remains 80 MB. Mobile CPU/battery and large-batch throughput have not been benchmarked here.

Identical byte streams are exact duplicates irrespective of filename, modification date, EXIF date, or proposed `occurred_at`. SHA-256 and algorithm name are attached to a successful media row only when the normal import finalizer commits it. The import signer HMAC binds the hash and algorithm to import UUID, family, object key, MIME type, and byte size. Failed jobs do not create fingerprint rows. The database does not globally uniquify hashes; the same media can be intentionally added to separate moments or children.

Media added from the existing Edit Memory flow also receives a fingerprint only after its signed R2 PUT has succeeded. If the follow-up fingerprint update fails, the media remains with a null hash and the UI warns that exact duplicate checks may not yet recognize it; it does not ask the parent to re-upload a successful file.

The authenticated duplicate-check POST accepts at most 200 hashes per request and the client chunks larger sets. It verifies family membership and child-family ownership, queries only hashes within that family, and returns a match only when its moment belongs to the requested child and is not deleted. Results contain only the matching memory id and `occurred_at`. No hash lookup is available across families. Batch repeats are detected locally from the same SHA-256 and default to skipped. Archive matches also default to skipped; each can be added anyway. On lookup failure, the parent can retry or explicitly continue without archive checking; batch repeats still default to skipped. Both bulk Inbox and individual Add Memory check before entering the upload queue.

Migration `0007_media_content_hash.sql` adds nullable `media.content_hash` and `media.hash_algorithm`, a format/pair check, and a partial `(family_id, content_hash)` lookup index. Existing media stays `NULL`; duplicate checking recognizes only fingerprints already stored and does not claim historical unhashed files are unique. No historical backfill is run. A future resumable maintenance job may read private R2 objects in bounded batches and update only null fingerprints. R2 ETags are not used as SHA-256 because their semantics are not guaranteed to match content hashes for all upload modes.

This detects exact byte duplicates only. Cropped, edited, recompressed, metadata-rewritten, WhatsApp-compressed, or screenshot copies may not match. Perceptual hashing and AI are out of scope.

## V0.2 Memory Inbox

The Memory Inbox is a parent-only extension of the existing Add Memory route. `/moments/import` receives only files explicitly chosen by the parent. `lib/memory-import.ts` validates supported JPEG, PNG, WebP, MP4, WebM, and MOV files and proposes groups; it does not scan device libraries or transmit file contents for analysis.

When a memory is finalized, the uploader's open Memory Lane receives an in-browser completion event. Other family members' open Memory Lane pages poll `/api/moments/updates` every 30 seconds while visible. The endpoint verifies family membership and child-family ownership and returns only a count of newly created moments since the page's baseline. Both paths present the same opt-in refresh notice; neither changes the timeline until the user presses “Refresh Memory Lane.”

### Metadata precedence

1. For supported images, `DateTimeOriginal`, then `CreateDate`, then `MediaCreateDate` from embedded EXIF metadata.
2. The file's `lastModified` timestamp when embedded image metadata is missing or invalid. This is a modification-time fallback, not asserted to be a reliable capture timestamp.
3. Current time only if the browser supplies no usable file date.

An EXIF timezone offset is applied when present; an EXIF wall-clock time without an offset is interpreted in the device's local timezone. Dates are suggestions and can be changed in review. Video metadata uses the file modification-time fallback; browser media metadata is not a sufficiently reliable capture-date source in the current implementation.

### Deterministic grouping

Items are sorted by proposed capture timestamp. Photos may join the current photo group only when they are on the same local calendar day, no more than 90 minutes after the previous item, and the group has fewer than eight photos. Videos are each proposed as an individual memory and break adjacent photo groups. The eight-photo cap matches the existing moment UI/API limit. Review supports removing items, changing a group's date, splitting a group, combining the next same-day photo-only group where it stays under the cap, and adding an optional caption.

Exact duplicate behavior is described under V0.2.2 above. Capture timestamps continue to drive memory grouping only; they are not part of content identity.

### Queue and upload lifecycle

The authenticated app layout owns an in-memory React queue so it survives Next.js route navigation. Each proposed group is an independently tracked job. At most two groups upload concurrently; files inside each group upload sequentially. This limits simultaneous large buffers and avoids generating presigned URLs for work that is still waiting.

For each file, the browser requests a fresh single-file signed URL immediately before upload from the child-authorized import signing endpoint. The URL lifetime remains the existing ten minutes and the URL is not stored. The signer also returns a server HMAC binding the object key, family, import UUID, MIME type, byte size, and content fingerprint; finalization verifies that authorization before creating any rows. The browser uploads directly to private R2 using `XMLHttpRequest`; `upload.onprogress` supplies actual byte progress. A failed file is retried up to two times after the original attempt, with 500 ms then 1 s backoff. Offline work waits for the browser's `online` event. Files already uploaded in a group are retained in memory and are not restarted after an item-level failure.

A group does not create a moment until all its media uploads succeed. The authenticated finalization route verifies parent membership, verifies that the child belongs to the family, checks the date, file limits, family object path, and per-file HMAC, creates the moment, then inserts media rows. On media-row failure it removes the empty moment and best-effort deletes only objects not referenced by any media row. The nullable unique `moments.import_id` makes a repeated finalization idempotent when a committed response is lost; retried objects are discarded if the memory already exists. Failed/ambiguous PUT keys are cleaned through a parent-authorized endpoint that refuses to delete keys already referenced by media. Existing V0.1 moments have a null import id and remain unchanged.

There is no server-side upload-job table. The queue and selected `File` objects remain in memory while Closer stays open, including across in-app navigation. Local storage holds only the number and timestamp of active groups to show an interruption warning after reload; it contains no files, filenames, captions, object keys, signed URLs, or credentials. Browsers do not guarantee that selected file bytes or uploads survive app closure, so users are asked to select interrupted files again. This is not background upload.

### Privacy and authorization

The existing private R2 bucket and short-lived signed upload/view URLs remain in use. The service worker only handles same-origin GET requests and bypasses API paths; cross-origin R2 PUTs are not intercepted or cached. `scripts/setup-r2-cors.mjs` permits PUT only from the configured application origin. Import and duplicate endpoints require an authenticated parent, check the child-family relationship, and keep object keys family-scoped. Migration `0006_moment_child_family_guard.sql` enforces child-family consistency in PostgreSQL for direct inserts as well.

No selected file is sent to an AI service. Duplicate checks send only SHA-256 fingerprints to an authenticated endpoint scoped to the selected family and child. The normal Add Memory and Inbox flows use the same child-authorized signer and finalizer; the signer checks parent membership before signing and finalization verifies the child belongs to that family.

### Video and browser limitations

The current supported-video cap remains 80 MB. The V0.2 queue adds real browser upload progress and bounded concurrency but does not transcode or downscale videos. Client-side transcoding was not introduced because there is no tested device/browser performance baseline, particularly for iOS Safari. The current Memory Lane video tile still uses the original signed video and does not persist a generated poster. Video delivery remains a direct private R2 object, not adaptive streaming.

The R2 CORS configuration includes PUT, but live R2 uploads, playback, and mobile Safari/Android behavior were not exercised in this environment. Upload-duration, throughput, and memory measurements for representative media sets remain outstanding; no benchmark values are claimed.

## Existing V0.1 architecture

Memory Lane chronology is based on `moments.occurred_at`, not `created_at`; see `lib/memory-lane.ts` and `DESIGN.md`. Existing Supabase RLS protects family rows, signed R2 views are issued only for stored family object keys, and the service worker avoids private APIs and media caching.
