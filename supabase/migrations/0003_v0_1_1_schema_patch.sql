-- Closer V0.1.1 patch release: lifetime/history improvements.
-- Add updated_at + soft-delete to moments, add avatar to profiles,
-- add date validation triggers, RLS for moment edits, and required helpers.

begin;

-- ---------------------------------------------------------------------------
-- 1. columns + indices
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column if not exists avatar_object_key text;

alter table public.moments
  add column if not exists updated_at timestamptz not null default now();

alter table public.moments
  add column if not exists deleted_at timestamptz;

create index if not exists moments_child_occurred_idx
  on public.moments (child_id, occurred_at desc);

-- Replace the existing created_at index with a more useful occurred_at one.
create index if not exists moments_family_occurred_idx
  on public.moments (family_id, occurred_at desc);

-- ---------------------------------------------------------------------------
-- 2. assert_profiles_avatar_key_matches_family
--    Users may belong to multiple families; allow avatar_object_key to live
--    under ANY family the user is a member of, or under
--    users/<uid>/avatars/* as a personal scope.
-- ---------------------------------------------------------------------------

create or replace function public.assert_profiles_avatar_key_scoped()
returns trigger
language plpgsql
as $$
declare
  uid uuid := coalesce(new.id, old.id);
begin
  if new.avatar_object_key is null then
    return new;
  end if;

  if new.avatar_object_key like ('users/' || uid::text || '/avatars/%') then
    return new;
  end if;

  if exists (
    select 1
    from public.family_members fm
    where fm.user_id = uid
      and new.avatar_object_key like ('families/' || fm.family_id::text || '/%')
  ) then
    return new;
  end if;

  raise exception 'Profile avatar must be scoped to a family the user belongs to, or users/<uid>/avatars/*';
end;
$$;

drop trigger if exists profiles_assert_avatar_key on public.profiles;
create trigger profiles_assert_avatar_key
before insert or update on public.profiles
for each row execute function public.assert_profiles_avatar_key_scoped();

-- ---------------------------------------------------------------------------
-- 3. moments updated_at trigger
-- ---------------------------------------------------------------------------

drop trigger if exists moments_set_updated_at on public.moments;
create trigger moments_set_updated_at
before update on public.moments
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 4. Date validation: occurred_at must be between child.date_of_birth and now()
--    Also protect against accidental DOB updates that would invalidate
--    existing moments.
-- ---------------------------------------------------------------------------

create or replace function public.assert_moment_occurred_at_valid()
returns trigger
language plpgsql
as $$
declare
  child_dob date;
begin
  if new.deleted_at is not null then return new; end if;

  select date_of_birth into child_dob
  from public.children
  where id = coalesce(new.child_id, old.child_id);

  if child_dob is null then
    raise exception 'Invalid child for moment';
  end if;

  -- occurred_at cannot be before start of child's birth day.
  if new.occurred_at < (child_dob::timestamp at time zone 'UTC')::timestamptz then
    raise exception 'Memory date cannot be before the child was born';
  end if;

  -- occurred_at cannot be in the future beyond a 10-minute buffer for clock skew.
  if new.occurred_at > (now() + interval '10 minutes') then
    raise exception 'Memory date cannot be in the future';
  end if;

  return new;
end;
$$;

drop trigger if exists moments_assert_occurred_at on public.moments;
create trigger moments_assert_occurred_at
before insert or update on public.moments
for each row execute function public.assert_moment_occurred_at_valid();

create or replace function public.assert_child_dob_not_before_moments()
returns trigger
language plpgsql
as $$
begin
  if new.date_of_birth is null then return new; end if;

  if exists (
    select 1
    from public.moments m
    where m.child_id = new.id
      and m.deleted_at is null
      and m.occurred_at < (new.date_of_birth::timestamp at time zone 'UTC')::timestamptz
  ) then
    raise exception 'Child date of birth cannot be after existing memory dates';
  end if;

  return new;
end;
$$;

drop trigger if exists children_assert_dob_not_after_moments on public.children;
create trigger children_assert_dob_not_after_moments
before update on public.children
for each row execute function public.assert_child_dob_not_before_moments();

-- ---------------------------------------------------------------------------
-- 5. Authorization helpers for moment edits
-- ---------------------------------------------------------------------------

create or replace function public.is_moment_creator(p_moment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.moments
    where id = p_moment_id
      and creator_id = auth.uid()
  );
$$;

create or replace function public.can_edit_moment(p_moment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.is_moment_creator(p_moment_id)
    or public.is_family_parent(public.moment_family_id(p_moment_id));
$$;

revoke all on function public.is_moment_creator(uuid) from public;
revoke all on function public.can_edit_moment(uuid) from public;
grant execute on function public.is_moment_creator(uuid) to authenticated;
grant execute on function public.can_edit_moment(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. RLS updates
--    - Moments UPDATE: creator OR parent in the family, no deleted_at rows
--        on read (filter via views/app-layer, not RLS so delete-triggered
--        cascades still work for admins doing recovery).
--    - Moments SELECT filter only non-deleted for normal reads via policy.
--    - Media UPDATE RLS added because add/remove media needs UPDATE to
--        sort_order etc; DELETE on media already gated to parent; we also
--        allow moment author to manage their media.
-- ---------------------------------------------------------------------------

-- SELECT: exclude soft-deleted moments for everyone.
drop policy if exists moments_select_member on public.moments;
create policy moments_select_member
on public.moments
for select
to authenticated
using (
  public.is_family_member(family_id)
  and deleted_at is null
);

-- UPDATE: only moment author OR parent. Soft-delete (set deleted_at non-null)
-- is allowed for author/parent. date/business rules enforced via triggers.
drop policy if exists moments_update_author_or_parent on public.moments;
create policy moments_update_author_or_parent
on public.moments
for update
to authenticated
using (
  creator_id = auth.uid()
  or public.is_family_parent(family_id)
)
with check (
  creator_id = auth.uid()
  or public.is_family_parent(family_id)
);

-- DELETE: existing policy (moments_delete_parent) replaced with a more permissive
-- one that also allows the moment author to permanently delete their own
-- moment, though we recommend soft-delete via UPDATE deleted_at server-side.
drop policy if exists moments_delete_author_or_parent on public.moments;
create policy moments_delete_author_or_parent
on public.moments
for delete
to authenticated
using (
  creator_id = auth.uid()
  or public.is_family_parent(family_id)
);

-- Media: allow moment author to manage their media (in addition to parent).
drop policy if exists media_delete_author_or_parent on public.media;
create policy media_delete_author_or_parent
on public.media
for delete
to authenticated
using (
  public.is_family_parent(family_id)
  or exists (
    select 1
    from public.moments m
    where m.id = moment_id
      and m.creator_id = auth.uid()
  )
);

-- Media UPDATE (e.g. sort_order reordering): same rules as delete.
drop policy if exists media_update_author_or_parent on public.media;
create policy media_update_author_or_parent
on public.media
for update
to authenticated
using (
  public.is_family_parent(family_id)
  or exists (
    select 1
    from public.moments m
    where m.id = moment_id
      and m.creator_id = auth.uid()
  )
)
with check (
  public.is_family_parent(family_id)
  or exists (
    select 1
    from public.moments m
    where m.id = moment_id
      and m.creator_id = auth.uid()
  )
);

-- ---------------------------------------------------------------------------
-- 7. Permissions: allow UPDATE on moments/media (were missing in V0.1 grants).
-- ---------------------------------------------------------------------------

grant update on table public.moments to authenticated;
grant update on table public.media to authenticated;
grant delete on table public.moments to authenticated;

commit;
