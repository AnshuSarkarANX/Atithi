-- Phase 18.5: guest actions and role transitions share the account lock.
-- Public availability is unchanged, and provider reconciliation remains service-only.
create function atithi_private.require_guest(caller uuid, lock_role boolean default false)
returns void language plpgsql security definer set search_path='' as $$
begin
  if lock_role then
    perform atithi_private.lock_account_role(caller);
  end if;
  if not exists(select from public.atithi_marketplace_account_profile(caller) p where p.role='guest') then
    raise sqlstate 'PT403' using message='This action requires a guest account.';
  end if;
end;
$$;
revoke all on function atithi_private.require_guest(uuid,boolean) from public,anon,authenticated,service_role;


create or replace function public.atithi_reserve(caller_id uuid,selection jsonb,request_key uuid default null,reviewed_quote text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform atithi_private.require_guest(caller_id,true);
  perform 1 from atithi_private.properties where id=atithi_private.legacy_property() and status='published' for share;
  if not found and not exists(select from public.bookings where property_id=atithi_private.legacy_property()
      and guest_user_id=caller_id and request_id=request_key) then
    raise sqlstate 'PT409' using message='Online bookings are paused for this hotel.';
  end if;
  return atithi_private.atithi_reserve(caller_id,selection,request_key,reviewed_quote);
end;
$$;

create or replace function public.atithi_checkout(caller_id uuid, selection jsonb, request_key uuid, reviewed text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  result jsonb;
  r atithi_private.reservations%rowtype;
begin
  perform atithi_private.require_guest(caller_id,true);
  result := atithi_private.atithi_checkout(caller_id,selection,request_key,reviewed);
  if request_key is not null then
    select * into strict r from atithi_private.reservations where id=(result->>'id')::uuid for update;
    if r.status='held' and r.expires_at>clock_timestamp() and (r.snapshot->>'advance')::numeric=0 then
      perform atithi_private.transition_stay(r.id,case when r.snapshot->>'confirmation'='instant'
        then 'confirmed' else 'awaiting_approval' end,caller_id);
    end if;
  end if;
  return result;
end;
$$;

create or replace function public.atithi_payments(caller uuid, op text, args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  r atithi_private.reservations%rowtype;
  hotel uuid := (args->>'hotel')::uuid;
  target uuid := (args->>'id')::uuid;
  due numeric;
  eligible boolean;
  reason_text text := nullif(btrim(args->>'reason'),'');
  result jsonb;
  moment timestamptz;
begin
  if caller is not null then
    if op in ('order','lookup','preview','cancel') then
      perform atithi_private.require_guest(caller,true);
    else
      perform public.atithi_marketplace_account_profile(caller);
    end if;
  end if;
  if op='work' and caller is null then
    perform atithi_private.expire_holds();
    return (select coalesce(jsonb_agg(job),'[]') from (
      select id,order_id,refund_state from atithi_private.reservations
      where (refund_state in ('queued','pending') and retry_at<=now())
         or (retry_at<=now() and order_id is not null and payment_id is null and expires_at>now()-interval '24 hours')
      order by (refund_state in ('queued','pending')) desc,retry_at limit 30
    ) job);
  end if;
  if op in ('ledger','approve','decline','hotel_cancel') then
    if not exists(select from atithi_private.active_memberships where property_id=hotel and user_id=caller
      and role in ('owner','manager')) then raise sqlstate 'PT403' using message='Hotel manager access required.'; end if;
    if op='ledger' then
      return (select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.payload->>'name',
        'arrival',b.payload->>'check_in','departure',b.payload->>'check_out','advance',b.snapshot->>'advance',
        'deadline',b.snapshot->'deadline','status',case
          when b.status='held' and b.expires_at<=statement_timestamp() then 'expired'
          when b.status='awaiting_approval' and b.decision_by<=statement_timestamp() then 'expired'
          else b.status end) || atithi_private.payment_info(b)
        order by (b.status='awaiting_approval') desc,b.decision_by,b.created_at desc),'[]')
        from atithi_private.reservations b where b.property_id=hotel);
    end if;
    select * into r from atithi_private.reservations where id=target and property_id=hotel for update;
  elsif caller is not null and op in ('order','lookup','preview','cancel') then
    select * into r from atithi_private.reservations where id=target and guest_id=caller for update;
  elsif caller is null and op in ('bind','capture','refund','settle','check') then
    select * into r from atithi_private.reservations where
      case when op='capture' then order_id=args->>'order' else id=target end for update;
  else raise sqlstate 'PT403' using message='Access denied.'; end if;
  if r.id is null then raise sqlstate 'PT404' using message='Booking unavailable.'; end if;
  target := r.id;
  due := (r.snapshot->>'advance')::numeric;
  moment := clock_timestamp();
  if (r.status='held' and r.expires_at<=moment) or (r.status='awaiting_approval' and r.decision_by<=moment) then
    perform atithi_private.transition_stay(target,'expired',null,true);
    select * into r from atithi_private.reservations where id=target;
  end if;
  result := jsonb_build_object('id',target,'order',r.order_id,'amount',due::text);
  if op='lookup' then return result; end if;
  if op='check' then
    update atithi_private.reservations set retry_at=moment+interval '2 minutes' where id=target;
    return result;
  end if;
  if op='order' and r.status='held' and due>0 then
    if r.order_id is null then
      if r.ordering_until>moment then raise sqlstate 'PT409' using message='Order creation pending. Retry shortly.'; end if;
      update atithi_private.reservations set ordering_until=moment+interval '45 seconds' where id=target;
    end if;
    return result;
  elsif op='bind' and r.status='held' and due>0 and r.order_id is null and args->>'order' like 'order_%' then
    update atithi_private.reservations set order_id=args->>'order' where id=target;
    insert into atithi_private.payment_events(property_id,reservation_id,kind,actor,amount)
      values(r.property_id,target,'order',r.guest_id,due);
    return result || jsonb_build_object('order',args->>'order');
  elsif op='capture' then
    if due<=0 or args->>'currency' is distinct from 'INR' or (args->>'paise')::numeric is distinct from due*100
      or args->>'payment' is null then raise sqlstate 'PT409' using message='Payment does not match order.'; end if;
    if r.payment_id is not null then
      if r.payment_id<>args->>'payment' then raise sqlstate 'PT409' using message='Payment already recorded.'; end if;
    else
      update atithi_private.reservations set payment_id=args->>'payment',paid_at=moment,
        refund_state=case when status='held' then 'none' else 'queued' end,retry_at=moment where id=target;
      insert into atithi_private.payment_events(property_id,reservation_id,kind,amount)
        values(r.property_id,target,'captured',due);
      if r.status='held' then
        perform atithi_private.transition_stay(target,case when r.snapshot->>'confirmation'='instant'
          then 'confirmed' else 'awaiting_approval' end,null);
      end if;
    end if;
  elsif op='refund' then
    if r.refund_state not in ('queued','pending') or r.retry_at>moment then return null; end if;
    if r.attempts>=10 then
      update atithi_private.reservations set refund_state='failed' where id=target;
      return null;
    end if;
    update atithi_private.reservations set attempts=attempts+1,
      retry_at=moment+least(3600,30*power(2,attempts))*interval '1 second' where id=target;
    return result || jsonb_build_object('payment',r.payment_id,'refund',r.refund_id);
  elsif op='settle' and r.refund_state in ('queued','pending') and args->>'state' in ('processed','pending','failed')
     and (r.refund_id is null or r.refund_id=args->>'refund') then
    update atithi_private.reservations set refund_state=args->>'state',refund_id=args->>'refund' where id=target;
    insert into atithi_private.payment_events(property_id,reservation_id,kind,amount)
      values(r.property_id,target,'refund_'||(args->>'state'),due) on conflict do nothing;
  elsif op='approve' and r.status='awaiting_approval' then
    perform atithi_private.transition_stay(target,'confirmed',caller);
  elsif op in ('decline','hotel_cancel') and length(reason_text) between 1 and 500 and
    ((op='decline' and r.status='awaiting_approval') or (op='hotel_cancel' and r.status='confirmed')) then
    perform atithi_private.transition_stay(target,case when op='decline' then 'declined' else 'cancelled' end,caller,true,reason_text);
  elsif op in ('preview','cancel') and r.status in ('held','awaiting_approval','confirmed') then
    eligible := r.status<>'confirmed' or coalesce(moment<(r.snapshot->>'deadline')::timestamptz,false);
    result := jsonb_build_object('status',r.status,'refund',case when eligible and r.payment_id is not null then due::text else '0.00' end);
    if op='preview' then return result; end if;
    if args->'preview' is distinct from result then raise sqlstate 'PT409' using message='Cancellation terms changed. Check again.'; end if;
    perform atithi_private.transition_stay(target,'cancelled',caller,eligible);
  else raise sqlstate 'PT409' using message='Booking status changed. Refresh before continuing.'; end if;
  return jsonb_build_object('id',target);
