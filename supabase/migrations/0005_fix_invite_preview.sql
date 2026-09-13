-- Fix invite preview to use the invites.inviter_id column.
-- The previous function referenced the old created_by name, causing valid
-- invite links to fall through to the invalid-invitation screen.

begin;

drop function if exists public.preview_invite(text);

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
  where id = invite_row.inviter_id;

  family_id := invite_row.family_id;
  family_name := family_row.name;
  child_name := child_row.name;
  inviter_name := coalesce(inviter_profile.display_name, 'A family member');
  intended_relationship := invite_row.intended_relationship;
  expires_at := invite_row.expires_at;
  accepted_at := invite_row.accepted_at;
  return next;
end;
$$;

revoke all on function public.preview_invite(text) from public;
grant execute on function public.preview_invite(text) to anon, authenticated;

commit;