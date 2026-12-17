-- V1 remains a single-property client. A missing property on a legacy insert
-- always means Moi Achhin. Future marketplace commands must supply the key.
create table atithi_private.properties (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (btrim(name) <> ''),
  locality text not null check (btrim(locality) <> ''),
  state text not null check (btrim(state) <> ''),
  status text not null default 'draft' check (status in ('draft','published','paused'))
);
insert into atithi_private.properties(id,slug,name,locality,state,status) values
  ('50000000-0000-4000-8000-000000000001','moi-achhin','Moi Achhin Hotel & Lodging','Tenga','Arunachal Pradesh','published');

create function atithi_private.legacy_property() returns uuid
language sql immutable set search_path = '' as $$
  select '50000000-0000-4000-8000-000000000001'::uuid
$$;
revoke all on function atithi_private.legacy_property() from public, anon, authenticated, service_role;

-- Membership import is a snapshot. V1 authorization still resolves the
-- current verified allow-list on every request until the membership cutover.
create table atithi_private.property_memberships (
  property_id uuid not null references atithi_private.properties,
  user_id uuid not null references auth.users,
  role text not null check (role in ('owner','manager','receptionist')),
  primary key (property_id,user_id)
);
create index property_memberships_user_idx on atithi_private.property_memberships(user_id);
insert into atithi_private.property_memberships
select atithi_private.legacy_property(), p.user_id, 'owner'
from atithi_private.profiles p
where exists (select from public.atithi_account_profile(p.user_id) where role='owner');

alter table atithi_private.inventory_settings
  add column property_id uuid not null default atithi_private.legacy_property() references atithi_private.properties,
  drop constraint inventory_settings_pkey, add primary key (property_id);

alter table atithi_private.room_categories
  add column property_id uuid not null default atithi_private.legacy_property() references atithi_private.properties,
  add unique(property_id,id);
drop index atithi_private.room_categories_name_idx;
create unique index room_categories_name_idx on atithi_private.room_categories(property_id,lower(name));

alter table public.meal_options
  add column property_id uuid not null default atithi_private.legacy_property() references atithi_private.properties,
  drop constraint meal_options_code_key, add unique(property_id,code), add unique(property_id,id);

-- Preserve category advance rules by reference. Group only units with
-- matching policy, capacity and rate. Labels remain on the physical units.
create table atithi_private.room_types (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null,
  category_id uuid not null,
  capacity smallint not null check (capacity > 0),
  nightly_rate_inr numeric(10,2) not null check (nightly_rate_inr between 0 and 99999999.99),
  foreign key(property_id,category_id) references atithi_private.room_categories(property_id,id),
  unique(property_id,category_id,capacity,nightly_rate_inr),
  unique(property_id,id,category_id,capacity,nightly_rate_inr)
);
alter table public.rooms
  add column property_id uuid not null default atithi_private.legacy_property() references atithi_private.properties,
  add column room_type_id uuid,
  drop constraint rooms_code_key, add unique(property_id,code), add unique(property_id,id),
  add foreign key(property_id,category_id) references atithi_private.room_categories(property_id,id);

insert into atithi_private.room_types(property_id,category_id,capacity,nightly_rate_inr)
select distinct property_id,category_id,capacity,nightly_rate_inr from public.rooms;
update public.rooms r set room_type_id=t.id from atithi_private.room_types t
where (r.property_id,r.category_id,r.capacity,r.nightly_rate_inr)
    = (t.property_id,t.category_id,t.capacity,t.nightly_rate_inr);
alter table public.rooms alter column room_type_id set not null,
  add foreign key(property_id,room_type_id,category_id,capacity,nightly_rate_inr)
  references atithi_private.room_types(property_id,id,category_id,capacity,nightly_rate_inr);
create index rooms_property_type_idx on public.rooms(property_id,room_type_id);

-- Old editors and seeds supply physical room fields only. Never silently
-- replace an explicitly supplied foreign type or move a unit across hotels.
create function atithi_private.assign_legacy_type() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op='UPDATE' then
    if new.property_id <> old.property_id then
      raise exception using errcode='23514', message='Room property cannot change';
    end if;
    if new.room_type_id is distinct from old.room_type_id then return new; end if;
  elsif new.room_type_id is not null then
    return new;
  end if;
  select id into new.room_type_id from atithi_private.room_types
    where (property_id,category_id,capacity,nightly_rate_inr)
        = (new.property_id,new.category_id,new.capacity,new.nightly_rate_inr);
  if not found then
    insert into atithi_private.room_types(property_id,category_id,capacity,nightly_rate_inr)
    values(new.property_id,new.category_id,new.capacity,new.nightly_rate_inr)
    on conflict(property_id,category_id,capacity,nightly_rate_inr)
      do update set capacity=excluded.capacity
    returning id into new.room_type_id;
  end if;
  return new;