end;
$$;

create or replace function public.atithi_my_bookings(caller_id uuid, booking_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform atithi_private.require_guest(caller_id);
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'id',b.id, 'room_name',coalesce(b.quote->>'room_name',r.name),
    'guest_name',b.guest_name, 'guest_email',b.guest_email, 'guests',b.guest_count,
    'check_in',b.check_in, 'check_out',b.check_out, 'hold_expires_at',b.hold_expires_at,
    'meal_plan',b.selections->'meal_plan',
    'special_requirements',coalesce(b.selections->>'special_requirements',''),
    'status',case when b.status = 'held' and b.hold_expires_at <= statement_timestamp()
                  then 'expired' else b.status::text end, 'quote',b.quote
  ) order by b.created_at desc,b.id), '[]') from public.bookings b join public.rooms r on r.id=b.room_id
  where b.property_id=atithi_private.legacy_property() and b.guest_user_id=caller_id and (booking_id is null or b.id=booking_id));
end;
$$;

create or replace function public.atithi_guest_stays(caller_id uuid, booking_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform atithi_private.require_guest(caller_id);
  return (with stays as (
    select b.created_at,b.id,old.value || jsonb_build_object('hotel',p.name) as item
    from jsonb_array_elements(public.atithi_my_bookings(caller_id,booking_id)) old(value)
    join public.bookings b on b.id=(old.value->>'id')::uuid
    join atithi_private.properties p on p.id=b.property_id
    union all
    select r.created_at,r.id,jsonb_build_object('id',r.id,'hotel',snapshot->>'hotel','stay',snapshot,'outstanding',atithi_private.desk_balance(r)::text,
      'guest_name',payload->>'name','guest_email',snapshot->>'email','phone',payload->>'phone',
      'special_requirements',payload->>'requests','check_in',payload->>'check_in','check_out',payload->>'check_out',
      'guests',payload->'guests','hold_expires_at',expires_at,
      'status',case when (status='held' and expires_at<=statement_timestamp()) or
        (status='awaiting_approval' and decision_by<=statement_timestamp()) then 'expired' else status end) || atithi_private.payment_info(r)
    from atithi_private.reservations r where r.guest_id=caller_id and (booking_id is null or r.id=booking_id)
  )
  select coalesce(jsonb_agg(item order by created_at desc,id),'[]') from stays);
end;
$$;

-- Reuse only the fields needed for a read-only staff account summary.
create function public.atithi_staff_active_stays(caller_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  today date := (statement_timestamp() at time zone 'Asia/Kolkata')::date;
begin
  if not exists(select from public.atithi_marketplace_account_profile(caller_id) p where p.role='staff') then
    raise sqlstate 'PT403' using message='Staff account required.';
  end if;
  return (select coalesce(jsonb_agg(item order by arrival,id),'[]') from (
    select b.check_in arrival,b.id,jsonb_build_object('id',b.id,'hotel',p.name,
      'check_in',b.check_in,'check_out',b.check_out,'status',b.status,'guests',b.guest_count) item
    from public.bookings b join atithi_private.properties p on p.id=b.property_id
    where b.guest_user_id=caller_id and b.check_out>=today and (
      b.status in ('awaiting_approval','confirmed') or
      (b.status='held' and b.hold_expires_at>statement_timestamp()))
    union all
    select (r.payload->>'check_in')::date,r.id,jsonb_build_object('id',r.id,'hotel',p.name,
      'check_in',r.payload->>'check_in','check_out',r.payload->>'check_out',
      'status',r.status,'guests',r.payload->'guests')
    from atithi_private.reservations r join atithi_private.properties p on p.id=r.property_id
    where r.guest_id=caller_id and (
      r.status in ('checked_in','partially_completed') or
      ((r.payload->>'check_out')::date>=today and (
        r.status='confirmed' or
        (r.status='held' and r.expires_at>statement_timestamp()) or
        (r.status='awaiting_approval' and r.decision_by>statement_timestamp()))))
  ) stays);
end;
$$;
revoke all on function public.atithi_staff_active_stays(uuid) from public,anon,authenticated;
grant execute on function public.atithi_staff_active_stays(uuid) to service_role;

create or replace function public.atithi_messages(caller_id uuid,operation text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  hotel uuid:=(payload->>'hotel')::uuid;
  target uuid:=(payload->>'id')::uuid;
  ref uuid:=(payload->>'booking')::uuid;
  token uuid:=(payload->>'request')::uuid;
  sender_email text;
  staff text;
  q atithi_private.questions%rowtype;
  page_no int:=coalesce((payload->>'page')::int,0);
  page_size int:=case when operation='unread' then 5 else 20 end;
  items jsonb;
  unread int;
  title text;
  account_role text;
begin
  if operation='ask' then
    perform atithi_private.require_guest(caller_id,true);
  end if;
  select p.role into account_role from public.atithi_marketplace_account_profile(caller_id) p;
  if hotel is null and account_role<>'guest' then
    if operation in ('badge','unread','history') then
      return jsonb_build_object('name',null,'unread',0,'more',false,'items','[]'::jsonb);
    end if;
    raise sqlstate 'PT403' using message='This action requires a guest account.';
  end if;
  select email into sender_email from atithi_private.verified_accounts where id=caller_id;
  if sender_email is null then raise sqlstate 'PT403' using message='Verified Google sign-in required.'; end if;
  if page_no not between 0 and 999999 then raise sqlstate 'PT400' using message='Invalid page.'; end if;
  if hotel is not null then
    select m.role,p.name into staff,title from atithi_private.active_memberships m
      join atithi_private.properties p on p.id=m.property_id where m.user_id=caller_id and m.property_id=hotel and p.status<>'draft';
    if staff is null then raise sqlstate 'PT403' using message='Hotel inbox access unavailable.'; end if;
  end if;
  if operation='ask' and hotel is null then
    if ref is not null then
      select property_id into hotel from atithi_private.reservations where id=ref and guest_id=caller_id;
    else
      select id into hotel from atithi_private.properties where slug=payload->>'slug' and status='published';
    end if;
    if hotel is null then raise sqlstate 'PT404' using message='Hotel or booking unavailable.'; end if;
    insert into atithi_private.questions(property_id,guest,sender,alternate,request,booking,message)
      values(hotel,caller_id,sender_email,payload->>'alternate',token,ref,payload->>'message')
      on conflict(guest,request) do nothing returning * into q;
    if not found then
      select * into strict q from atithi_private.questions where guest=caller_id and request=token;
      if q.property_id<>hotel or q.booking is distinct from ref or q.message<>payload->>'message'
        or q.alternate is distinct from payload->>'alternate' then
        raise sqlstate 'PT409' using message='Draft changed. Check your previous inquiry.';
      end if;
    else
      perform atithi_private.notify_hotel(hotel,'New inquiry',q.id,null,null,'team');
    end if;
    return jsonb_build_object('id',q.id);
  elsif operation in ('answer','resolve_question') and hotel is not null then
    select * into q from atithi_private.questions where id=target and property_id=hotel for update;
    if not found then raise sqlstate 'PT404' using message='Inquiry unavailable.'; end if;
    if operation='answer' then
      if q.replied_by=caller_id and q.reply=payload->>'message' then return jsonb_build_object('id',q.id); end if;
      if q.resolved_at is not null or q.reply is not null then
        raise sqlstate 'PT409' using message='Already answered or resolved. Review latest inquiry.';
      end if;
      update atithi_private.questions set reply=payload->>'message',replied_at=clock_timestamp(),replied_by=caller_id where id=q.id;
      perform atithi_private.notify_hotel(hotel,'Hotel replied',q.id,null,q.guest,null);
    elsif q.resolved_at is null then
      update atithi_private.questions set resolved_at=clock_timestamp(),resolved_by=caller_id where id=q.id;
      perform atithi_private.notify_hotel(hotel,'Inquiry resolved',q.id,null,q.guest,null);
    end if;
    return jsonb_build_object('id',q.id);
  elsif operation='open_alert' then
    update atithi_private.alerts set read_at=coalesce(read_at,clock_timestamp()) where id=target and recipient=caller_id and
      ((hotel is null and audience='guest') or (property_id=hotel and (audience='team' or
        (audience='manager' and staff in ('manager','owner')))));
    if not found then raise sqlstate 'PT404' using message='Notification unavailable.'; end if;
    return jsonb_build_object('id',target);
  elsif operation not in ('questions','unread','history','badge') then
    raise sqlstate 'PT400' using message='Invalid inbox action.';
  end if;
  select count(*) into unread from atithi_private.alerts where recipient=caller_id and read_at is null and
    ((hotel is null and audience='guest') or (property_id=hotel and (audience='team' or
      (audience='manager' and staff in ('manager','owner')))));
  if operation='questions' then
    select jsonb_agg(to_jsonb(t) order by created_at desc,id) into items from (
      select i.id,p.name,i.booking,i.sender,i.alternate,i.message,i.reply,i.created_at,i.replied_at,i.resolved_at
      from atithi_private.questions i join atithi_private.properties p on p.id=i.property_id
      where ((hotel is null and i.guest=caller_id) or i.property_id=hotel) and (target is null or i.id=target)
      order by i.created_at desc,i.id limit page_size+1 offset page_no*page_size
    ) t;
  elsif operation in ('unread','history') then
    select jsonb_agg(to_jsonb(t) order by created_at desc,id) into items from (
      select a.id,p.name,a.kind,a.booking,a.question,a.deadline,a.created_at,a.delivery
      from atithi_private.alerts a join atithi_private.properties p on p.id=a.property_id
      where a.recipient=caller_id and (a.read_at is null)=(operation='unread') and
        ((hotel is null and a.audience='guest') or (a.property_id=hotel and (a.audience='team' or
          (a.audience='manager' and staff in ('manager','owner')))))
      order by a.created_at desc,a.id limit page_size+1 offset page_no*page_size
    ) t;
  end if;
  return jsonb_build_object('name',title,'unread',unread,'more',coalesce(jsonb_array_length(items)>page_size,false),
    'items',coalesce(items-page_size,'[]'));
end;
$$;

create or replace function public.atithi_communication(caller_id uuid, operation text, payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  is_owner boolean := atithi_private.has_legacy_owner_access(caller_id);
  item atithi_private.inquiries%rowtype;
  target uuid := (payload->>'id')::uuid;
  row_offset integer := coalesce((payload->>'page')::integer, 0) * 20;
  verified_email text;
  result jsonb;
  account_role text;
begin
  if operation='create' then
    perform atithi_private.require_guest(caller_id,true);
  end if;
  select p.role into account_role from public.atithi_marketplace_account_profile(caller_id) p;
  if operation='mine' and account_role<>'guest' then
    raise sqlstate 'PT403' using message='This action requires a guest account.';
  end if;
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
    on conflict (property_id, sender_id, request_id) do nothing returning * into item;
    if found then
      insert into atithi_private.notifications(recipient_id, kind, inquiry_id)
      select o.user_id, 'inquiry_received', item.id from atithi_private.legacy_owners o
      where atithi_private.has_legacy_owner_access(o.user_id);
    else
      select * into strict item from atithi_private.inquiries i
      where i.property_id=atithi_private.legacy_property() and i.sender_id = caller_id and i.request_id = (payload->>'request_id')::uuid;
      if item.message is distinct from payload->>'message' or item.contact_email is distinct from payload->>'contact_email' then
        raise sqlstate 'PT409' using message = 'This inquiry was already sent with different details.';
      end if;
    end if;
    return jsonb_build_object('id', item.id);
  elsif operation in ('mine','owner_inquiries') then
    select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc, q.id), '[]'::jsonb) into result from (
      select i.id, i.sender_email, i.contact_email, i.message, i.reply, i.resolved_at, i.created_at
      from atithi_private.inquiries i where i.property_id=atithi_private.legacy_property() and (operation = 'owner_inquiries' or i.sender_id = caller_id)
        and (target is null or i.id = target)
      order by i.created_at desc, i.id limit 21 offset row_offset
    ) q;
    if target is not null and result = '[]'::jsonb then raise sqlstate 'PT404' using message = 'Inquiry not found.'; end if;
    return result;
  elsif operation in ('reply','resolve') then
    select * into item from atithi_private.inquiries where property_id=atithi_private.legacy_property() and id = target for update;
    if not found then raise sqlstate 'PT404' using message = 'Inquiry not found.'; end if;
    if operation = 'reply' then
      if item.reply is not null and item.reply = payload->>'reply' then return jsonb_build_object('id', target); end if;
      if item.reply is not null or item.resolved_at is not null then
        raise sqlstate 'PT409' using message = 'This inquiry has already been answered or resolved.';
      end if;
      update atithi_private.inquiries set reply = payload->>'reply' where property_id=atithi_private.legacy_property() and id = target;
    else
      update atithi_private.inquiries set resolved_at = now() where property_id=atithi_private.legacy_property() and id = target and resolved_at is null;
    end if;
    insert into atithi_private.notifications(recipient_id, kind, inquiry_id)
    values (item.sender_id, case when operation = 'reply' then 'inquiry_replied' else 'inquiry_resolved' end, target)
    on conflict do nothing;
  elsif operation = 'notifications' then
    select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc, q.id), '[]'::jsonb) into result from (
      select n.id, n.kind, n.inquiry_id, n.booking_id, n.created_at, n.read_at from atithi_private.notifications n
      where n.property_id=atithi_private.legacy_property() and n.recipient_id = caller_id and ((n.kind='inquiry_received' and is_owner) or (n.kind<>'inquiry_received' and account_role='guest'))
      order by n.created_at desc, n.id limit 21 offset row_offset
    ) q;
    return result;
  elsif operation = 'read' then
    update atithi_private.notifications set read_at = coalesce(read_at, now())
    where property_id=atithi_private.legacy_property() and id = target and recipient_id = caller_id and ((kind='inquiry_received' and is_owner) or (kind<>'inquiry_received' and account_role='guest'));
    if not found then raise sqlstate 'PT404' using message = 'Notification not found.'; end if;
  else
    raise sqlstate 'PT400' using message = 'Invalid communication request.';
  end if;
  return jsonb_build_object('id', target);
