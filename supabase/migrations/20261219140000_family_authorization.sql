begin;

-- Resolve only live memories visible to this caller. Keep the old signatures.
create or replace function public.moment_family_id(p_moment_id uuid)
returns uuid language sql stable security invoker set search_path='' as $$
  select family_id from public.moments where id=p_moment_id and deleted_at is null
$$;
create or replace function public.is_moment_creator(p_moment_id uuid)
returns boolean language sql stable security invoker set search_path='' as $$
  select exists(select 1 from public.moments
    where id=p_moment_id and deleted_at is null and creator_id=(select auth.uid()))
$$;
create or replace function public.can_edit_moment(p_moment_id uuid)
returns boolean language sql stable security invoker set search_path='' as $$
  select exists(select 1 from public.moments where id=p_moment_id and deleted_at is null
    and (creator_id=(select auth.uid()) or public.is_family_parent(family_id)))
$$;

-- Preserve soft deletion and prevent ownership or family reassignment.
revoke update on public.moments from authenticated;
grant update(caption,occurred_at,deleted_at) on public.moments to authenticated;
create policy moments_current_member on public.moments as restrictive for all to authenticated
using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));

-- Extend C03 to writes. Leave the permissive operation-specific policies in place.
drop policy media_require_live_moment on public.media;
create policy media_require_live_moment on public.media as restrictive for all to authenticated
using (family_id=public.moment_family_id(moment_id))
with check (family_id=public.moment_family_id(moment_id));
create policy comments_require_live_moment on public.comments as restrictive for all to authenticated
using (family_id=public.moment_family_id(moment_id))
with check (family_id=public.moment_family_id(moment_id));
create policy reactions_require_live_moment on public.reactions as restrictive for all to authenticated
using (family_id=public.moment_family_id(moment_id))
with check (family_id=public.moment_family_id(moment_id));

-- Membership creation and invitation consumption go through the existing RPCs.
revoke insert on public.family_members from authenticated;
revoke update on public.invites from authenticated;

-- One counter per inviter across all families. Concurrent inserts serialize on the
-- same primary key. Deleting an invitation never refunds quota.
create schema if not exists closer_private;
revoke all on schema closer_private from public, anon, authenticated;
create table closer_private.invite_limits (
  actor uuid primary key references public.profiles(id) on delete cascade,
  started_at timestamptz not null,
  issued integer not null check(issued between 1 and 10)
);
alter table closer_private.invite_limits enable row level security;
revoke all on closer_private.invite_limits from public,anon,authenticated;

create function closer_private.limit_invites() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  stamp timestamptz := clock_timestamp();
begin
  if auth.uid() is null or new.inviter_id <> auth.uid() or not public.is_family_parent(new.family_id) then
    raise insufficient_privilege using message='Parent membership required';
  end if;
  insert into closer_private.invite_limits as l(actor,started_at,issued)
    values(new.inviter_id,stamp,1)
  on conflict(actor) do update set
    started_at=case when l.started_at<=stamp-interval '1 hour' then stamp else l.started_at end,
    issued=case when l.started_at<=stamp-interval '1 hour' then 1 else l.issued+1 end
  where l.started_at<=stamp-interval '1 hour' or l.issued<10;
  if not found then
    raise sqlstate 'PT429' using message='Invitation limit reached';
  end if;
  new.created_at := stamp;
  new.expires_at := least(new.expires_at,stamp+interval '7 days');
  return new;
end $$;
revoke all on function closer_private.limit_invites() from public,anon,authenticated;
create trigger limit_invites before insert on public.invites
for each row execute function closer_private.limit_invites();

-- Withdraw outstanding invitations when their issuer loses membership.
create function closer_private.withdraw_invites() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  delete from public.invites where family_id=old.family_id and inviter_id=old.user_id
    and accepted_at is null;
  return old;
end $$;
revoke all on function closer_private.withdraw_invites() from public,anon,authenticated;
create trigger withdraw_invites after delete on public.family_members
for each row execute function closer_private.withdraw_invites();
commit;
