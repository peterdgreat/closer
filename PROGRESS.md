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
- A new Supabase development project, `closer-dev` (`debpcenjaunsnslocgpm`), was created under Closer Family in `eu-west-1`. The existing eight migrations and `restrict_function_permissions` are applied. All nine application tables have RLS enabled.
- Hosted transaction checks passed for family creation, invitation acceptance, and membership-scoped memory visibility. All synthetic verification rows were rolled back.
- The app is connected through ignored local environment files and the sign-in page loads on the cloud desktop at `http://localhost:3000/login`. Supabase reports email authentication enabled and Google authentication disabled. The user authorized a sign-in email, but the secure email-entry prompt was declined. Email delivery and a full browser sign-in remain unverified.
- R2 is activated in the selected Cloudflare development account, `GPT shared` (`f3c991e16e6ba869cc0cd8dd81f48998`). The `closer-dev-media` bucket was created with Standard storage and a Western Europe location hint. Public managed-domain access is disabled and no custom domains are attached.
- Bucket CORS permits GET, HEAD, and PUT from `http://localhost:3000` and `http://127.0.0.1:3000`. A read/write token named `closer-dev-media-preview` is scoped to this bucket. Its S3 credentials are configured in ignored local development environment files.
- Signed upload and signed download tests returned HTTP 200 and matching content. An unsigned request was rejected, and the disposable verification object was removed. The S3 SDK also listed the bucket successfully. The cloud workspace requires its configured proxy for SDK requests; the running preview uses a workspace-only proxy bootstrap. Full authenticated memory upload and playback remain pending browser sign-in.
- The new function-permission migration removes direct anonymous access to parent/member helpers and direct client execution of the auth trigger. It fixes mutable trigger-function search paths. Security advisors still flag the intentionally callable signed-in helpers and pre-sign-in invite preview. Review guidance is available at https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable and https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable.
- Check the actual development database's migration history before applying migrations. Repository migrations extend through `0008_media_preview.sql`.
- Reconcile the documentation with the current implementation. `ARCHITECTURE.md` describes count-only interruption storage, while the code now persists upload metadata and, when possible, file bytes in IndexedDB. It also describes video posters and image derivatives as absent, though these paths exist in the code.
- Review import finalization and cleanup under concurrent retries. Moment and media rows are currently written in separate operations.
- Validate long-lived signed-media refresh, upload recovery, and video playback on iOS Safari and Android devices.
- The current family helper selects a preferred family and the earliest child. Review whether family and child switching belong in the next product milestone.

GitHub tracks the saved source. Laptop-only changes remain outside this review until they are pushed.
