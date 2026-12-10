create index notifications_unread_recipient_idx on atithi_private.notifications(recipient_id)
where read_at is null;

create function public.atithi_unread_notifications(caller_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('unread_count', count(*))
  from atithi_private.notifications n
  where n.recipient_id = caller_id and n.read_at is null
    and (n.kind <> 'inquiry_received' or exists (
      select from public.atithi_account_profile(caller_id) where role = 'owner'
    ));
$$;
revoke all on function public.atithi_unread_notifications(uuid) from public, anon, authenticated;
grant execute on function public.atithi_unread_notifications(uuid) to service_role;
