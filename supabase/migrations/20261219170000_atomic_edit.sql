begin;
create function public.apply_memory_edit(p_id uuid, p_caption text, p_occurred timestamptz,
  p_remove uuid[],p_add jsonb,p_expected timestamptz)
returns void language plpgsql security invoker set search_path='' as $$
declare m public.moments; images int; videos int; offset_idx int;
begin
  select * into m from public.moments where id=p_id and deleted_at is null for update;
  if not found or not public.can_edit_moment(p_id) then raise insufficient_privilege; end if;
  if m.updated_at is distinct from p_expected then raise sqlstate 'PT409'; end if;
  if jsonb_array_length(p_add)>9 or length(p_caption)>500 then raise sqlstate '22023'; end if;
  delete from public.media where moment_id=p_id and id=any(p_remove);
  select coalesce(max(sort_order),-1) into offset_idx from public.media where moment_id=p_id;
  insert into public.media(moment_id,family_id,object_key,kind,mime_type,byte_size,sort_order,content_hash,hash_algorithm)
    select p_id,m.family_id,i->>'objectKey',(i->>'kind')::public.media_kind,i->>'mimeType',
      (i->>'size')::bigint,offset_idx+n,i->>'contentHash','sha256'
    from jsonb_array_elements(p_add) with ordinality t(i,n);
  select count(*) filter(where kind='image'),count(*) filter(where kind='video')
    into images,videos from public.media where moment_id=p_id;
  if images+videos=0 or images>8 or videos>1 then raise sqlstate '22023'; end if;
  update public.moments set caption=p_caption,occurred_at=p_occurred where id=p_id;
  if not found then raise insufficient_privilege; end if;
end $$;
revoke all on function public.apply_memory_edit(uuid,text,timestamptz,uuid[],jsonb,timestamptz) from public,anon;
grant execute on function public.apply_memory_edit(uuid,text,timestamptz,uuid[],jsonb,timestamptz) to authenticated;
commit;
