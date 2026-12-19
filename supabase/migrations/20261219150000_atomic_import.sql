begin;
create function public.finalize_memory_import(
  p_import uuid, p_family uuid, p_child uuid, p_occurred timestamptz,
  p_caption text, p_items jsonb
) returns uuid language plpgsql security invoker set search_path='' as $$
declare
  target uuid;
  existing jsonb;
begin
  if not public.is_family_parent(p_family) then
    raise insufficient_privilege using message='Parent required';
  end if;
  if p_import is null or p_items is null or jsonb_typeof(p_items)<>'array'
     or jsonb_array_length(p_items) not between 1 and 9
     or length(p_caption)>500 or p_occurred is null then
    raise sqlstate '22023' using message='Invalid import';
  end if;
  if (select count(*) from jsonb_array_elements(p_items) i where i->>'kind'='video')>1
     or (select count(*) from jsonb_array_elements(p_items) i where i->>'kind'='image')>8 then
    raise sqlstate '22023' using message='Invalid media count';
  end if;

  -- Serialize retries before looking up the committed manifest. The unique
  -- import_id remains the final guard against a conflicting writer.
  perform pg_advisory_xact_lock(hashtextextended(p_import::text, 0));
  select id into target from public.moments where import_id=p_import
    and creator_id=auth.uid() and family_id=p_family and child_id=p_child
    and occurred_at=p_occurred and caption is not distinct from p_caption
    and deleted_at is null;
  if found then
    select jsonb_agg(jsonb_build_object(
      'object_key', object_key, 'kind', kind, 'mime_type', mime_type,
      'byte_size', byte_size, 'content_hash', content_hash
    ) order by sort_order) into existing from public.media where moment_id=target;
    if existing is distinct from (select jsonb_agg(item-'placeholder_data_url' order by n)
      from jsonb_array_elements(p_items) with ordinality t(item,n)) then
      raise sqlstate 'PT409' using message='Import conflict';
    end if;
    return target;
  end if;

  insert into public.moments(import_id,family_id,child_id,creator_id,occurred_at,caption)
  values(p_import,p_family,p_child,auth.uid(),p_occurred,p_caption) returning id into target;
  insert into public.media(moment_id,family_id,object_key,kind,mime_type,byte_size,sort_order,
                           content_hash,hash_algorithm,placeholder_data_url)
  select target,p_family,i->>'object_key',(i->>'kind')::public.media_kind,
    i->>'mime_type',(i->>'byte_size')::bigint,n-1,i->>'content_hash','sha256',i->>'placeholder_data_url'
  from jsonb_array_elements(p_items) with ordinality t(i,n);
  return target;
end $$;
revoke all on function public.finalize_memory_import(uuid,uuid,uuid,timestamptz,text,jsonb) from public,anon;
grant execute on function public.finalize_memory_import(uuid,uuid,uuid,timestamptz,text,jsonb) to authenticated;
commit;
