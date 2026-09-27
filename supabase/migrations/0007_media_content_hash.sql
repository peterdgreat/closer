-- Store exact media fingerprints for duplicate suggestions; historical rows remain null.
begin;

alter table public.media
  add column if not exists content_hash text,
  add column if not exists hash_algorithm text;

alter table public.media
  add constraint media_content_hash_format_check
    check (content_hash is null or content_hash ~ '^[0-9a-f]{64}$'),
  add constraint media_hash_algorithm_check
    check (hash_algorithm is null or hash_algorithm = 'sha256'),
  add constraint media_hash_pair_check
    check ((content_hash is null) = (hash_algorithm is null));

create index if not exists media_family_content_hash_idx
  on public.media (family_id, content_hash)
  where content_hash is not null;

commit;