-- One marketplace reference, one immutable snapshot, one allocation per room.
create table atithi_private.reservations (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references atithi_private.properties(id),
  guest_id uuid not null references auth.users(id),
  request_id uuid not null,
  payload jsonb not null,
  snapshot jsonb not null,
  version text not null,
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  status text not null default 'held' check(status in ('held','expired')),
  unique(guest_id,request_id),
  unique(property_id,id)
);
revoke all on atithi_private.reservations from public,anon,authenticated,service_role;
alter table atithi_private.room_allocations
  add column reservation_id uuid,
  add column line_number integer,
  add foreign key(property_id,reservation_id) references atithi_private.reservations(property_id,id),
  add unique(reservation_id,line_number),
  add check((reservation_id is null and line_number is null) or
    (reservation_id is not null and booking_id is null and line_number is not null and line_number>0));

-- Reclaim stale marketplace locks for all writers including legacy bookings and maintenance.
create function atithi_private.reclaim_hold() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  delete from atithi_private.room_allocations
    where room_id=new.room_id and reservation_id is not null and expires_at<=statement_timestamp();
  return new;
end;
$$;
revoke all on function atithi_private.reclaim_hold() from public,anon,authenticated,service_role;
create trigger reclaim_hold before insert on atithi_private.room_allocations
  for each row execute function atithi_private.reclaim_hold();

-- A marketplace allocation is never an editable maintenance block.
create or replace function public.atithi_property_rates(caller_id uuid,hotel uuid,action text,payload jsonb)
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
      delete from atithi_private.room_allocations where property_id=hotel and id=target and booking_id is null and reservation_id is null and upper(nights)>today;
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
        from atithi_private.room_allocations where property_id=hotel and booking_id is null and reservation_id is null and upper(nights)>today
    ) rule));
exception when exclusion_violation then
  raise sqlstate 'PT409' using message='Dates overlap an existing rule, booking or hold. Choose different dates.';