end;
$$;
create trigger assign_legacy_type before insert or update of property_id,category_id,capacity,nightly_rate_inr
on public.rooms for each row execute function atithi_private.assign_legacy_type();

alter table public.bookings
  add column property_id uuid not null default atithi_private.legacy_property() references atithi_private.properties,
  add unique(property_id,id), add unique(property_id,id,room_id),
  drop constraint guest_request_unique, add unique(property_id,guest_user_id,request_id),
  add foreign key(property_id,room_id) references public.rooms(property_id,id);

-- V1 parent still owns dates, status, exclusion and quote. Avoid duplicating
-- those values. The one-room bridge is replaced during multi-room allocation.
create table atithi_private.booking_rooms (
  property_id uuid not null,
  booking_id uuid not null,
  room_id uuid not null,
  primary key(property_id,booking_id),
  foreign key(property_id,booking_id,room_id) references public.bookings(property_id,id,room_id)
    on update cascade on delete cascade,
  foreign key(property_id,room_id) references public.rooms(property_id,id)
);
create index booking_rooms_unit_idx on atithi_private.booking_rooms(property_id,room_id);
insert into atithi_private.booking_rooms select property_id,id,room_id from public.bookings;
create function atithi_private.attach_legacy_room() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into atithi_private.booking_rooms values(new.property_id,new.id,new.room_id);
  return new;
end;
$$;
create trigger attach_legacy_room after insert on public.bookings
for each row execute function atithi_private.attach_legacy_room();

alter table atithi_private.inquiries
  add column property_id uuid not null default atithi_private.legacy_property() references atithi_private.properties,
  add unique(property_id,id),
  drop constraint inquiries_sender_id_request_id_key, add unique(property_id,sender_id,request_id);
alter table atithi_private.notifications
  add column property_id uuid not null default atithi_private.legacy_property() references atithi_private.properties,
  add foreign key(property_id,inquiry_id) references atithi_private.inquiries(property_id,id) on delete cascade,
  add foreign key(property_id,booking_id) references public.bookings(property_id,id) on delete cascade;
create index notifications_property_recipient_idx on atithi_private.notifications(property_id,recipient_id,created_at desc);
create index inquiries_property_created_idx on atithi_private.inquiries(property_id,created_at desc);

create or replace function atithi_private.notify_booking_confirmation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into atithi_private.notifications(property_id,recipient_id,kind,booking_id)
  values(new.property_id,new.guest_user_id,'booking_confirmed',new.id) on conflict do nothing;
  return new;
end;
$$;

alter table atithi_private.properties enable row level security;
alter table atithi_private.property_memberships enable row level security;
alter table atithi_private.room_types enable row level security;
alter table atithi_private.booking_rooms enable row level security;
revoke all on atithi_private.properties,atithi_private.property_memberships,
  atithi_private.room_types,atithi_private.booking_rooms from public,anon,authenticated,service_role;
revoke all on function atithi_private.assign_legacy_type(),atithi_private.attach_legacy_room()
  from public,anon,authenticated,service_role;

-- Pin V1 RPCs to the original property, including lookups by supplied UUID.
create function public.atithi_foundation_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'rooms',(select count(*) from public.rooms where active and property_id=atithi_private.legacy_property()),
    'meals',(select count(*) from public.meal_options where active and property_id=atithi_private.legacy_property())
  )
$$;
revoke all on function public.atithi_foundation_status() from public,anon,authenticated;
grant execute on function public.atithi_foundation_status() to service_role;

