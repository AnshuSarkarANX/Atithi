-- Phase 18.3: marketplace identity is derived from current authorized memberships.
-- Legacy single-property owner authority has its own explicitly scoped predicate.

create function atithi_private.has_legacy_owner_access(caller uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select public.atithi_access_enabled(caller)
    and exists(select from atithi_private.profiles p where p.user_id=caller)
    and exists(select from atithi_private.legacy_owners o where o.user_id=caller)
    and not exists(select from atithi_private.active_memberships m
      where m.user_id=caller and m.role in ('manager','receptionist'))
    and not exists(select from atithi_private.verified_accounts me
      join atithi_private.verified_accounts other on other.email=me.email and other.id<>me.id
      where me.id=caller);
$$;
revoke all on function atithi_private.has_legacy_owner_access(uuid) from public,anon,authenticated,service_role;

create function public.atithi_marketplace_account_profile(caller_id uuid)
returns table(user_id uuid,role text,assigned_hotel_id uuid,designation text,legacy_owner boolean)
language plpgsql stable security definer set search_path='' as $$
declare
  verified_email text;
  owner_count bigint;
  staff_count bigint;
  staff_hotel uuid;
  staff_designation text;
begin
  select v.email into verified_email from atithi_private.verified_accounts v
    join atithi_private.profiles p on p.user_id=v.id where v.id=caller_id;
  if verified_email is null or not public.atithi_access_enabled(caller_id) then
    raise sqlstate 'PT403' using message='Verified Google sign-in and an active account are required.';
  end if;
  if exists(select from atithi_private.verified_accounts v where v.email=verified_email and v.id<>caller_id) then
    raise sqlstate 'PT409' using message='Account access needs review.';
  end if;
  select count(*) filter(where m.role='owner'),count(*) filter(where m.role in ('manager','receptionist'))
    into owner_count,staff_count from atithi_private.active_memberships m where m.user_id=caller_id;
  if staff_count>1 or (owner_count>0 and staff_count>0) then
    raise sqlstate 'PT409' using message='Account access needs review.';
  end if;
  if owner_count>0 then
    return query select caller_id,'owner'::text,null::uuid,null::text,atithi_private.has_legacy_owner_access(caller_id);
  elsif staff_count=1 then
    select m.property_id,m.role into staff_hotel,staff_designation from atithi_private.active_memberships m
      where m.user_id=caller_id and m.role in ('manager','receptionist');
    return query select caller_id,'staff'::text,staff_hotel,staff_designation,false;
  else
    return query select caller_id,'guest'::text,null::uuid,null::text,false;
  end if;
end;
$$;
revoke all on function public.atithi_marketplace_account_profile(uuid) from public,anon,authenticated;
grant execute on function public.atithi_marketplace_account_profile(uuid) to service_role;

-- Current legacy RPCs below are redefined before switching the existing profile RPC.

create or replace function public.atithi_owner_inventory(caller_id uuid, change jsonb default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  item_id uuid := (change->>'id')::uuid;
begin
  if not atithi_private.has_legacy_owner_access(caller_id) then
    raise insufficient_privilege;
  end if;

  if change is not null then
    case change->>'kind'
      when 'category' then
        if item_id is null then
          insert into atithi_private.room_categories(name,advance_booking_enabled,advance_percent)
          values(change->>'name',(change->>'advance_booking_enabled')::boolean,(change->>'advance_percent')::numeric);
        else
          update atithi_private.room_categories set name=change->>'name',
            advance_booking_enabled=(change->>'advance_booking_enabled')::boolean,
            advance_percent=(change->>'advance_percent')::numeric where property_id=atithi_private.legacy_property() and id=item_id;
          if not found then raise no_data_found; end if;
        end if;
      when 'room' then
        if item_id is null then
          insert into public.rooms (code, name, capacity, nightly_rate_inr, active)
          values (change->>'code', change->>'name', (change->>'capacity')::smallint,
                  (change->>'nightly_rate_inr')::numeric, (change->>'active')::boolean) returning id into item_id;
        else
          update public.rooms set name = change->>'name', capacity = (change->>'capacity')::smallint,
            nightly_rate_inr = (change->>'nightly_rate_inr')::numeric, active = (change->>'active')::boolean
          where property_id=atithi_private.legacy_property() and id=item_id;
          if not found then raise no_data_found; end if;
        end if;
        if change ? 'category_id' then
          update public.rooms set category_id=(change->>'category_id')::uuid where property_id=atithi_private.legacy_property() and id=item_id;
        end if;
      when 'meal' then
        if item_id is null then
          insert into public.meal_options (code, name, price_per_serving_inr, category, active)
          values (change->>'code', change->>'name', (change->>'price_per_serving_inr')::numeric,
                  change->>'category', (change->>'active')::boolean);
        else
          update public.meal_options set name = change->>'name', category = coalesce(change->>'category', category),
            price_per_serving_inr = (change->>'price_per_serving_inr')::numeric,
            active = (change->>'active')::boolean where property_id=atithi_private.legacy_property() and id=item_id;
          if not found then raise no_data_found; end if;
        end if;
      else raise invalid_parameter_value;
    end case;
  end if;

  return jsonb_build_object(
    'categories', (select coalesce(jsonb_agg(to_jsonb(c) order by c.name), '[]') from atithi_private.room_categories c where c.property_id=atithi_private.legacy_property()),
    'rooms', (select coalesce(jsonb_agg(to_jsonb(r) order by r.code), '[]') from public.rooms r where r.property_id=atithi_private.legacy_property()),
    'meals', (select coalesce(jsonb_agg(to_jsonb(m) order by m.code), '[]') from public.meal_options m where m.property_id=atithi_private.legacy_property())
  );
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
      where n.property_id=atithi_private.legacy_property() and n.recipient_id = caller_id and (n.kind <> 'inquiry_received' or is_owner)
      order by n.created_at desc, n.id limit 21 offset row_offset
    ) q;
    return result;
  elsif operation = 'read' then
    update atithi_private.notifications set read_at = coalesce(read_at, now())
    where property_id=atithi_private.legacy_property() and id = target and recipient_id = caller_id and (kind <> 'inquiry_received' or is_owner);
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
    and (n.kind <> 'inquiry_received' or atithi_private.has_legacy_owner_access(caller_id));
$$;

create or replace function public.atithi_notification_page(caller_id uuid, read_items boolean, page_number integer)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(page) order by page.created_at desc, page.id), '[]'::jsonb)
  from (
    select n.id, n.kind, n.inquiry_id, n.booking_id, n.created_at, n.read_at
    from atithi_private.notifications n
    where n.property_id=atithi_private.legacy_property() and n.recipient_id = caller_id and (n.read_at is not null) = read_items
      and (n.kind <> 'inquiry_received' or atithi_private.has_legacy_owner_access(caller_id))
    order by n.created_at desc, n.id
    limit (case when read_items then 21 else 6 end)
    offset (page_number * case when read_items then 20 else 5 end)
  ) page;
$$;

-- Keep the existing RPC signature for callers that only require identity and role.
-- Both public profile RPCs now resolve the same canonical role.
create or replace function public.atithi_account_profile(caller_id uuid)
returns table(user_id uuid,role text)
language sql stable security definer set search_path='' as $$
  select p.user_id,p.role from public.atithi_marketplace_account_profile(caller_id) p;
$$;
revoke all on function public.atithi_account_profile(uuid) from public,anon,authenticated;
grant execute on function public.atithi_account_profile(uuid) to service_role;
