begin;
insert into auth.users(id,email)
select ('10000000-0000-4000-8000-00000000000'||n)::uuid, 'test'||n||'@example.invalid'
from generate_series(1,4) n;
select checks.require(count(*)=4,'signup trigger') from public.profiles;
set local role authenticated;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
select * from public.create_family_with_child('A','Alpha',current_date-365);
insert into public.invites(family_id,inviter_id,intended_relationship,token,expires_at)
select id,auth.uid(),'grandma','synthetic-invite',now()+interval '1 day' from public.families;
insert into public.invites(family_id,inviter_id,intended_relationship,token,expires_at)
select id,auth.uid(),'uncle','removed-invite',now()+interval '1 day' from public.families;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000004';
select public.accept_invite('removed-invite');
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
select checks.require(count(*)=2,'member added') from public.family_members;
delete from public.family_members where user_id='10000000-0000-4000-8000-000000000004';
insert into public.moments(family_id,child_id,creator_id,caption)
select family_id,id,auth.uid(),'A' from public.children;
insert into public.media(moment_id,family_id,object_key,kind,mime_type,byte_size)
select id,family_id,'families/'||family_id||'/synthetic.'||ext,kind::public.media_kind,mime,100
from public.moments cross join (values ('jpg','image','image/jpeg'),('mp4','video','video/mp4')) v(ext,kind,mime);
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000002';
select * from public.create_family_with_child('B','Beta',current_date-365);
insert into public.moments(family_id,child_id,creator_id,caption)
select family_id,id,auth.uid(),'B' from public.children;
commit;
