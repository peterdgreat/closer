-- ---------------------------------------------------------------------------
-- Migration 0002: Ensure all RPC functions exist with correct signatures
-- This migration is idempotent (safe to run multiple times)
-- ---------------------------------------------------------------------------

-- Drop existing functions first to ensure clean state (if they exist)
drop function if exists public.create_family_with_child(text, text, date);
drop function if exists public.preview_invite(text);
drop function if exists public.accept_invite(text);

-- ---------------------------------------------------------------------------
-- create_family_with_child: Creates a new family and adds a child
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- preview_invite: Returns invite details without accepting
-- ---------------------------------------------------------------------------
create or replace function public.preview_invite(p_token text)
returns table (
  family_name text,
  child_name text,
  inviter_name text,
  intended_relationship public.invite_relationship,
  expires_at timestamptz,
  accepted_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  invite_row public.invites;
  inviter_profile public.profiles;
  family_row public.families;
  child_row public.children;
begin
  select * into invite_row
  from public.invites
  where token = p_token;

  if not found then
    raise exception 'This invitation is not valid';
  end if;

  select * into family_row
  from public.families
  where id = invite_row.family_id;

  select * into child_row
  from public.children
  where family_id = invite_row.family_id
  order by created_at asc
  limit 1;

  select * into inviter_profile
  from public.profiles
  where id = invite_row.created_by;

  family_name := family_row.name;
  child_name := child_row.name;
  inviter_name := coalesce(inviter_profile.display_name, 'A family member');
  intended_relationship := invite_row.intended_relationship;
  expires_at := invite_row.expires_at;
  accepted_at := invite_row.accepted_at;
  return next;
end;
$$;

-- ---------------------------------------------------------------------------
-- accept_invite: Accepts an invite and adds the user to the family
-- ---------------------------------------------------------------------------
create or replace function public.accept_invite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  invite_row public.invites;
  mapped_role public.family_role;
  relationship_label text;
begin
  if uid is null then
    raise exception 'Sign in is required';
  end if;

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

-- ---------------------------------------------------------------------------
-- Revoke public access and grant to appropriate roles
-- ---------------------------------------------------------------------------
revoke all on function public.create_family_with_child(text, text, date) from public;
revoke all on function public.preview_invite(text) from public;
revoke all on function public.accept_invite(text) from public;

grant execute on function public.create_family_with_child(text, text, date) to authenticated;
grant execute on function public.preview_invite(text) to anon, authenticated;
grant execute on function public.accept_invite(text) to authenticated;
