# Changelog

## Unreleased

- Bound image and video preview decoding and video seeking to eight seconds per wait so a missing browser event lets memory finalization continue without that optional preview.
- Wait for a decoded video frame before drawing previews and reuse the first frame when the seek position is zero.
- Release media event listeners, timers, and object URLs after failures, and skip preview generation when a canvas context is unavailable.
- Added regression coverage for stalled decoding, stalled or failed seeking, zero-duration video, unavailable canvas contexts, and successful previews.

## V0.2.2

- Replaced metadata-based duplicate guesses with incremental SHA-256 fingerprints computed before upload.
- Detects exact repeats within a selected batch and already fingerprinted media in the active child's family-scoped archive.
- Defaults exact duplicates to skipped while allowing per-item Add anyway.
- Applies the same pre-upload check to individual Add Memory and bulk Memory Inbox; both use the existing signed upload/finalize queue path.
- Added nullable fingerprint columns and a family-scoped partial index; historical media remains compatible with null hashes.
- Existing media is not backfilled automatically. Cropped, edited, recompressed, or screenshot copies are outside exact duplicate detection.

## V0.2 (in progress)

- Added a multi-select Memory Inbox entry point alongside individual Add Memory.
- Added EXIF capture-date suggestions for supported JPEG/PNG/WebP images, with file modification time and current-time fallbacks.
- Added deterministic same-day photo grouping with a 90-minute gap and an eight-photo limit; videos remain individual memories.
- Added lightweight review for date correction, removal, optional captions, splitting, and same-day photo-group combining.
- Added the initial metadata-based duplicate heuristic; replaced by exact SHA-256 matching in V0.2.2.
- Added a two-group concurrent upload queue with per-file presigned URLs, real XHR progress, bounded retries, offline waiting, and partial batch success.
- Added idempotent server finalization, cleanup on partial finalization failure, and a child/family ownership trigger.
- Added limited local interruption recovery metadata; selected file bytes cannot be restored after closing the browser.
- Added upload architecture and schema documentation.
- Video transcoding, generated posters, true background uploads, and real-device throughput measurements remain unverified or out of scope.

## V0.1.4

- Reframed the primary memories experience as Memory Lane.
- Grouped memories into deterministic age chapters based on `occurred_at` and the child's date of birth.
- Added a subtle chronological rail and beginning/week/month chapter markers.
- Added stable hero, split, and grid compositions for chapter media.
- Reworked the child header around present age, birth date, and Add memory.
- Kept historical age context inside the immersive memory viewer rather than on every gallery tile.
- Added URL-addressable year/month navigation with scroll-synchronized active periods.
- Added authenticated period metadata loading so older months can be opened without loading their media first.
- Replaced manual older-memory pagination with prefetching infinite scroll and stable timestamp/id cursors.
- Added inline continuation retry, delayed gallery skeletons, and a quiet story-beginning marker.
- Added PWA manifest metadata, standalone display, installable icons, conservative service-worker caching, and optional install prompts with iOS guidance.
- Preserved pagination, private signed media, editing, deletion, reactions, and comments.

Known limitations:

- Home and Memory Lane remain the same `/home` experience in V0.1.4; a separate emotional home entrance is deferred.
- Media thumbnails still use signed original URLs because the current R2 pipeline does not provide derivatives.
- Photo metadata/EXIF capture-date suggestions are not implemented.
