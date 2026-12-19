-- Run after verify.sql rolls back its changes. No permanent test records.
begin;
select set_config('checks.a',id::text,true) from public.moments where caption='A';
select set_config('checks.b',id::text,true) from public.moments where caption='B';
create function checks.denied(statement text) returns void language plpgsql as $$
declare affected bigint;
begin
  execute statement;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'Unexpected write: %', statement; end if;
exception when insufficient_privilege then null;
end $$;

set local role authenticated;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000003';
select public.accept_invite('synthetic-invite');
select checks.require(not public.can_edit_moment(id),'relative cannot edit') from public.moments;
select checks.denied('update public.moments set caption = null');
select checks.denied('update public.moments set deleted_at = now()');
select checks.denied('delete from public.moments');
select checks.denied('delete from public.media');
insert into public.comments(moment_id,family_id,user_id,body)
select id,family_id,auth.uid(),'relative' from public.moments;
insert into public.reactions(moment_id,family_id,user_id,emoji)
select id,family_id,auth.uid(),'❤️' from public.moments;
insert into public.reactions(moment_id,family_id,user_id,emoji)
select id,family_id,auth.uid(),'😍' from public.moments
on conflict(moment_id,user_id) do update set emoji=excluded.emoji,
moment_id=excluded.moment_id,family_id=excluded.family_id,user_id=excluded.user_id;
select checks.require(count(*)=1 and bool_and(emoji='😍'),'reaction upsert') from public.reactions;
select checks.denied($q$insert into public.comments(moment_id,family_id,user_id,body)
  select current_setting('checks.b')::uuid,family_id,auth.uid(),'wrong family' from public.moments$q$);
select checks.denied($q$update public.reactions set moment_id=current_setting('checks.b')::uuid$q$);
select checks.denied($q$insert into public.comments(moment_id,family_id,user_id,body)
  select id,family_id,creator_id,'not my identity' from public.moments$q$);
select checks.require(public.moment_family_id(current_setting('checks.b')::uuid) is null,'foreign ID hidden');

set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000002';
select checks.require(count(*)=0,'foreign comments hidden') from public.comments;
select checks.require(count(*)=0,'foreign reactions hidden') from public.reactions;
select checks.denied($q$delete from public.moments where id=current_setting('checks.a')::uuid$q$);
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
select checks.require(public.can_edit_moment(current_setting('checks.a')::uuid),'parent can edit');
update public.moments set caption='edited';
select checks.require(count(*)=1 and min(caption)='edited','parent edit') from public.moments;
select checks.denied('update public.moments set creator_id=gen_random_uuid()');
select checks.denied('delete from public.reactions');
select checks.denied('update public.invites set accepted_at=null');
insert into public.comments(moment_id,family_id,user_id,body)
select id,family_id,auth.uid(),'parent' from public.moments;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000003';
select checks.denied($q$delete from public.comments where body='parent'$q$);
delete from public.comments where body='relative';
select checks.require(count(*)=1,'author deletion') from public.comments;
delete from public.reactions;
select checks.require(count(*)=0,'own reaction removed') from public.reactions;
insert into public.comments(moment_id,family_id,user_id,body)
select id,family_id,auth.uid(),'moderate' from public.moments;
insert into public.reactions(moment_id,family_id,user_id,emoji)
select id,family_id,auth.uid(),'❤️' from public.moments;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
delete from public.comments where body='moderate';
select checks.require(count(*)=1,'parent moderation') from public.comments;

-- Simulate a former parent with authored content, then remove them.
reset role;
update public.moments set creator_id='10000000-0000-4000-8000-000000000003' where caption='edited';
set local role authenticated;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000003';
select checks.require(public.can_edit_moment(current_setting('checks.a')::uuid),'member author');
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
delete from public.family_members where user_id='10000000-0000-4000-8000-000000000003';
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000003';
select checks.require(not public.can_edit_moment(current_setting('checks.a')::uuid),'removed author');
select checks.require(count(*)=0,'removed comments hidden') from public.comments;
select checks.require(count(*)=0,'removed reactions hidden') from public.reactions;
select checks.denied('delete from public.reactions');
select checks.denied('delete from public.moments');
select checks.denied('update public.moments set deleted_at=now()');
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
update public.moments set deleted_at=now();
select checks.require(not public.can_edit_moment(current_setting('checks.a')::uuid),'deleted memory');
select checks.require(count(*)=0,'deleted comments hidden') from public.comments;
select checks.require(count(*)=0,'deleted reactions hidden') from public.reactions;
select checks.denied($q$insert into public.comments(moment_id,family_id,user_id,body)
  select id,family_id,auth.uid(),'deleted' from public.moments$q$);
rollback;

begin;
-- Use B's parent, who has no prior invite history in either scenario.
set local role authenticated;
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000002';
insert into public.invites(family_id,inviter_id,token,intended_relationship,expires_at)
select id,auth.uid(),'quota-'||n,'aunt',now()+interval '30 days'
from public.families cross join generate_series(1,10) n;
select checks.require(count(*)=10 and bool_and(expires_at<=created_at+interval '7 days'),'expiry capped')
from public.invites;
delete from public.invites;
do $$ begin
  insert into public.invites(family_id,inviter_id,token,intended_relationship,expires_at)
  select id,auth.uid(),'excess','aunt',now()+interval '1 day' from public.families;
  raise exception 'quota bypass';
exception when sqlstate 'PT429' then null;
end $$;
reset role;
update closer_private.invite_limits set started_at=now()-interval '2 hours' where actor=auth.uid();
set local role authenticated;
insert into public.invites(family_id,inviter_id,token,intended_relationship,expires_at)
select id,auth.uid(),'renewed','aunt',now()+interval '1 day' from public.families;
select checks.require(count(*)=1,'quota reset') from public.invites;
reset role;
insert into public.family_members(family_id,user_id,role,relationship)
select id,'10000000-0000-4000-8000-000000000001','parent','Parent' from public.families where name='B';
delete from public.family_members where user_id='10000000-0000-4000-8000-000000000002';
select checks.require(count(*)=0,'removed issuer links withdrawn') from public.invites where token='renewed';
rollback;
