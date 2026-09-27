# Database Notes

## Existing V0.1 media model

A memory is one row in `public.moments`, with family and child ownership, optional caption, canonical `occurred_at`, and independent `created_at`. Its media are rows in `public.media` linked by `moment_id`; rows store a private R2 `object_key`, image/video kind, MIME type, byte size, and order. Memory Lane queries and period navigation use `occurred_at`.

Existing RLS remains enabled for moments and media. Parents may create moments in their family; media keys are checked against the family path by a database trigger. Existing soft deletion, editing, reactions, comments, and V0.1 rows are unaffected.

## Migration 0006

`supabase/migrations/0006_moment_child_family_guard.sql` makes two backward-compatible changes:

- Adds nullable unique `moments.import_id`. V0.1 rows remain `NULL`; V0.2 uses a random UUID per proposed memory group so finalization can be retried without creating a duplicate moment.
- Adds a trigger that rejects moment inserts/updates when `child_id` does not belong to `family_id`. This closes a cross-family consistency gap in the original schema, including for inserts outside the new API route.

Per-object upload authorizations are HMAC-signed with the existing server-only R2 secret and verified before finalization. These short payloads are not database rows; the database continues to store only successfully finalized moments and media.

## Migration 0007: exact content fingerprints

`supabase/migrations/0007_media_content_hash.sql` additively adds nullable `media.content_hash` (64 lowercase hexadecimal SHA-256 characters) and nullable `media.hash_algorithm` (`sha256`), with checks requiring both fields to be null or both valid. Existing production media remains null. The partial index `media_family_content_hash_idx` covers `(family_id, content_hash)` only when a hash exists. There is deliberately no unique constraint, global or scoped; exact media may be intentionally reused in another moment or child's lane.

New bulk and individual Add Memory flows compute SHA-256 before upload and finalize new media with the fingerprint only after successful R2 transfer. Duplicate queries first scope to the authenticated family, then resolve matching moments for the requested child; RLS stays enabled and no service-role client is used. Hashes are not returned to the UI or placed in URLs. Existing unhashed media cannot be confirmed as duplicates until an optional backfill is designed and run; no backfill is included or performed.

No upload-batch/job table or duplicate-fingerprint table is added. Transient file-backed job state stays client-side because this PWA cannot guarantee durable access to selected file bytes after browser closure. Local storage records only a pending count and timestamp for interruption messaging.

Apply migration 0007 to development/staging before testing the feature. Because this repository's CLI migration history has previously differed from remote timestamped history, verify the exact target and pending migration list before using `db push`; applying this file's additive SQL through the correct project's SQL Editor is an alternative. Do not repair or rewrite remote migration history solely to apply this migration. This environment has not applied 0007 or tested production RLS/data behavior; verify against development/staging before deployment.
