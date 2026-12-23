# Closer V0.1.4 Design Notes

## V0.2 Memory Inbox

The Add Memory route keeps the existing individual flow and offers a separate Choose from Library path. The inbox reviews proposed memories as dated groups, shows only a small grid of lazy-loaded previews, and keeps corrections optional. Each group can be split or combined with the next same-day photo group when it stays within the existing media limit. Video groups remain separate.

Upload progress is a compact shell-level surface, not a blocking dialog. It reports byte progress from the browser's upload event, pauses visibly while offline, and explains that a full browser close may interrupt selected files. Buttons and date controls retain visible focus and touch-sized hit areas.

## Memory Lane

Completed imports do not reload Memory Lane automatically. Each completion increments a polite live notice with an explicit “Refresh Memory Lane” button; the parent chooses when to load the new memories and updated period counts. Other family members with Memory Lane open receive the same notice through a 30-second authenticated count check; it does not include media details and does not refresh their timeline.

The `/home` route remains the authenticated memories entry point, but its visual language is now a chronological journey. `lib/memory-lane.ts` derives chapters from the child's date of birth and each memory's `occurred_at` value:

- `The beginning` for memories on the birth date
- `First week` and numbered week chapters for early memories
- Numbered month chapters as the child grows

Chapters are displayed newest first while each chapter's memories remain ordered by `occurred_at`. The subtle rail is decorative; the chapter title, age, and date range provide the accessible chronology.

The sticky period navigator uses the authenticated `/api/moments/periods` endpoint for year/month/media-item counts based on each moment's `occurred_at`. Badges count the individual photos and videos displayed in Memory Lane, not grouped moment rows. Selecting a period updates `/home?year=YYYY&month=M`, loads that period if it is outside the current page, and scrolls to its chapter. Intersection observation updates the URL while the user browses manually. Empty months are omitted from the picker.

Older memories load automatically through an intersection sentinel before the end of the visible story. The continuation query uses `occurred_at DESC, id DESC` with a compound cursor, merges by moment id, and keeps existing content visible if a request fails. A delayed photo-grid skeleton avoids flicker on fast connections; a focusable fallback control remains available for keyboard and assistive-technology users.

## PWA installation

The authenticated app shell mounts an optional `InstallCloserPrompt`. It waits for a meaningful visit, respects a seven-day local dismissal cooldown, detects standalone mode, uses the browser install event where available, and provides accurate Safari/iOS manual instructions otherwise. The service worker uses a conservative static-resource-only cache and intentionally excludes private API, auth, and signed media traffic.

## Composition

`Timeline` chooses a deterministic composition from chapter size. A single memory receives a full-width frame, two memories use a balanced split, three or more memories use a larger first memory with supporting tiles, and larger chapters continue in a stable three-column layout on desktop. Existing `MomentCard` behavior remains responsible for private media, reactions, comments, edit, and delete actions.

## Viewer

The existing dark media viewer remains the immersive surface. Memory context shows the child, historical age, occurred date, caption, and uploader detail. Reactions and comments remain secondary controls; comments are only expanded when requested.

## Responsive and accessibility decisions

- The rail is understated and does not carry meaning by itself.
- The child name, age, chapter title, and dates remain real text headings.
- Existing keyboard focus styles, button semantics, dialog behavior, signed media authorization, and pagination are preserved.
- Mobile keeps photos wide and chapter metadata compact; desktop gains the larger hero composition.

## Sprint 6 viewer and controls

Each Memory Lane tile carries the media ID it represents. The viewer tracks that
ID through reordering, navigation and link renewal. An unavailable item must
never be replaced by another photo. A native dialog keeps the viewer above the
navigation and restores focus to its source. Nested edit and delete actions
return focus to the action that opened them.

Keep Nunito for controls and Fraunces for album headings. On cream, small
action text uses dark terracotta (6.61 to 1). White text on the primary button
is 5.06 to 1. Field borders and placeholders use opaque ink on white (6.35
to 1). Preserve 48 px shared buttons and at least 44 px compact targets.
Respect reduced motion for transitions, skeletons and timeline jumps.

Test a three-photo memory by opening each tile with touch and keyboard. Move
between items, reorder or remove the selection, retry a failed link and close
with Escape. Check the source tile still has focus without a page jump. At
large text sizes, verify comments and actions remain reachable by scrolling
the details panel. Include eight media items, a long name and a failed post.