end;
$$;

create or replace function public.atithi_unread_notifications(caller_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('unread_count', count(*))
  from atithi_private.notifications n
  where n.property_id=atithi_private.legacy_property() and n.recipient_id = caller_id and n.read_at is null
    and ((n.kind='inquiry_received' and atithi_private.has_legacy_owner_access(caller_id)) or
      (n.kind<>'inquiry_received' and exists(select from public.atithi_marketplace_account_profile(caller_id) p where p.role='guest')));
$$;

create or replace function public.atithi_notification_page(caller_id uuid, read_items boolean, page_number integer)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(page) order by page.created_at desc, page.id), '[]'::jsonb)
  from (
    select n.id, n.kind, n.inquiry_id, n.booking_id, n.created_at, n.read_at
    from atithi_private.notifications n
    where n.property_id=atithi_private.legacy_property() and n.recipient_id = caller_id and (n.read_at is not null) = read_items
      and ((n.kind='inquiry_received' and atithi_private.has_legacy_owner_access(caller_id)) or
      (n.kind<>'inquiry_received' and exists(select from public.atithi_marketplace_account_profile(caller_id) p where p.role='guest')))
    order by n.created_at desc, n.id
    limit (case when read_items then 21 else 6 end)
    offset (page_number * case when read_items then 20 else 5 end)
  ) page;
$$;
