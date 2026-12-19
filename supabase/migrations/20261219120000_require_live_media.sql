begin;
-- Keep the membership policy and additionally require a live owning memory.
-- Parents retain access to the moment tombstone for UPDATE RETURNING only
-- as allowed by 0004. That exception must not extend to the media rows.
create policy media_require_live_moment on public.media
as restrictive for select to authenticated
using (
  exists (
    select 1 from public.moments as m
    where m.id = media.moment_id
      and m.family_id = media.family_id
      and m.deleted_at is null
  )
);
commit;
