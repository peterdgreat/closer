begin;
set local role authenticated;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
do $$
declare f uuid; c uuid; job uuid:=gen_random_uuid(); first_id uuid; items jsonb; bad uuid:=gen_random_uuid();
begin
  select family_id,id into strict f,c from public.children;
  items:=jsonb_build_array(jsonb_build_object('object_key','families/'||f||'/moments/one.jpg',
    'mime_type','image/jpeg','kind','image','byte_size',200,'content_hash',repeat('a',64)));
  first_id:=public.finalize_memory_import(job,f,c,now(),'test',items);
  perform checks.require(first_id=public.finalize_memory_import(job,f,c,now(),'test',items),'retry result');
  perform checks.require((select count(*)=1 from public.media where moment_id=first_id),'single commit');
  begin
    perform public.finalize_memory_import(job,f,c,now(),'test',jsonb_set(items,'{0,byte_size}','300'));
    raise exception 'accepted changed manifest';
  exception when sqlstate 'PT409' then null;
  end;
  begin
    perform public.finalize_memory_import(bad,f,c,now(),'test',
      jsonb_set(items,'{0,object_key}',to_jsonb('families/'||f||'/moments/two.jpg')) || items);
    raise exception 'accepted duplicate object';
  exception when unique_violation then null;
  end;
  perform checks.require(not exists(select 1 from public.moments where import_id=bad),'rollback moment');
  perform checks.require(not exists(select 1 from public.media where object_key like '%/two.jpg'),'rollback media');
end $$;
rollback;
