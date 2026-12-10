create table atithi_private.inquiries (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  sender_email text not null,
  contact_email text check (length(contact_email) <= 254 and contact_email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  message text not null check (length(trim(message)) between 1 and 2000),
  reply text check (length(trim(reply)) between 1 and 2000),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (sender_id, request_id)
);
create index inquiries_sender_date on atithi_private.inquiries(sender_id, created_at desc, id);
create index inquiries_date on atithi_private.inquiries(created_at desc, id);

create table atithi_private.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  inquiry_id uuid references atithi_private.inquiries(id) on delete cascade,
  booking_id uuid references public.bookings(id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  check ((kind in ('inquiry_received','inquiry_replied','inquiry_resolved') and inquiry_id is not null and booking_id is null)
    or (kind = 'booking_confirmed' and booking_id is not null and inquiry_id is null)),
  unique(recipient_id, kind, inquiry_id),
  unique(recipient_id, kind, booking_id)
);
create index notifications_recipient_date on atithi_private.notifications(recipient_id, created_at desc, id);
alter table atithi_private.inquiries enable row level security;
alter table atithi_private.notifications enable row level security;
revoke all on atithi_private.inquiries, atithi_private.notifications from public, anon, authenticated, service_role;

create function atithi_private.notify_booking_confirmation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into atithi_private.notifications(recipient_id, kind, booking_id)
  values (new.guest_user_id, 'booking_confirmed', new.id) on conflict do nothing;
  return new;
end;
$$;
revoke all on function atithi_private.notify_booking_confirmation() from public, anon, authenticated, service_role;
create trigger atithi_booking_confirmation after update of status on public.bookings
for each row when (old.status = 'awaiting_approval' and new.status = 'confirmed'
  and not new.is_fixture and new.guest_user_id is not null)
execute function atithi_private.notify_booking_confirmation();

create function public.atithi_communication(caller_id uuid, operation text, payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  is_owner boolean := exists(select from public.atithi_account_profile(caller_id) where role = 'owner');
  item atithi_private.inquiries%rowtype;
  target uuid := (payload->>'id')::uuid;
  row_offset integer := coalesce((payload->>'page')::integer, 0) * 20;
  verified_email text;
  result jsonb;
begin
  if operation in ('owner_inquiries','reply','resolve') and not is_owner then
    raise sqlstate 'PT403' using message = 'Owner access required.';
  end if;
  if operation = 'create' then
    select u.email into verified_email from auth.users u
    where u.id = caller_id and u.email_confirmed_at is not null and exists (
      select from auth.identities i where i.user_id = u.id and i.provider = 'google'
        and lower(i.identity_data->>'email') = lower(u.email)
        and i.identity_data->'email_verified' = 'true'::jsonb
    );
    if verified_email is null then raise sqlstate 'PT403' using message = 'Sign in with a verified Google account to send an inquiry.'; end if;
    insert into atithi_private.inquiries(sender_id, request_id, sender_email, contact_email, message)
    values (caller_id, (payload->>'request_id')::uuid, verified_email, payload->>'contact_email', payload->>'message')
    on conflict (sender_id, request_id) do nothing returning * into item;
    if found then
      insert into atithi_private.notifications(recipient_id, kind, inquiry_id)
      select u.id, 'inquiry_received', item.id from atithi_private.role_allowlist a
      join auth.users u on lower(u.email) = a.email
      where a.role = 'owner' and exists(select from public.atithi_account_profile(u.id) where role = 'owner');
    else
      select * into strict item from atithi_private.inquiries i
      where i.sender_id = caller_id and i.request_id = (payload->>'request_id')::uuid;
      if item.message is distinct from payload->>'message' or item.contact_email is distinct from payload->>'contact_email' then
        raise sqlstate 'PT409' using message = 'This inquiry was already sent with different details.';
      end if;
    end if;
    return jsonb_build_object('id', item.id);
  elsif operation in ('mine','owner_inquiries') then
    select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc, q.id), '[]'::jsonb) into result from (
      select i.id, i.sender_email, i.contact_email, i.message, i.reply, i.resolved_at, i.created_at
      from atithi_private.inquiries i where (operation = 'owner_inquiries' or i.sender_id = caller_id)
        and (target is null or i.id = target)
      order by i.created_at desc, i.id limit 21 offset row_offset
    ) q;
    if target is not null and result = '[]'::jsonb then raise sqlstate 'PT404' using message = 'Inquiry not found.'; end if;
    return result;
  elsif operation in ('reply','resolve') then
    select * into item from atithi_private.inquiries where id = target for update;
    if not found then raise sqlstate 'PT404' using message = 'Inquiry not found.'; end if;
    if operation = 'reply' then
      if item.reply is not null and item.reply = payload->>'reply' then return jsonb_build_object('id', target); end if;
      if item.reply is not null or item.resolved_at is not null then
        raise sqlstate 'PT409' using message = 'This inquiry has already been answered or resolved.';
      end if;
      update atithi_private.inquiries set reply = payload->>'reply' where id = target;
    else
      update atithi_private.inquiries set resolved_at = now() where id = target and resolved_at is null;
    end if;
    insert into atithi_private.notifications(recipient_id, kind, inquiry_id)
    values (item.sender_id, case when operation = 'reply' then 'inquiry_replied' else 'inquiry_resolved' end, target)
    on conflict do nothing;
  elsif operation = 'notifications' then
    select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc, q.id), '[]'::jsonb) into result from (
      select n.id, n.kind, n.inquiry_id, n.booking_id, n.created_at, n.read_at from atithi_private.notifications n
      where n.recipient_id = caller_id and (n.kind <> 'inquiry_received' or is_owner)
      order by n.created_at desc, n.id limit 21 offset row_offset
    ) q;
    return result;
  elsif operation = 'read' then
    update atithi_private.notifications set read_at = coalesce(read_at, now())
    where id = target and recipient_id = caller_id and (kind <> 'inquiry_received' or is_owner);
    if not found then raise sqlstate 'PT404' using message = 'Notification not found.'; end if;
  else
    raise sqlstate 'PT400' using message = 'Invalid communication request.';
  end if;
  return jsonb_build_object('id', target);
end;
$$;
revoke all on function public.atithi_communication(uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.atithi_communication(uuid,text,jsonb) to service_role;
