begin;
select checks.require(not has_function_privilege('authenticated','public.claim_media_cleanup()','execute'),'private worker');
set local role authenticated;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
select public.stage_memory_object(id,'families/'||id||'/moments/'||gen_random_uuid()||'.jpg') from public.families;
update public.moments set deleted_at=now() where caption='A';
reset role;
select checks.require(count(*)=2,'both originals queued') from closer_private.media_cleanup where phase='ready';
select checks.require(count(*)=0,'respect grace period') from public.claim_media_cleanup();
update closer_private.media_cleanup set due=now() where phase='ready';
select checks.require(count(*)=2,'claim due') from public.claim_media_cleanup();
select checks.require(count(*)=0,'lease excludes second worker') from public.claim_media_cleanup();
update closer_private.media_cleanup set due=now() where phase='ready';
select public.ack_media_cleanup(ticket) from public.claim_media_cleanup();
select checks.require(count(*)=2,'retry after outage') from closer_private.media_cleanup where phase='retired';
select checks.require(count(*)=1,'active upload untouched') from closer_private.media_cleanup where phase='staged';
rollback;

begin;
set local role authenticated;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
do $$
declare m public.moments; old_id uuid; k text; files jsonb;
begin
  select * into strict m from public.moments where caption='A';
  select id into strict old_id from public.media where moment_id=m.id and kind='image';
  k:='families/'||m.family_id||'/moments/'||gen_random_uuid()||'.jpg';
  perform public.stage_memory_object(m.family_id,k);
  files:=jsonb_build_array(jsonb_build_object('objectKey',k,'kind','image','mimeType','image/jpeg',
                                            'size',123,'contentHash',repeat('c',64)));
  begin
    perform public.apply_memory_edit(m.id,'bad',m.occurred_at,array[old_id],files || files,m.updated_at);
    raise exception 'failed replacement accepted';
  exception when unique_violation then null;
  end;
  perform checks.require(exists(select 1 from public.media where id=old_id),'old file retained');
  perform public.apply_memory_edit(m.id,'new',m.occurred_at,array[old_id],files,m.updated_at);
  perform checks.require(exists(select 1 from public.media where object_key=k),'replacement saved');
  perform checks.require(not exists(select 1 from public.media where id=old_id),'old file removed');
  begin
    perform public.apply_memory_edit(m.id,'stale',m.occurred_at,'{}','[]',m.updated_at-interval '1 hour');
    raise exception 'stale update allowed';
  exception when sqlstate 'PT409' then null;
  end;
end $$;
reset role;
select checks.require(count(*)=1,'only retired original queued') from closer_private.media_cleanup;
rollback;

begin;
select checks.require(not has_function_privilege('anon','public.media_cleanup_health()','execute'),'anonymous cannot inspect cleanup');
select checks.require(not has_function_privilege('authenticated','public.media_cleanup_health()','execute'),'members cannot inspect cleanup');
select checks.require(has_function_privilege('service_role','public.media_cleanup_health()','execute'),'worker health access');
select checks.require(not has_function_privilege('authenticated','public.ack_media_cleanup(uuid)','execute'),'private acknowledgments');
insert into closer_private.media_cleanup(object_key, phase, due, attempts) values
  ('probe-old','ready',now()-interval '31 minutes',0),
  ('probe-boundary','staged',now()-interval '30 minutes',5),
  ('probe-backoff','ready',now()+interval '1 hour',6),
  ('probe-retired','retired',now()-interval '2 days',9);
select checks.require(due_now=2 and overdue=1 and repeated_leases=1 and longest_due_seconds=1860,
  'due, backoff, and retired jobs counted separately') from public.media_cleanup_health();
do $$
declare old_ticket uuid; new_ticket uuid;
begin
  select ticket into strict old_ticket from public.claim_media_cleanup() where key_name='probe-old';
  update closer_private.media_cleanup set due=now() where object_key='probe-old';
  select ticket into strict new_ticket from public.claim_media_cleanup() where key_name='probe-old';
  begin
    perform public.ack_media_cleanup(old_ticket);
    raise exception 'stale ticket accepted';
  exception when sqlstate 'PT409' then null;
  end;
  perform public.ack_media_cleanup(new_ticket);
  perform checks.require(exists(select 1 from closer_private.media_cleanup where object_key='probe-old' and phase='retired'),'current ticket accepted');
end $$;
rollback;
