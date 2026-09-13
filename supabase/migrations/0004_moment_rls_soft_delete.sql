-- Fix moment soft-delete and author media edits.
-- Soft-delete is an UPDATE that sets deleted_at. Postgres/PostgREST also
-- applies SELECT policies to the new row, so hiding deleted rows from everyone
-- (including the author/parent) made delete fail with:
--   new row violates row-level security policy for table "moments"
-- Media INSERT was parent-only, so a non-parent author adding photos on edit
-- would hit the same class of RLS error.

begin;

-- SELECT: members see live memories; author/parent may still see soft-deleted
-- rows so UPDATE ... RETURNING / WITH CHECK can succeed.
drop policy if exists moments_select_member on public.moments;
create policy moments_select_member
on public.moments
for select
to authenticated
using (
  public.is_family_member(family_id)
  and (
    deleted_at is null
    or creator_id = auth.uid()
    or public.is_family_parent(family_id)
  )
);

-- Recreate UPDATE so WITH CHECK stays valid after setting deleted_at.
drop policy if exists moments_update_author_or_parent on public.moments;
create policy moments_update_author_or_parent
on public.moments
for update
to authenticated
using (
  deleted_at is null
  and (
    creator_id = auth.uid()
    or public.is_family_parent(family_id)
  )
)
with check (
  creator_id = auth.uid()
  or public.is_family_parent(family_id)
);

-- Drop the V0.1 parent-only delete policy left behind by 0003.
drop policy if exists moments_delete_parent on public.moments;
drop policy if exists moments_delete_author_or_parent on public.moments;
create policy moments_delete_author_or_parent
on public.moments
for delete
to authenticated
using (
  creator_id = auth.uid()
  or public.is_family_parent(family_id)
);

-- Authors (not only parents) may add media when editing their own memory.
drop policy if exists media_insert_parent on public.media;
drop policy if exists media_insert_author_or_parent on public.media;
create policy media_insert_author_or_parent
on public.media
for insert
to authenticated
with check (
  public.is_family_parent(family_id)
  or public.is_moment_creator(moment_id)
);

-- Same leftover parent-only media delete as moments.
drop policy if exists media_delete_parent on public.media;
drop policy if exists media_delete_author_or_parent on public.media;
create policy media_delete_author_or_parent
on public.media
for delete
to authenticated
using (
  public.is_family_parent(family_id)
  or public.is_moment_creator(moment_id)
);

commit;
