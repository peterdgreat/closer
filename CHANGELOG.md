# Changelog

## V0.2 (in progress)

- Added a multi-select Memory Inbox entry point alongside individual Add Memory.
- Added EXIF capture-date suggestions for supported JPEG/PNG/WebP images, with file modification time and current-time fallbacks.
- Added deterministic same-day photo grouping with a 90-minute gap and an eight-photo limit; videos remain individual memories.
- Added lightweight review for date correction, removal, optional captions, splitting, and same-day photo-group combining.
- Added probable duplicate warnings based on size, MIME type, and nearby existing capture date; duplicates are never silently skipped.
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