end;
$$;
revoke all on function public.atithi_property_rates(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.atithi_property_rates(uuid,uuid,text,jsonb) to service_role;


create function public.atithi_checkout(caller_id uuid, selection jsonb, request_key uuid, reviewed text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  prior atithi_private.reservations%rowtype;
  hotel uuid;
  arrival date := (selection->>'check_in')::date;
  departure date := (selection->>'check_out')::date;
  email_address text;
  listing jsonb;
  choice jsonb;
  candidate jsonb;
  units uuid[] := '{}';
  lines jsonb := '[]';
  dishes jsonb;
  dish jsonb;
  menu jsonb;
  duration integer;
  cost numeric;
  food numeric;
  deposit numeric;
  rooms numeric := 0;
  meals numeric := 0;
  advance numeric := 0;
  snapshot jsonb;
  signature text;
begin
  if request_key is not null then
    perform pg_advisory_xact_lock(hashtextextended(caller_id::text || request_key::text,1));
    select * into prior from atithi_private.reservations where guest_id=caller_id and request_id=request_key;
    if found then
      if prior.payload is distinct from selection or prior.version is distinct from reviewed then
        raise sqlstate 'PT409' using message='This request was used for another quote. Review again.';
      end if;
      return jsonb_build_object('id',prior.id,'hold_expires_at',prior.expires_at);
    end if;
  end if;
  select email into email_address from auth.users where id=caller_id and email_confirmed_at is not null;
  if email_address is null then raise sqlstate 'PT403' using message='Sign in with a verified email.'; end if;
  select id into hotel from atithi_private.properties where slug=selection->>'slug' and status='published' for update;
  if hotel is null then raise sqlstate 'PT409' using message='Hotel unavailable. Return to search.'; end if;
  select hold_minutes into duration from atithi_private.inventory_settings where property_id=hotel for share;
  if duration is null then raise sqlstate 'PT503' using message='Hold settings unavailable.'; end if;
  listing := public.atithi_hotel_selection(selection->>'slug',arrival,departure);
  for choice in select value from jsonb_array_elements(selection->'choices') loop
    select value into candidate from jsonb_array_elements(listing->'candidates')
      where value->>'type'=choice->>'type' and (value->>'unit')::uuid<>all(units) limit 1;
    if candidate is null or (choice->>'adults')::integer+jsonb_array_length(choice->'children')>(candidate->>'capacity')::integer then
      raise sqlstate 'PT409' using message='Room availability changed. Check the room selection.';
    end if;
    units := array_append(units,(candidate->>'unit')::uuid);
    for menu in select value from jsonb_each(choice->'plan') loop
      if (select count(distinct value->>'category') from jsonb_array_elements(listing->'meals')
        where menu ? (value->>'id')) <> (select count(*) from jsonb_object_keys(menu)) then
        raise sqlstate 'PT409' using message='Check available dishes and select one per category.';
      end if;
    end loop;
    food := 0;
    dishes := '[]';
    for dish in select value from jsonb_array_elements(listing->'meals') where (choice->'servings') ? (value->>'id') loop
      food := food+(dish->>'price')::numeric*(choice->'servings'->>(dish->>'id'))::numeric;
      dishes := dishes || dish;
    end loop;
    cost := (candidate->>'total')::numeric;
    deposit := round((cost+food)*(candidate->>'advance')::numeric/100,2);
    rooms := rooms+cost;
    meals := meals+food;
    advance := advance+deposit;
    lines := lines || jsonb_build_object('name',candidate->>'name','rate',cost::text,'advance',deposit::text,
      'base',(select rate from atithi_private.inventory_types where id=(choice->>'type')::uuid),
      'overrides',(select coalesce(jsonb_agg(jsonb_build_object('from',greatest(lower(nights),arrival),
        'until',least(upper(nights),departure),'rate',amount::text) order by nights),'[]')
        from atithi_private.rate_rules where type_id=(choice->>'type')::uuid and kind='rate'
          and nights && daterange(arrival,departure,'[)')),
      'percent',candidate->>'advance','food',round(food,2)::text,'dishes',dishes,'choice',choice);
  end loop;
  if cardinality(units)=0 then raise sqlstate 'PT400' using message='Select rooms.'; end if;
  snapshot := jsonb_build_object('hotel',listing->>'name','email',email_address,'lines',lines,'hold_minutes',duration,
    'arrival',listing->>'checkin','departure',listing->>'checkout','confirmation',listing->>'confirmation',
    'cancellation',listing->>'cancellation','deadline',listing->'deadline','total',round(rooms+meals,2)::text,
    'advance',advance::text,'balance',round(rooms+meals-advance,2)::text);
  signature := encode(sha256(convert_to(jsonb_build_array(caller_id,selection,snapshot)::text,'UTF8')),'hex');
  if request_key is null then return jsonb_build_object('quote',snapshot,'version',signature); end if;
  if signature is distinct from reviewed then
    raise sqlstate 'PT409' using message='Prices or booking details changed. Review a fresh quote.';
  end if;
  update public.bookings set status='expired' where room_id=any(units) and status='held' and hold_expires_at<=statement_timestamp();
  insert into atithi_private.reservations(property_id,guest_id,request_id,payload,snapshot,version,expires_at)
    values(hotel,caller_id,request_key,selection,snapshot,signature,clock_timestamp()+make_interval(mins=>duration))
    returning * into prior;
  insert into atithi_private.room_allocations(property_id,room_id,reservation_id,line_number,nights,expires_at)
    select hotel,unit,prior.id,n,daterange(arrival,departure,'[)'),prior.expires_at
      from unnest(units) with ordinality as u(unit,n);
  return jsonb_build_object('id',prior.id,'hold_expires_at',prior.expires_at);
exception when exclusion_violation then
  raise sqlstate 'PT409' using message='Rooms no longer available. Refresh and review again.';
end;
$$;
revoke all on function public.atithi_checkout(uuid,jsonb,uuid,text) from public,anon,authenticated;
grant execute on function public.atithi_checkout(uuid,jsonb,uuid,text) to service_role;

create function public.atithi_guest_stays(caller_id uuid, booking_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  with stays as (
    select b.created_at,b.id,old.value || jsonb_build_object('hotel',p.name) as item
    from jsonb_array_elements(public.atithi_my_bookings(caller_id,booking_id)) old(value)
    join public.bookings b on b.id=(old.value->>'id')::uuid
    join atithi_private.properties p on p.id=b.property_id
    union all
    select r.created_at,r.id,jsonb_build_object('id',r.id,'hotel',snapshot->>'hotel','stay',snapshot,
      'guest_name',payload->>'name','guest_email',snapshot->>'email','phone',payload->>'phone',
      'special_requirements',payload->>'requests','check_in',payload->>'check_in','check_out',payload->>'check_out',
      'guests',payload->'guests','hold_expires_at',expires_at,
      'status',case when expires_at<=statement_timestamp() then 'expired' else status end)
    from atithi_private.reservations r where r.guest_id=caller_id and (booking_id is null or r.id=booking_id)
  )
  select coalesce(jsonb_agg(item order by created_at desc,id),'[]') from stays;
$$;
revoke all on function public.atithi_guest_stays(uuid,uuid) from public,anon,authenticated;
grant execute on function public.atithi_guest_stays(uuid,uuid) to service_role;

create index pending_stay_deadlines on atithi_private.reservations(expires_at) where status='held';
create or replace function atithi_private.expire_holds() returns void
language sql set search_path='' as $$
  update public.bookings set status='expired' where status='held' and hold_expires_at<=statement_timestamp();
  update atithi_private.reservations set status='expired' where status='held' and expires_at<=statement_timestamp();
  delete from atithi_private.room_allocations where reservation_id is not null and expires_at<=statement_timestamp();
$$;
