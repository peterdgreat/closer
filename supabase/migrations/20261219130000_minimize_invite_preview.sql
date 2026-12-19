begin;
-- Preserve the RPC signature for existing clients. A link is not membership.
create or replace function public.preview_invite(p_token text)
returns table (
  family_id uuid, family_name text, child_name text, inviter_name text,
  intended_relationship public.invite_relationship,
  expires_at timestamptz, accepted_at timestamptz
)
language sql stable security definer
set search_path = ''
as $$
  select null::uuid, null::text, null::text, null::text,
         i.intended_relationship, i.expires_at, null::timestamptz
  from public.invites as i
  where i.token = p_token and i.accepted_at is null and i.expires_at > now()
$$;
revoke all on function public.preview_invite(text) from public;
grant execute on function public.preview_invite(text) to anon, authenticated;
commit;
