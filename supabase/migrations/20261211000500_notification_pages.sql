create function public.atithi_notification_page(caller_id uuid, read_items boolean, page_number integer)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(page) order by page.created_at desc, page.id), '[]'::jsonb)
  from (
    select n.id, n.kind, n.inquiry_id, n.booking_id, n.created_at, n.read_at
    from atithi_private.notifications n
    where n.recipient_id = caller_id and (n.read_at is not null) = read_items
      and (n.kind <> 'inquiry_received' or exists (
        select from public.atithi_account_profile(caller_id) where role = 'owner'
      ))
    order by n.created_at desc, n.id
    limit (case when read_items then 21 else 6 end)
    offset (page_number * case when read_items then 20 else 5 end)
  ) page;
$$;
revoke all on function public.atithi_notification_page(uuid,boolean,integer) from public, anon, authenticated;
grant execute on function public.atithi_notification_page(uuid,boolean,integer) to service_role;
