# Closer Architecture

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

Duplicate detection is intentionally probabilistic. Within the selected set it uses MIME type, byte size, modification time, and proposed capture time. Against existing memories, an authenticated endpoint compares byte size, MIME type, and an occurred-at window of 36 hours for the selected child. It does not hash media, rely on filenames, or silently skip anything. A match is shown as a warning and remains selected unless the parent removes it.

### Queue and upload lifecycle

The authenticated app layout owns an in-memory React queue so it survives Next.js route navigation. Each proposed group is an independently tracked job. At most two groups upload concurrently; files inside each group upload sequentially. This limits simultaneous large buffers and avoids generating presigned URLs for work that is still waiting.

For each file, the browser requests a fresh single-file signed URL immediately before upload from the child-authorized import signing endpoint. The URL lifetime remains the existing ten minutes and the URL is not stored. The signer also returns a server HMAC binding the object key, family, import UUID, MIME type, and byte size; finalization verifies that authorization before creating any rows. The browser uploads directly to private R2 using `XMLHttpRequest`; `upload.onprogress` supplies actual byte progress. A failed file is retried up to two times after the original attempt, with 500 ms then 1 s backoff. Offline work waits for the browser's `online` event. Files already uploaded in a group are retained in memory and are not restarted after an item-level failure.

A group does not create a moment until all its media uploads succeed. The authenticated finalization route verifies parent membership, verifies that the child belongs to the family, checks the date, file limits, family object path, and per-file HMAC, creates the moment, then inserts media rows. On media-row failure it removes the empty moment and best-effort deletes only objects not referenced by any media row. The nullable unique `moments.import_id` makes a repeated finalization idempotent when a committed response is lost; retried objects are discarded if the memory already exists. Failed/ambiguous PUT keys are cleaned through a parent-authorized endpoint that refuses to delete keys already referenced by media. Existing V0.1 moments have a null import id and remain unchanged.

There is no server-side upload-job table. The queue and selected `File` objects remain in memory while Closer stays open, including across in-app navigation. Local storage holds only the number and timestamp of active groups to show an interruption warning after reload; it contains no files, filenames, captions, object keys, signed URLs, or credentials. Browsers do not guarantee that selected file bytes or uploads survive app closure, so users are asked to select interrupted files again. This is not background upload.

### Privacy and authorization

The existing private R2 bucket and short-lived signed upload/view URLs remain in use. The service worker only handles same-origin GET requests and bypasses API paths; cross-origin R2 PUTs are not intercepted or cached. `scripts/setup-r2-cors.mjs` permits PUT only from the configured application origin. Import and duplicate endpoints require an authenticated parent, check the child-family relationship, and keep object keys family-scoped. Migration `0006_moment_child_family_guard.sql` enforces child-family consistency in PostgreSQL for direct inserts as well.

No selected file is sent to an AI service. Duplicate checks send only size, MIME type, and proposed timestamps. The existing API signer checks parent family membership before signing; finalization additionally checks the child belongs to that family.

### Video and browser limitations

The current supported-video cap remains 80 MB. The V0.2 queue adds real browser upload progress and bounded concurrency but does not transcode or downscale videos. Client-side transcoding was not introduced because there is no tested device/browser performance baseline, particularly for iOS Safari. The current Memory Lane video tile still uses the original signed video and does not persist a generated poster. Video delivery remains a direct private R2 object, not adaptive streaming.

The R2 CORS configuration includes PUT, but live R2 uploads, playback, and mobile Safari/Android behavior were not exercised in this environment. Upload-duration, throughput, and memory measurements for representative media sets remain outstanding; no benchmark values are claimed.

## Existing V0.1 architecture

Memory Lane chronology is based on `moments.occurred_at`, not `created_at`; see `lib/memory-lane.ts` and `DESIGN.md`. Existing Supabase RLS protects family rows, signed R2 views are issued only for stored family object keys, and the service worker avoids private APIs and media caching.
