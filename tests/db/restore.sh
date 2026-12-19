#!/usr/bin/env bash
# Run in the isolated CI service only. No hosted connection strings accepted.
set -euo pipefail
export PGHOST=127.0.0.1 PGUSER=postgres
: "${PGPORT:?Disposable local port required}"
unset PGSERVICE PGHOSTADDR
createdb closer_restore
pg_dump -Fc closer_ci | pg_restore --exit-on-error -d closer_restore
psql -Xv ON_ERROR_STOP=1 -d closer_restore <<'SQL'
begin;
set local role authenticated;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000002';
select checks.require(count(*)=1 and min(caption)='B','restored family isolation') from public.moments;
select checks.require(count(*)=0,'restored private media') from public.media;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
select checks.require(count(*)=3,'restored media manifest') from public.media;
rollback;
SQL
