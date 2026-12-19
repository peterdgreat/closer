#!/usr/bin/env bash
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
sql() {
  psql -X -qAt -v ON_ERROR_STOP=1 -h 127.0.0.1 -p "${PGPORT:?}" -U postgres -d closer_ci
}
finalize() {
  sql <<'SQL'
begin;
set local statement_timeout='15s';
set local role authenticated;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
select public.finalize_memory_import('20000000-0000-4000-8000-000000000001',family_id,id,
  current_date-1,'concurrent',jsonb_build_array(jsonb_build_object(
    'object_key','families/'||family_id||'/moments/concurrent.jpg','kind','image',
    'mime_type','image/jpeg','byte_size',200,'content_hash',repeat('a',64))))
from public.children;
select pg_sleep(0.4);
commit;
SQL
}
finalize >"$tmp/a" & a=$!
finalize >"$tmp/b" & b=$!
wait "$a"
wait "$b"
test -s "$tmp/a"
cmp "$tmp/a" "$tmp/b"
sql <<'SQL'
select checks.require(count(*)=1,'one committed manifest')
from public.moments m join public.media d on d.moment_id=m.id
where m.import_id='20000000-0000-4000-8000-000000000001';
SQL
