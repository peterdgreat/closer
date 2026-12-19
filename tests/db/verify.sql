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
set local role anon;
select checks.require(count(*)=1 and min(family_name)='A' and min(child_name)='Alpha','anonymous preview')
from public.preview_invite('synthetic-invite');
set local role authenticated;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000003';
select checks.require(count(*)=0,'unjoined relative') from public.moments;
select public.accept_invite('synthetic-invite');
select checks.require(count(*)=1 and min(caption)='A','relative timeline') from public.moments;
select checks.require(count(*)=2 and count(distinct kind)=2,'photo and video') from public.media;
select checks.require(count(*)=1 and bool_and(not public.is_family_parent(id)),'relative role') from public.families;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000004';
select checks.require(count(*)=0,'removed member timeline') from public.moments;
select checks.require(count(*)=0,'removed member media') from public.media;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000002';
select checks.require(count(*)=1 and min(caption)='B','B timeline') from public.moments;
select checks.require(count(*)=0,'B cannot read A media') from public.media;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
select checks.require(count(*)=1 and min(caption)='A' and bool_and(public.is_family_parent(family_id)),'A timeline') from public.moments;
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
