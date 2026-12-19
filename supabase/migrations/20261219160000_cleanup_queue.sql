begin;
-- One record per original. Keep retired keys to prevent reattachment while
-- an expired worker or a delayed PUT may still be outstanding.
create table closer_private.media_cleanup(
  object_key text primary key,
  phase text not null check(phase in ('staged','ready','retired')),
  due timestamptz not null,
  attempts integer not null default 0,
  lease uuid
);
alter table closer_private.media_cleanup enable row level security;
revoke all on closer_private.media_cleanup from public,anon,authenticated;
create index cleanup_due_idx on closer_private.media_cleanup(due) where phase<>'retired';

create function public.stage_memory_object(p_family uuid,p_key text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not public.is_family_parent(p_family)
     or p_key !~ ('^families/'||p_family||'/(moments|videos)/[0-9a-f-]{36}\.(jpg|png|webp|mov|mp4|webm)$') then
    raise insufficient_privilege;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_key,1));
  if exists(select 1 from public.media where object_key=p_key) then raise sqlstate 'PT409'; end if;
  insert into closer_private.media_cleanup(object_key,phase,due)
    values(p_key,'staged',now()+interval '31 days') on conflict do nothing;
  if not found then raise sqlstate 'PT409'; end if;
end $$;
revoke all on function public.stage_memory_object(uuid,text) from public,anon;
grant execute on function public.stage_memory_object(uuid,text) to authenticated;

create function closer_private.track_media() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='INSERT' then
    perform pg_advisory_xact_lock(hashtextextended(new.object_key,1));
    delete from closer_private.media_cleanup where object_key=new.object_key and phase='staged';
    if exists(select 1 from closer_private.media_cleanup where object_key=new.object_key) then
      raise sqlstate 'PT409' using message='Object retired';
    end if;
    return new;
  elsif tg_op='UPDATE' then
    if (new.object_key,new.family_id,new.moment_id) is distinct from (old.object_key,old.family_id,old.moment_id) then
      raise insufficient_privilege;
    end if;
    return new;
  end if;
  insert into closer_private.media_cleanup(object_key,phase,due)
    values(old.object_key,'ready',now()+interval '15 minutes') on conflict do nothing;
  return old;
end $$;
create trigger media_lifecycle before insert or update or delete on public.media
for each row execute function closer_private.track_media();

create function closer_private.retire_memory() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into closer_private.media_cleanup(object_key,phase,due)
    select object_key,'ready',now()+interval '15 minutes' from public.media where moment_id=new.id
    on conflict do nothing;
  return new;
end $$;
create trigger retire_memory after update of deleted_at on public.moments
for each row when (old.deleted_at is null and new.deleted_at is not null)
execute function closer_private.retire_memory();
revoke all on function closer_private.track_media(),closer_private.retire_memory() from public,anon,authenticated;

create function public.claim_media_cleanup()
returns table(key_name text, ticket uuid) language sql security definer set search_path='' as $$
  with batch as (
    select q.object_key from closer_private.media_cleanup q
    where q.phase<>'retired' and q.due<=now()
      and not exists(select 1 from public.media d join public.moments m on m.id=d.moment_id
        where d.object_key=q.object_key and m.deleted_at is null)
    order by q.due limit 20 for update of q skip locked
  )
  update closer_private.media_cleanup q set phase='ready',attempts=q.attempts+1,
    lease=gen_random_uuid(),due=now()+make_interval(mins=>least(360,5*(1<<least(q.attempts,7))))
  from batch where q.object_key=batch.object_key returning q.object_key,q.lease
$$;
create function public.ack_media_cleanup(p_ticket uuid)
returns void language sql security definer set search_path='' as $$
  update closer_private.media_cleanup set phase='retired',lease=null where lease=p_ticket and phase='ready'
$$;
revoke all on function public.claim_media_cleanup(),public.ack_media_cleanup(uuid) from public,anon,authenticated;
grant execute on function public.claim_media_cleanup(),public.ack_media_cleanup(uuid) to service_role;
commit;
