-- Closer V0.1 schema, helpers, and Row Level Security.
-- Apply in the Supabase SQL editor or with the Supabase CLI:
--   supabase db push
--   (or) supabase migration up

begin;

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------

do $$ begin
  create type public.family_role as enum ('parent', 'grandparent', 'family');
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type public.invite_relationship as enum ('grandma', 'grandpa', 'aunt', 'uncle', 'other');
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type public.media_kind as enum ('image', 'video');
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type public.reaction_emoji as enum ('❤️', '😍', '😂', '🥹');
exception
  when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.children (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  name text not null,
  date_of_birth date not null,
  profile_image_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.family_members (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.family_role not null,
  relationship text not null,
  created_at timestamptz not null default now(),
  unique (family_id, user_id)
);

create table if not exists public.invites (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  inviter_id uuid not null references public.profiles (id) on delete restrict,
  intended_relationship public.invite_relationship not null,
  token text not null unique,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (expires_at > created_at)
);

create table if not exists public.moments (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  child_id uuid not null references public.children (id) on delete cascade,
  creator_id uuid not null references public.profiles (id) on delete restrict,
  caption text,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.media (
  id uuid primary key default gen_random_uuid(),
  moment_id uuid not null references public.moments (id) on delete cascade,
  family_id uuid not null references public.families (id) on delete cascade,
  object_key text not null unique,
  kind public.media_kind not null,
  mime_type text not null,
  byte_size bigint not null check (byte_size > 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.reactions (
  id uuid primary key default gen_random_uuid(),
  moment_id uuid not null references public.moments (id) on delete cascade,
  family_id uuid not null references public.families (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  emoji public.reaction_emoji not null,
  created_at timestamptz not null default now(),
  unique (moment_id, user_id)
);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  moment_id uuid not null references public.moments (id) on delete cascade,
  family_id uuid not null references public.families (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(trim(body)) > 0 and char_length(body) <= 2000),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------

create index if not exists children_family_id_idx on public.children (family_id);
create index if not exists family_members_user_id_idx on public.family_members (user_id);
create index if not exists family_members_family_id_idx on public.family_members (family_id);
create index if not exists invites_family_id_idx on public.invites (family_id);
create index if not exists invites_token_idx on public.invites (token);
create index if not exists moments_family_created_idx on public.moments (family_id, created_at desc);
create index if not exists moments_child_id_idx on public.moments (child_id);
create index if not exists media_moment_id_idx on public.media (moment_id);
create index if not exists media_family_id_idx on public.media (family_id);
create index if not exists reactions_moment_id_idx on public.reactions (moment_id);
create index if not exists comments_moment_id_idx on public.comments (moment_id, created_at);

-- ---------------------------------------------------------------------------
-- Updated-at trigger
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

drop trigger if exists children_set_updated_at on public.children;
create trigger children_set_updated_at
before update on public.children
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Auth profile bootstrap
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  meta_name text;
begin
  meta_name := coalesce(
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'name',
    split_part(coalesce(new.email, ''), '@', 1),
    'Family member'
  );

  insert into public.profiles (id, display_name)
  values (new.id, meta_name)
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Authorization helpers (SECURITY DEFINER to avoid RLS recursion)
-- ---------------------------------------------------------------------------

create or replace function public.is_family_member(p_family_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.family_members
    where family_id = p_family_id
      and user_id = auth.uid()
  );
$$;

create or replace function public.is_family_parent(p_family_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.family_members
    where family_id = p_family_id
      and user_id = auth.uid()
      and role = 'parent'
  );
$$;

create or replace function public.moment_family_id(p_moment_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select family_id from public.moments where id = p_moment_id;
$$;

revoke all on function public.is_family_member(uuid) from public;
revoke all on function public.is_family_parent(uuid) from public;
revoke all on function public.moment_family_id(uuid) from public;
grant execute on function public.is_family_member(uuid) to authenticated;
grant execute on function public.is_family_parent(uuid) to authenticated;
grant execute on function public.moment_family_id(uuid) to authenticated;

-- Keep object keys scoped to the family they belong to.
create or replace function public.assert_media_key_matches_family()
returns trigger
language plpgsql
as $$
begin
  if new.object_key not like ('families/' || new.family_id::text || '/%') then
    raise exception 'Media object key must be scoped to the family';
  end if;
  return new;
end;
$$;

drop trigger if exists media_assert_key on public.media;
create trigger media_assert_key
before insert or update on public.media
for each row execute function public.assert_media_key_matches_family();

create or replace function public.assert_child_image_key_matches_family()
returns trigger
language plpgsql
as $$
begin
  if new.profile_image_key is not null
     and new.profile_image_key not like ('families/' || new.family_id::text || '/%') then
    raise exception 'Child profile image key must be scoped to the family';
  end if;
  return new;
end;
$$;

drop trigger if exists children_assert_image_key on public.children;
create trigger children_assert_image_key
before insert or update on public.children
for each row execute function public.assert_child_image_key_matches_family();

-- Prevent removing the last parent in a family.
create or replace function public.prevent_last_parent_removal()
returns trigger
language plpgsql
as $$
begin
  if old.role = 'parent' then
    if not exists (
      select 1
      from public.family_members
      where family_id = old.family_id
        and role = 'parent'
        and id <> old.id
    ) then
      raise exception 'A family must keep at least one parent';
    end if;
  end if;
  return old;
end;
$$;

drop trigger if exists family_members_prevent_last_parent on public.family_members;
create trigger family_members_prevent_last_parent
before delete on public.family_members
for each row execute function public.prevent_last_parent_removal();

-- ---------------------------------------------------------------------------
-- Invite RPCs: preview + accept without exposing the invites table
-- ---------------------------------------------------------------------------

create or replace function public.preview_invite(p_token text)
returns table (
  family_id uuid,
  family_name text,
  child_name text,
  inviter_name text,
  intended_relationship public.invite_relationship,
  expires_at timestamptz,
  accepted_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_token is null or length(p_token) < 20 then
    return;
  end if;

  return query
  select
    i.family_id,
    f.name,
    (
      select c.name
      from public.children c
      where c.family_id = i.family_id
      order by c.created_at
      limit 1
    ) as child_name,
    p.display_name,
    i.intended_relationship,
    i.expires_at,
    i.accepted_at
  from public.invites i
  join public.families f on f.id = i.family_id
  join public.profiles p on p.id = i.inviter_id
  where i.token = p_token
  limit 1;
end;
$$;

create or replace function public.accept_invite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  invite_row public.invites%rowtype;
  mapped_role public.family_role;
  relationship_label text;
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Sign in is required to join a family';
  end if;

  -- Ensure a profile row exists even if the auth trigger was missed.
  insert into public.profiles (id, display_name)
  values (
    uid,
    coalesce((select display_name from public.profiles where id = uid), 'Family member')
  )
  on conflict (id) do nothing;

  select * into invite_row
  from public.invites
  where token = p_token
  for update;

  if not found then
    raise exception 'This invitation is not valid';
  end if;

  if invite_row.accepted_at is not null then
    raise exception 'This invitation has already been used';
  end if;

  if invite_row.expires_at <= now() then
    raise exception 'This invitation has expired';
  end if;

  if exists (
    select 1 from public.family_members
    where family_id = invite_row.family_id and user_id = uid
  ) then
    update public.invites
    set accepted_at = now(), accepted_by = uid
    where id = invite_row.id;
    return invite_row.family_id;
  end if;

  mapped_role := case
    when invite_row.intended_relationship in ('grandma', 'grandpa') then 'grandparent'::public.family_role
    else 'family'::public.family_role
  end;

  relationship_label := case invite_row.intended_relationship
    when 'grandma' then 'Grandma'
    when 'grandpa' then 'Grandpa'
    when 'aunt' then 'Aunt'
    when 'uncle' then 'Uncle'
    else 'Family'
  end;

  insert into public.family_members (family_id, user_id, role, relationship)
  values (invite_row.family_id, uid, mapped_role, relationship_label);

  update public.invites
  set accepted_at = now(), accepted_by = uid
  where id = invite_row.id;

  return invite_row.family_id;
end;
$$;

create or replace function public.create_family_with_child(
  p_family_name text,
  p_child_name text,
  p_date_of_birth date
)
returns table (family_id uuid, child_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  new_family_id uuid;
  new_child_id uuid;
  trimmed_child text := trim(p_child_name);
  trimmed_family text := trim(p_family_name);
begin
  if uid is null then
    raise exception 'Sign in is required';
  end if;

  if trimmed_child is null or length(trimmed_child) < 1 then
    raise exception 'Child name is required';
  end if;

  if p_date_of_birth is null then
    raise exception 'Date of birth is required';
  end if;

  insert into public.profiles (id, display_name)
  values (uid, 'Parent')
  on conflict (id) do nothing;

  if trimmed_family is null or length(trimmed_family) < 1 then
    trimmed_family := trimmed_child || '''s family';
  end if;

  insert into public.families (name, created_by)
  values (trimmed_family, uid)
  returning id into new_family_id;

  insert into public.family_members (family_id, user_id, role, relationship)
  values (new_family_id, uid, 'parent', 'Parent');

  insert into public.children (family_id, name, date_of_birth)
  values (new_family_id, trimmed_child, p_date_of_birth)
  returning id into new_child_id;

  family_id := new_family_id;
  child_id := new_child_id;
  return next;
end;
$$;

revoke all on function public.create_family_with_child(text, text, date) from public;
revoke all on function public.preview_invite(text) from public;
revoke all on function public.accept_invite(text) from public;
grant execute on function public.create_family_with_child(text, text, date) to authenticated;
grant execute on function public.preview_invite(text) to anon, authenticated;
grant execute on function public.accept_invite(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.families enable row level security;
alter table public.children enable row level security;
alter table public.family_members enable row level security;
alter table public.invites enable row level security;
alter table public.moments enable row level security;
alter table public.media enable row level security;
alter table public.reactions enable row level security;
alter table public.comments enable row level security;

-- Profiles: a user can read their own row, or members of families they share.
drop policy if exists profiles_select_self_or_shared on public.profiles;
create policy profiles_select_self_or_shared
on public.profiles
for select
to authenticated
using (
  id = auth.uid()
  or exists (
    select 1
    from public.family_members mine
    join public.family_members theirs
      on theirs.family_id = mine.family_id
    where mine.user_id = auth.uid()
      and theirs.user_id = profiles.id
  )
);

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self
on public.profiles
for update
to authenticated
using (id = auth.uid())
with check (id = auth.uid());

drop policy if exists profiles_insert_self on public.profiles;
create policy profiles_insert_self
on public.profiles
for insert
to authenticated
with check (id = auth.uid());

-- Families
drop policy if exists families_select_member on public.families;
create policy families_select_member
on public.families
for select
to authenticated
using (created_by = auth.uid() or public.is_family_member(id));

drop policy if exists families_insert_authenticated on public.families;
create policy families_insert_authenticated
on public.families
for insert
to authenticated
with check (created_by = auth.uid());

drop policy if exists families_update_parent on public.families;
create policy families_update_parent
on public.families
for update
to authenticated
using (public.is_family_parent(id))
with check (public.is_family_parent(id));

-- Children
drop policy if exists children_select_member on public.children;
create policy children_select_member
on public.children
for select
to authenticated
using (public.is_family_member(family_id));

drop policy if exists children_insert_parent on public.children;
create policy children_insert_parent
on public.children
for insert
to authenticated
with check (public.is_family_parent(family_id));

drop policy if exists children_update_parent on public.children;
create policy children_update_parent
on public.children
for update
to authenticated
using (public.is_family_parent(family_id))
with check (public.is_family_parent(family_id));

-- Family members
drop policy if exists family_members_select_member on public.family_members;
create policy family_members_select_member
on public.family_members
for select
to authenticated
using (public.is_family_member(family_id) or user_id = auth.uid());

drop policy if exists family_members_insert_parent_or_self_creator on public.family_members;
create policy family_members_insert_parent_or_self_creator
on public.family_members
for insert
to authenticated
with check (
  user_id = auth.uid()
  and (
    public.is_family_parent(family_id)
    or (
      role = 'parent'
      and exists (
        select 1 from public.families
        where id = family_id
          and created_by = auth.uid()
      )
    )
  )
);

drop policy if exists family_members_delete_parent on public.family_members;
create policy family_members_delete_parent
on public.family_members
for delete
to authenticated
using (public.is_family_parent(family_id));

-- Invites: only parents can create/list/delete. Preview/accept goes through RPCs.
drop policy if exists invites_select_parent on public.invites;
create policy invites_select_parent
on public.invites
for select
to authenticated
using (public.is_family_parent(family_id));

drop policy if exists invites_insert_parent on public.invites;
create policy invites_insert_parent
on public.invites
for insert
to authenticated
with check (
  public.is_family_parent(family_id)
  and inviter_id = auth.uid()
);

drop policy if exists invites_update_parent on public.invites;
create policy invites_update_parent
on public.invites
for update
to authenticated
using (public.is_family_parent(family_id))
with check (public.is_family_parent(family_id));

drop policy if exists invites_delete_parent on public.invites;
create policy invites_delete_parent
on public.invites
for delete
to authenticated
using (public.is_family_parent(family_id));

-- Moments
drop policy if exists moments_select_member on public.moments;
create policy moments_select_member
on public.moments
for select
to authenticated
using (public.is_family_member(family_id));

drop policy if exists moments_insert_parent on public.moments;
create policy moments_insert_parent
on public.moments
for insert
to authenticated
with check (
  public.is_family_parent(family_id)
  and creator_id = auth.uid()
);

drop policy if exists moments_delete_parent on public.moments;
create policy moments_delete_parent
on public.moments
for delete
to authenticated
using (public.is_family_parent(family_id));

-- Media
drop policy if exists media_select_member on public.media;
create policy media_select_member
on public.media
for select
to authenticated
using (public.is_family_member(family_id));

drop policy if exists media_insert_parent on public.media;
create policy media_insert_parent
on public.media
for insert
to authenticated
with check (public.is_family_parent(family_id));

drop policy if exists media_delete_parent on public.media;
create policy media_delete_parent
on public.media
for delete
to authenticated
using (public.is_family_parent(family_id));

-- Reactions: members can read; users manage their own (one per moment via unique)
drop policy if exists reactions_select_member on public.reactions;
create policy reactions_select_member
on public.reactions
for select
to authenticated
using (public.is_family_member(family_id));

drop policy if exists reactions_insert_member on public.reactions;
create policy reactions_insert_member
on public.reactions
for insert
to authenticated
with check (
  public.is_family_member(family_id)
  and user_id = auth.uid()
);

drop policy if exists reactions_update_own on public.reactions;
create policy reactions_update_own
on public.reactions
for update
to authenticated
using (user_id = auth.uid() and public.is_family_member(family_id))
with check (user_id = auth.uid() and public.is_family_member(family_id));

drop policy if exists reactions_delete_own on public.reactions;
create policy reactions_delete_own
on public.reactions
for delete
to authenticated
using (user_id = auth.uid());

-- Comments
drop policy if exists comments_select_member on public.comments;
create policy comments_select_member
on public.comments
for select
to authenticated
using (public.is_family_member(family_id));

drop policy if exists comments_insert_member on public.comments;
create policy comments_insert_member
on public.comments
for insert
to authenticated
with check (
  public.is_family_member(family_id)
  and user_id = auth.uid()
);

drop policy if exists comments_delete_author_or_parent on public.comments;
create policy comments_delete_author_or_parent
on public.comments
for delete
to authenticated
using (
  user_id = auth.uid()
  or public.is_family_parent(family_id)
);

-- Grants
grant usage on schema public to anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update on public.families to authenticated;
grant select, insert, update on public.children to authenticated;
grant select, insert, delete on public.family_members to authenticated;
grant select, insert, update, delete on public.invites to authenticated;
grant select, insert, delete on public.moments to authenticated;
grant select, insert, delete on public.media to authenticated;
grant select, insert, update, delete on public.reactions to authenticated;
grant select, insert, delete on public.comments to authenticated;

commit;
