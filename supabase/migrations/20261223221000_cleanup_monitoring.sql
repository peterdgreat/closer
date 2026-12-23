begin;

-- Report the latest eligibility deadline. Retries move due forward, so
-- repeated leases must be monitored independently of lateness.
create function public.media_cleanup_health()
returns table(due_now bigint, overdue bigint, repeated_leases bigint, longest_due_seconds bigint)
language sql stable security definer set search_path = '' as $$
  select count(*) filter (where due <= now()),
         count(*) filter (where due < now() - interval '30 minutes'),
         count(*) filter (where attempts > 5),
         coalesce(max(floor(extract(epoch from now() - due))) filter (where due <= now()), 0)::bigint
  from closer_private.media_cleanup
  where phase <> 'retired'
$$;
revoke all on function public.media_cleanup_health() from public, anon, authenticated;
grant execute on function public.media_cleanup_health() to service_role;

-- A previous worker may finish after another worker has renewed the lease.
-- An acknowledgment must never report success for a superseded ticket.
create or replace function public.ack_media_cleanup(p_ticket uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update closer_private.media_cleanup set phase='retired', lease=null
    where lease=p_ticket and phase='ready';
  if not found then
    raise sqlstate 'PT409' using message='Cleanup lease no longer active';
  end if;
end $$;
revoke all on function public.ack_media_cleanup(uuid) from public, anon, authenticated;
grant execute on function public.ack_media_cleanup(uuid) to service_role;
commit;
