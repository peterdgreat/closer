# Closer development status

Reviewed on 17 November 2026 from `main` at `3e77b0be01e4113102c8c68066394786d53c704f`.

## Product and existing implementation

Closer gives parents a private place to share their child's everyday memories with invited relatives. The mobile-first Next.js app uses Supabase authentication and PostgreSQL row-level security, with private media in Cloudflare R2.

The repository includes Google and email-link sign-in, child onboarding, family invitations, parent and relative roles, profile editing, Memory Lane age chapters and month navigation, memory editing and deletion, reactions, comments, and PWA installation support.

Individual Add Memory and bulk Memory Inbox use signed uploads, exact SHA-256 duplicate checks, bounded upload concurrency, retries, and import identifiers for retry recovery. There is also client-side image derivative and video poster generation, server-side image derivative generation, and browser upload persistence.

## First improvement

Optional preview generation could wait indefinitely for image decoding or video seek events after the original file uploaded. Preview waits now time out after eight seconds per event and return no preview on failure, allowing the existing upload flow to continue. Videos use a decoded first frame when a zero seek would produce no event. Timers, listeners, and object URLs are released on completion or failure.

Nineteen regression cases cover successful previews, decode failures and timeouts, seek failures and timeouts, zero-duration videos, and missing canvas contexts.

## Verification and remaining work

- The original baseline passed all 51 existing unit tests, TypeScript checking, linting, and a production build. Lint reports existing warnings and Next.js reports that `next lint` is deprecated.
- With the preview fix, all 70 unit tests, TypeScript and lint checks, and the production build pass. Browser event behavior is simulated in the new unit tests.
- Supabase and R2 runtime credentials are absent from this development workspace. Real sign-in, invitation acceptance, storage access, cross-family RLS behavior, and end-to-end uploads have not been verified here.
- Check the actual development database's migration history before applying migrations. Repository migrations extend through `0008_media_preview.sql`.
- Reconcile the documentation with the current implementation. `ARCHITECTURE.md` describes count-only interruption storage, while the code now persists upload metadata and, when possible, file bytes in IndexedDB. It also describes video posters and image derivatives as absent, though these paths exist in the code.
- Review import finalization and cleanup under concurrent retries. Moment and media rows are currently written in separate operations.
- Validate long-lived signed-media refresh, upload recovery, and video playback on iOS Safari and Android devices.
- The current family helper selects a preferred family and the earliest child. Review whether family and child switching belong in the next product milestone.

GitHub tracks the saved source. Laptop-only changes remain outside this review until they are pushed.
