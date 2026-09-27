-- Keep moment and child ownership aligned even when inserts bypass app routes.
begin;

alter table public.moments
  add column if not exists import_id uuid unique;

create or replace function public.assert_moment_child_matches_family()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if not exists (
    select 1
    from public.children c
    where c.id = new.child_id
      and c.family_id = new.family_id
  ) then
    raise exception 'Child must belong to the moment family';
  end if;
  return new;
end;
$$;

drop trigger if exists moments_assert_child_family on public.moments;
create trigger moments_assert_child_family
before insert or update of child_id, family_id on public.moments
for each row execute function public.assert_moment_child_matches_family();

commit;