create or replace function public.atithi_owner_inventory(caller_id uuid, change jsonb default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  item_id uuid := (change->>'id')::uuid;
begin
  if not exists (
    select 1 from public.atithi_account_profile(caller_id) where role = 'owner'
  ) then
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

create or replace function public.atithi_reserve(caller_id uuid, selection jsonb, request_key uuid default null,
  reviewed_quote text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  unit public.rooms%rowtype;
  settings atithi_private.inventory_settings%rowtype;
  category atithi_private.room_categories%rowtype;
  previous public.bookings%rowtype;
  arrival date := (selection->>'check_in')::date;
  departure date := (selection->>'check_out')::date;
  guests integer := (selection->>'guests')::integer;
  email_address text;
  dish record;
  servings integer;
  meal_lines jsonb := '[]'::jsonb;
  meal_cost numeric := 0.00;
  room_cost numeric;
  total numeric;
  snapshot jsonb;
  version text;
  booking_id uuid;
begin
  select email into strict email_address from auth.users where id=caller_id;
  if request_key is not null then
    perform pg_advisory_xact_lock(hashtextextended(caller_id::text || request_key::text,0));
    select * into previous from public.bookings where property_id=atithi_private.legacy_property() and guest_user_id=caller_id and request_id=request_key;
    if found then
      if previous.selections is distinct from selection then
        raise exception using errcode='PT409', message='This request was used for a different stay.';
      end if;
      return public.atithi_my_bookings(caller_id,previous.id)->0;
    end if;
  end if;

  select * into strict settings from atithi_private.inventory_settings where property_id=atithi_private.legacy_property() and singleton for share;
  if settings.hold_minutes is null then
    raise exception using errcode='PT503', message='Reservation settings have not been configured yet.';
  end if;
  if arrival is null or departure is null or arrival < (clock_timestamp() at time zone 'Asia/Kolkata')::date
    or departure <= arrival
    or guests is null or guests not between 1 and 32767 then
    raise exception using errcode='PT400', message='Check your dates and guest count.';
  end if;

  select * into unit from public.rooms where property_id=atithi_private.legacy_property() and id=(selection->>'room_id')::uuid for update;
  if not found or not unit.active or unit.capacity < guests then
    raise exception using errcode='PT409', message='This room is unavailable for your party.';
  end if;
  select * into strict category from atithi_private.room_categories where id=unit.category_id for share;
  if not category.advance_booking_enabled then
    raise exception using errcode='PT409', message='Online reservations are closed for this room category.';
  end if;
  if request_key is not null then
    update public.bookings set status='expired' where room_id=unit.id
      and status='held' and hold_expires_at <= clock_timestamp();
  end if;
  if atithi_private.room_occupied(unit.id,arrival,departure) then
    raise exception using errcode='PT409', message='This room is already occupied for those dates.';
  end if;

  for dish in select m.* from public.meal_options m where m.property_id=atithi_private.legacy_property() and m.active and m.category is not null
    and (selection->'meals') ? m.id::text order by m.id for share loop
    servings := (selection->'meals'->>dish.id::text)::integer;
    if servings is null or servings not between 1 and 32767 then
      raise exception using errcode='PT400', message='Invalid meal quantity.';
    end if;
    meal_cost := meal_cost + servings * dish.price_per_serving_inr;
    meal_lines := meal_lines || jsonb_build_object('meal_id',dish.id,'name',dish.name,'category',dish.category,
      'servings',servings,'price_per_serving_inr',dish.price_per_serving_inr,
      'line_total_inr',servings * dish.price_per_serving_inr);
  end loop;
  if jsonb_array_length(meal_lines) <> (select count(*) from jsonb_object_keys(selection->'meals')) then
    raise exception using errcode='PT409', message='A selected meal is no longer available.';
  end if;

  -- Each dated menu replaces the daily default. Older requests contain one undated menu.
  if exists (
    select 1 from jsonb_each(coalesce(selection->'meal_plan',jsonb_build_object('daily',selection->'meals'))) as menus(day, menu)
    cross join lateral jsonb_object_keys(menus.menu) as choices(id)
    join public.meal_options m on m.property_id=unit.property_id and m.id = choices.id::uuid
    group by menus.day, m.category having count(*) > 1
  ) then
    raise exception using errcode='PT400', message='Choose one dish per meal category for each day.';
  end if;

  room_cost := unit.nightly_rate_inr * (departure-arrival);
  total := room_cost + meal_cost;
  snapshot := jsonb_build_object('currency','INR','room_name',unit.name,'category_id',category.id,'category_name',category.name,'nights',departure-arrival,
    'nightly_rate_inr',unit.nightly_rate_inr,'room_total_inr',room_cost,'meals',meal_lines,
    'meal_total_inr',meal_cost,'total_inr',total,'advance_percent',category.advance_percent,
    'advance_inr',round(total * category.advance_percent / 100,2),'hold_minutes',settings.hold_minutes);
  version := md5((selection || jsonb_build_object('quote',snapshot))::text);
  if request_key is null then return jsonb_build_object('quote',snapshot,'version',version); end if;
  if reviewed_quote is distinct from version then
    raise exception using errcode='PT409', message='The quote changed. Review a new quote before holding this room.';
  end if;
  insert into public.bookings(room_id,guest_user_id,guest_name,guest_email,guest_count,check_in,check_out,
    nightly_rate_inr,status,request_id,selections,quote,hold_expires_at)
  values(unit.id,caller_id,selection->>'guest_name',email_address,guests,arrival,departure,
    unit.nightly_rate_inr,'held',request_key,selection,snapshot,clock_timestamp()+make_interval(mins=>settings.hold_minutes))
  returning id into booking_id;
  return public.atithi_my_bookings(caller_id,booking_id)->0;
end;
$$;

create or replace function public.atithi_availability(arrival date, departure date, guests integer)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if arrival is null or departure is null or arrival < (now() at time zone 'Asia/Kolkata')::date
     or departure <= arrival or guests is null or guests not between 1 and 32767 then
    raise invalid_parameter_value using message = 'Enter a current or future stay and a positive guest count.';
  end if;

  return jsonb_build_object(
    'nights', departure - arrival,
    'rooms', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id, 'code', r.code, 'name', r.name, 'capacity', r.capacity,
      'nightly_rate_inr', r.nightly_rate_inr, 'category_name', c.name,
      'room_total_inr', r.nightly_rate_inr * (departure - arrival),
      'advance_booking_enabled', c.advance_booking_enabled,
      'advance_percent', case when c.advance_booking_enabled then c.advance_percent end) order by r.nightly_rate_inr, r.code), '[]')
      from public.rooms r join atithi_private.room_categories c on c.id=r.category_id
      where r.property_id=atithi_private.legacy_property() and r.active and r.capacity >= guests and not atithi_private.room_occupied(r.id,arrival,departure)),
    'meals', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'code', m.code, 'name', m.name, 'category', m.category, 'price_per_serving_inr', m.price_per_serving_inr)
      order by m.code), '[]') from public.meal_options m where m.property_id=atithi_private.legacy_property() and m.active and m.category is not null)
  );
