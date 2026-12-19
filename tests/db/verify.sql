begin;
select checks.require(
  not has_function_privilege('anon',fn,'execute')
  and has_function_privilege('authenticated',fn,'execute'), fn)
from unnest(array[
  'public.accept_invite(text)','public.can_edit_moment(uuid)',
  'public.create_family_with_child(text,text,date)','public.is_family_member(uuid)',
  'public.is_family_parent(uuid)','public.is_moment_creator(uuid)','public.moment_family_id(uuid)'
]) fn;
select checks.require(not has_function_privilege(r,'public.handle_new_user()','execute'),r)
from unnest(array['anon','authenticated']) r;
select checks.require(has_function_privilege('authenticated','public.preview_invite(text)','execute'),'signed-in preview');
select checks.require((select proconfig @> array['search_path=""'] from pg_proc
  where oid=('public.'||fn||'()')::regprocedure),fn)
from unnest(array['set_updated_at','prevent_last_parent_removal','assert_media_key_matches_family',
'assert_child_image_key_matches_family','assert_profiles_avatar_key_scoped',
'assert_moment_occurred_at_valid','assert_child_dob_not_before_moments']) fn;
insert into auth.users(id,email) values ('10000000-0000-4000-8000-000000000005','new@example.invalid');
select checks.require(count(*)=5,'signup still works') from public.profiles;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
insert into public.invites(family_id,inviter_id,intended_relationship,token,created_at,expires_at)
select id,created_by,'aunt','expired-invite',now(),now()+interval '1 day'
from public.families where name='A';
update public.invites set created_at=now()-interval '2 days',expires_at=now()-interval '1 day' where token='expired-invite';
set local role anon;
select checks.require(count(*)=1 and bool_and(family_id is null and family_name is null
  and child_name is null and inviter_name is null and intended_relationship='grandma'),'anonymous preview')
from public.preview_invite('synthetic-invite');
select checks.require(count(*)=0,'expired preview') from public.preview_invite('expired-invite');
select checks.require(count(*)=0,'used preview') from public.preview_invite('removed-invite');
select checks.require(count(*)=0,'unknown preview') from public.preview_invite('unknown');
set local role authenticated;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000003';
select checks.require(count(*)=0,'unjoined relative') from public.moments;
do $$ begin
  perform public.accept_invite('expired-invite');
  raise exception 'expired invite accepted';
exception when raise_exception then
  if sqlerrm <> 'This invitation has expired' then raise; end if;
end $$;
select public.accept_invite('synthetic-invite');
select checks.require(count(*)=0,'consumed preview') from public.preview_invite('synthetic-invite');
select checks.require(count(*)=0,'relative cannot list invitations') from public.invites;
do $$ begin
  insert into public.invites(family_id,inviter_id,intended_relationship,token,expires_at)
  select id,auth.uid(),'aunt','forbidden',now()+interval '1 day' from public.families;
  raise exception 'relative created invite';
exception when insufficient_privilege then null;
end $$;
select checks.require(count(*)=1 and min(caption)='A','relative timeline') from public.moments;
select checks.require(count(*)=2 and count(distinct kind)=2,'photo and video') from public.media;
select checks.require(count(*)=1 and bool_and(not public.is_family_parent(id)),'relative role') from public.families;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000004';
do $$ begin
  perform public.accept_invite('synthetic-invite');
  raise exception 'used invite accepted';
exception when raise_exception then
  if sqlerrm <> 'This invitation has already been used' then raise; end if;
end $$;
select checks.require(count(*)=0,'removed member timeline') from public.moments;
select checks.require(count(*)=0,'removed member media') from public.media;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000002';
select checks.require(count(*)=1 and min(caption)='B','B timeline') from public.moments;
select checks.require(count(*)=0,'B cannot read A media') from public.media;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
select checks.require(count(*)=1 and min(caption)='A' and bool_and(public.is_family_parent(family_id)),'A timeline') from public.moments;
do $$ begin
  delete from public.family_members where user_id=auth.uid();
  raise exception 'last parent removal was not rejected';
exception when raise_exception then
  if sqlerrm <> 'A family must keep at least one parent' then raise; end if;
end $$;
-- Leave the original media rows in place to simulate delayed storage cleanup.
update public.moments set deleted_at=now() where caption='A';
select checks.require(count(*)=1,'parent can still confirm soft delete')
from public.moments where deleted_at is not null;
select checks.require(count(*)=0,'parent cannot read deleted media') from public.media;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000003';
select checks.require(count(*)=0,'relative cannot read deleted media') from public.media;
reset role;
select checks.require(count(*)=2,'files still pending cleanup') from public.media;
rollback;
