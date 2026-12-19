#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C
case "${1:-}" in fresh|upgrade) ;; *) echo 'Specify fresh or upgrade'; exit 2;; esac
run_sql() {
  echo "Checking $1"
  psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -p "${PGPORT:?Use a disposable PostgreSQL cluster}" -U postgres -d closer_ci -f "$1"
}
run_sql tests/db/bootstrap.sql
test -f supabase/migrations/0008_media_preview.sql
test -f supabase/migrations/20261117224325_restrict_function_permissions.sql
for file in supabase/migrations/*.sql; do
  run_sql "$file"
  if [[ $1 == upgrade && $file == */0008_media_preview.sql ]]; then
    run_sql tests/db/fixture.sql
  fi
done
if [[ $1 == fresh ]]; then run_sql tests/db/fixture.sql; fi
run_sql tests/db/verify.sql
run_sql tests/db/access.sql
run_sql tests/db/import.sql
bash tests/db/concurrent.sh
run_sql tests/db/cleanup.sql
if [[ ${GITHUB_ACTIONS:-} == true ]]; then bash tests/db/restore.sh; fi