end;
$$;

create or replace function public.atithi_my_bookings(caller_id uuid, booking_id uuid default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',b.id, 'room_name',coalesce(b.quote->>'room_name',r.name),
    'guest_name',b.guest_name, 'guest_email',b.guest_email, 'guests',b.guest_count,
    'check_in',b.check_in, 'check_out',b.check_out, 'hold_expires_at',b.hold_expires_at,
    'meal_plan',b.selections->'meal_plan',
    'special_requirements',coalesce(b.selections->>'special_requirements',''),
    'status',case when b.status = 'held' and b.hold_expires_at <= statement_timestamp()
                  then 'expired' else b.status::text end, 'quote',b.quote
  ) order by b.created_at desc,b.id), '[]') from public.bookings b join public.rooms r on r.id=b.room_id
  where b.property_id=atithi_private.legacy_property() and b.guest_user_id=caller_id and (booking_id is null or b.id=booking_id);
$$;

create or replace function public.atithi_communication(caller_id uuid, operation text, payload jsonb)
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
    on conflict (property_id, sender_id, request_id) do nothing returning * into item;
    if found then
      insert into atithi_private.notifications(recipient_id, kind, inquiry_id)
      select u.id, 'inquiry_received', item.id from atithi_private.role_allowlist a
      join auth.users u on lower(u.email) = a.email
      where a.role = 'owner' and exists(select from public.atithi_account_profile(u.id) where role = 'owner');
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
revoke all on function public.atithi_communication(uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.atithi_communication(uuid,text,jsonb) to service_role;

create or replace function public.atithi_unread_notifications(caller_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('unread_count', count(*))
  from atithi_private.notifications n
  where n.property_id=atithi_private.legacy_property() and n.recipient_id = caller_id and n.read_at is null
    and (n.kind <> 'inquiry_received' or exists (
      select from public.atithi_account_profile(caller_id) where role = 'owner'
    ));
$$;
revoke all on function public.atithi_unread_notifications(uuid) from public, anon, authenticated;
grant execute on function public.atithi_unread_notifications(uuid) to service_role;

create or replace function public.atithi_notification_page(caller_id uuid, read_items boolean, page_number integer)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(page) order by page.created_at desc, page.id), '[]'::jsonb)
  from (
    select n.id, n.kind, n.inquiry_id, n.booking_id, n.created_at, n.read_at
    from atithi_private.notifications n
    where n.property_id=atithi_private.legacy_property() and n.recipient_id = caller_id and (n.read_at is not null) = read_items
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
