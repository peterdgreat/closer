-- Store exact media fingerprints for duplicate suggestions; historical rows remain null.
begin;

alter table public.media
  add column if not exists content_hash text,
  add column if not exists hash_algorithm text;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.media'::regclass and conname = 'media_content_hash_format_check') then
    alter table public.media add constraint media_content_hash_format_check
      check (content_hash is null or content_hash ~ '^[0-9a-f]{64}$');
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.media'::regclass and conname = 'media_hash_algorithm_check') then
    alter table public.media add constraint media_hash_algorithm_check
      check (hash_algorithm is null or hash_algorithm = 'sha256');
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.media'::regclass and conname = 'media_hash_pair_check') then
    alter table public.media add constraint media_hash_pair_check
      check ((content_hash is null) = (hash_algorithm is null));
  end if;
end;
$$;

create index if not exists media_family_content_hash_idx
  on public.media (family_id, content_hash)
  where content_hash is not null;

commit;