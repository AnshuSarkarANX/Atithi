set local search_path=public,extensions,pg_catalog;

alter table atithi_private.room_types add unique(property_id,id);
-- Independent price and closure layers. No two prices for the same type/night.
create table atithi_private.rate_rules (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null,
  type_id uuid not null,
  kind text not null check(kind in ('rate','closure')),
  nights daterange not null check(not isempty(nights) and not lower_inf(nights) and not upper_inf(nights)),
  amount numeric(10,2) check(amount>=0),
  check ((kind='rate')=(amount is not null)),
  foreign key(property_id,type_id) references atithi_private.room_types(property_id,id),
  exclude using gist (type_id with =, kind with =, nights with &&)
);

-- One exclusion constraint for maintenance and live reservations.
create table atithi_private.room_allocations (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null,
  room_id uuid not null,
  booking_id uuid,
  nights daterange not null check(not isempty(nights) and not lower_inf(nights) and not upper_inf(nights)),
  expires_at timestamptz,
  unique(booking_id,room_id),
  foreign key(property_id,room_id) references public.rooms(property_id,id),
  foreign key(property_id,booking_id) references public.bookings(property_id,id) on delete cascade,
  exclude using gist(room_id with =, nights with &&)
);
revoke all on atithi_private.rate_rules,atithi_private.room_allocations from public,anon,authenticated,service_role;
create index rules_property on atithi_private.rate_rules(property_id,type_id);
create index allocations_property on atithi_private.room_allocations(property_id,room_id);

insert into atithi_private.room_allocations(property_id,room_id,booking_id,nights,expires_at)
  select property_id,room_id,id,daterange(check_in,check_out,'[)'),case when status='held' then hold_expires_at end
  from public.bookings where status in ('confirmed','awaiting_approval','held');

create function atithi_private.sync_allocation() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' then
    delete from atithi_private.room_allocations where booking_id=old.id;
  end if;
  if new.status in ('confirmed','awaiting_approval','held') then
    insert into atithi_private.room_allocations(property_id,room_id,booking_id,nights,expires_at)
      values(new.property_id,new.room_id,new.id,daterange(new.check_in,new.check_out,'[)'),
        case when new.status='held' then new.hold_expires_at end);
  end if;
  return new;
end;
$$;
revoke all on function atithi_private.sync_allocation() from public,anon,authenticated,service_role;
create trigger sync_allocation after insert or update of status,check_in,check_out,room_id,hold_expires_at
  on public.bookings for each row execute function atithi_private.sync_allocation();

create or replace function atithi_private.room_occupied(unit uuid,arrival date,departure date)
returns boolean language sql stable set search_path='' as $$
  select exists(select from atithi_private.room_allocations a
    where a.room_id=unit and a.nights && daterange(arrival,departure,'[)')
      and (a.expires_at is null or a.expires_at>statement_timestamp()))
    or exists(select from public.rooms r join atithi_private.rate_rules x on x.type_id=r.room_type_id
      where r.id=unit and x.kind='closure' and x.nights && daterange(arrival,departure,'[)'));
$$;

create function atithi_private.stay_price(type_key uuid,base numeric,arrival date,departure date)
returns numeric language sql stable set search_path='' as $$
  select base*(departure-arrival)+coalesce(sum((amount-base)*
    (least(upper(nights),departure)-greatest(lower(nights),arrival))),0)
  from atithi_private.rate_rules where type_id=type_key and kind='rate' and nights && daterange(arrival,departure,'[)');
$$;
revoke all on function atithi_private.stay_price(uuid,numeric,date,date) from public,anon,authenticated,service_role;

-- Internal candidates only. Never send physical identifiers to guest clients.
create function atithi_private.stay_candidates(hotel uuid,arrival date,departure date)
returns jsonb language sql stable set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('unit',r.id,'type',t.id,'name',t.name,'capacity',t.capacity,
    'total',atithi_private.stay_price(t.id,r.nightly_rate_inr,arrival,departure)::text,
    'advance',t.advance) order by t.id,r.id),'[]')
  from public.rooms r join atithi_private.inventory_types t on t.id=r.room_type_id and t.property_id=r.property_id
    join atithi_private.properties p on p.id=r.property_id
  where p.id=hotel and p.status='published' and r.active and t.advance is not null
    and not atithi_private.room_occupied(r.id,arrival,departure);
