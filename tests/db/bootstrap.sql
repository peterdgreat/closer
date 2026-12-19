-- Only for a new, isolated PostgreSQL cluster. Reproduce Supabase's client roles.
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
create schema checks;
grant usage on schema checks to anon, authenticated;
create function checks.require(ok boolean, label text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'Failed check: %', label; end if;
end $$;
create role service_role nologin;
