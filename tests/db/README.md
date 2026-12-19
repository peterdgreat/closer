# Closer CI

Require the **gate** check on main for pull requests and merge queue entries. The gate fails if either application or database checks fail, are skipped or are cancelled. The workflow has read-only repository permissions and no deployment step. Protect the workflow and migrations through code review. A successful build alone does not authorize deployment.

Use Node 22 and run `npm ci`, `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`. No application secrets are required.

## PostgreSQL integration checks

Run from the repository root with Docker and psql installed. Each run requires an empty disposable PostgreSQL 15 cluster. The bootstrap creates cluster roles and models auth.users and auth.uid() for policy testing. Never point it at a shared or hosted instance.

```bash
set -eu
for scenario in fresh upgrade; do
  (
    id=$(docker run --rm -d -p 127.0.0.1::5432 -e POSTGRES_DB=closer_ci -e POSTGRES_PASSWORD=disposable postgres:15)
    trap 'docker stop "$id" >/dev/null' EXIT
    export PGPORT=$(docker port "$id" 5432/tcp | cut -d: -f2)
    export PGPASSWORD=disposable
    for attempt in {1..30}; do
      pg_isready -h 127.0.0.1 -p "$PGPORT" -U postgres -d closer_ci && break
      sleep 1
    done
    bash tests/db/run.sh "$scenario"
  )
done
```

Fresh seeds after all migrations. Upgrade seeds after 0008, then applies later files over existing data. Both use synthetic records and media metadata only. The checks exercise signup triggers, anonymous invitation preview, signed-in acceptance, scope of family reads, removed membership and function permissions. They also check media visibility after soft deletion while the rows still exist. They do not exercise GoTrue, PostgREST, actual storage or browser playback.

## Development promotion

Compare the following read-only query in closer-dev against the filenames in supabase/migrations. The hosted ledger uses generated timestamps for 0001 through 0008 and records qualify_invite_preview as 20261219114147 (repository 20261219000100). Compare names and SQL content before promotion. Never replay these files based on version alone. Development recorded require_live_media as 20261219114714 (repository 20261219120000). Deploy the new invitation page before minimize_invite_preview so older clients do not render a blank inviter name. Verify that valid links show only the relationship and expiry, and expired or consumed links return no preview.

```sql
select version, name from supabase_migrations.schema_migrations order by version;
```

If the permission migration is present, do not replay it. If any version or name differs, reconcile the history before deployment. Review the actual role grants and function search paths after any deployment. Keep the restrictive grants if rolling back the application. Correct permission problems with a reviewed forward migration.

## C04 membership and invitation checks

Apply family_authorization after minimize_invite_preview. The quota allows ten committed invitation creations per parent across all families per hour starting with the first issuance. The database serializes counters by actor. Deleted links do not refund quota. Failed transactions roll back their counters. Existing links are not counted retroactively. The API returns a conservative one-hour Retry-After on exhaustion. This limits issuance, not anonymous HTTP traffic. Configure edge request limits for public routes as part of deployment.

Use the existing family creation and invite acceptance RPCs. Direct membership inserts and invitation updates by clients are disabled. Revoking membership withdraws the issuer's unused invitations. The access.sql suite exercises role transitions, moderation, reaction upsert, deleted content, invitation expiry and quota resets in rolled-back transactions.

## Storage cleanup

Deploy cleanup_queue before switching upload traffic. Run npm run cleanup:media every five minutes from a protected worker with server-only SUPABASE_SERVICE_ROLE_KEY, NEXT_PUBLIC_SUPABASE_URL and R2 settings injected. Never use a browser key for this worker. Each invocation leases up to 20 original objects. Inspect counts and oldest due time in closer_private.media_cleanup grouped by phase. Alert if attempts exceed five or ready work is overdue by more than 30 minutes. Failures retry automatically with backoff. After resolving an outage, run the worker again. Never reset a live lease. Retired keys prevent reattachment.

Staged keys expire after 31 days, beyond the client recovery window. Removed originals wait 15 minutes for outstanding PUTs to expire. Verify bucket lifecycle rules do not remove live objects. Existing untracked objects require separate inventory reconciliation.