$$;
revoke all on function atithi_private.stay_candidates(uuid,date,date) from public,anon,authenticated,service_role;

create function public.atithi_property_rates(caller_id uuid,hotel uuid,action text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  p atithi_private.properties%rowtype;
  arrival date := (payload->>'arrival')::date;
  departure date := (payload->>'departure')::date;
  today date := (statement_timestamp() at time zone 'Asia/Kolkata')::date;
  target uuid := (payload->>'target')::uuid;
  amount numeric := (payload->>'amount')::numeric;
begin
  if action not in ('read','preview') then
    perform 1 from atithi_private.properties where id=hotel for update;
  end if;
  select * into p from atithi_private.properties where id=hotel and status in ('published','paused');
  if not found or not exists(select from atithi_private.active_memberships where user_id=caller_id and property_id=hotel
      and role in ('owner','manager')) then
    raise sqlstate 'PT403' using message='Rates require owner or manager access to a published or paused hotel.';
  end if;
  if action in ('rate','closure','maintenance','preview') and
    (arrival is null or departure is null or arrival<today or departure<=arrival) then
    raise sqlstate 'PT400' using message='Choose today or later and an end date after the start date.';
  end if;
  if action='preview' then
    return jsonb_build_object('property_id',hotel,'candidates',atithi_private.stay_candidates(hotel,arrival,departure));
  elsif action in ('rate','closure') then
    if not exists(select from atithi_private.room_types where property_id=hotel and id=target)
      or (action='rate' and (amount is null or amount<0 or amount>99999999.99 or amount<>round(amount,2)))
      or (action='closure' and amount is not null) then
      raise sqlstate 'PT400' using message='Choose a room type and check the rate.';
    end if;
    insert into atithi_private.rate_rules(property_id,type_id,kind,nights,amount)
      values(hotel,target,action,daterange(arrival,departure,'[)'),amount);
  elsif action='maintenance' then
    perform 1 from public.rooms where property_id=hotel and id=target for update;
    if not found then raise sqlstate 'PT400' using message='Choose a room from this hotel.'; end if;
    update public.bookings set status='expired' where room_id=target and status='held' and hold_expires_at<=statement_timestamp();
    insert into atithi_private.room_allocations(property_id,room_id,nights)
      values(hotel,target,daterange(arrival,departure,'[)'));
  elsif action='remove' then
    delete from atithi_private.rate_rules where property_id=hotel and id=target and upper(nights)>today;
    if not found then
      delete from atithi_private.room_allocations where property_id=hotel and id=target and booking_id is null and upper(nights)>today;
      if not found then raise sqlstate 'PT409' using message='Rule no longer available. Refresh the list.'; end if;
    end if;
  elsif action<>'read' then raise sqlstate 'PT400' using message='Unknown rate action.';
  end if;
  return jsonb_build_object('property_id',hotel,'name',p.name,'status',p.status,'today',today,
    'types',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'capacity',capacity,
      'rate',rate,'advance',advance) order by name,id),'[]') from atithi_private.inventory_types where property_id=hotel),
    'rooms',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'number',code) order by code),'[]')
      from public.rooms where property_id=hotel),
    'rules',(select coalesce(jsonb_agg(to_jsonb(rule) order by arrival_date,id),'[]') from (
      select id,type_id target,kind,lower(nights) arrival_date,upper(nights) departure_date,rate_rules.amount::text
        from atithi_private.rate_rules where property_id=hotel and upper(nights)>today
      union all
      select id,room_id,'maintenance',lower(nights),upper(nights),null
        from atithi_private.room_allocations where property_id=hotel and booking_id is null and upper(nights)>today
    ) rule));
exception when exclusion_violation then
  raise sqlstate 'PT409' using message='Dates overlap an existing rule, booking or hold. Choose different dates.';
end;
$$;
revoke all on function public.atithi_property_rates(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.atithi_property_rates(uuid,uuid,text,jsonb) to service_role;

-- Keep the legacy quote and availability paths on the same stay pricing as V2.
create or replace function atithi_private.atithi_reserve(caller_id uuid, selection jsonb, request_key uuid default null,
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

  room_cost := atithi_private.stay_price(unit.room_type_id,unit.nightly_rate_inr,arrival,departure);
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

create or replace function atithi_private.atithi_availability(arrival date, departure date, guests integer)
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
      'room_total_inr', atithi_private.stay_price(r.room_type_id,r.nightly_rate_inr,arrival,departure),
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
