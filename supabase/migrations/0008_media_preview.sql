begin;

alter table public.media
  add column if not exists placeholder_data_url text;

commit;