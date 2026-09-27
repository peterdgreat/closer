# Database Notes

## Existing V0.1 media model

A memory is one row in `public.moments`, with family and child ownership, optional caption, canonical `occurred_at`, and independent `created_at`. Its media are rows in `public.media` linked by `moment_id`; rows store a private R2 `object_key`, image/video kind, MIME type, byte size, and order. Memory Lane queries and period navigation use `occurred_at`.

Existing RLS remains enabled for moments and media. Parents may create moments in their family; media keys are checked against the family path by a database trigger. Existing soft deletion, editing, reactions, comments, and V0.1 rows are unaffected.

## Migration 0006

`supabase/migrations/0006_moment_child_family_guard.sql` makes two backward-compatible changes:

- Adds nullable unique `moments.import_id`. V0.1 rows remain `NULL`; V0.2 uses a random UUID per proposed memory group so finalization can be retried without creating a duplicate moment.
- Adds a trigger that rejects moment inserts/updates when `child_id` does not belong to `family_id`. This closes a cross-family consistency gap in the original schema, including for inserts outside the new API route.

Per-object upload authorizations are HMAC-signed with the existing server-only R2 secret and verified before finalization. These short payloads are not database rows; the database continues to store only successfully finalized moments and media.

No upload-batch/job table or duplicate-fingerprint table is added. Transient file-backed job state stays client-side because this PWA cannot guarantee durable access to selected file bytes after browser closure. Local storage records only a pending count and timestamp for interruption messaging.

Apply with the normal migration process (`npx supabase db push`) after configuring a development Supabase project. This environment has not applied the migration or tested production RLS/data behavior; perform that development-database check before deployment.
