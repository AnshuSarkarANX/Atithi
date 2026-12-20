-- Hotel-level child meal prices. Null retains existing per-serving prices.
create function atithi_private.valid_meal_policy(policy jsonb)
returns boolean language plpgsql immutable set search_path='' as $$
declare
  free_through integer;
  adult_from integer;
  child_percent integer;
begin
  if policy is null then return true; end if;
  if jsonb_typeof(policy)<>'object' or not policy ?& array['free_through','adult_from','child_percent'] then return false; end if;
  if (select count(*) from jsonb_object_keys(policy))<>3 or
     exists(select from jsonb_each(policy) as item where jsonb_typeof(item.value)<>'number' or item.value::text !~ '^(-1|[0-9]{1,3})$')
     then return false; end if;
  free_through:=(policy->>'free_through')::integer;
  adult_from:=(policy->>'adult_from')::integer;
  child_percent:=(policy->>'child_percent')::integer;
  return free_through>=-1 and adult_from between 0 and 18 and free_through<adult_from and child_percent between 0 and 100;
end $$;
alter table atithi_private.properties add column meal_policy jsonb
  check (atithi_private.valid_meal_policy(meal_policy));
revoke all on function atithi_private.valid_meal_policy(jsonb) from public,anon,authenticated,service_role;

create function atithi_private.guest_meal_price(rate numeric,choice jsonb,policy jsonb)
returns numeric language sql immutable set search_path='' as $$
  select rate*(choice->>'adults')::integer+
    coalesce(sum(case when policy is null or age::integer>=(policy->>'adult_from')::integer then rate
      when age::integer<=(policy->>'free_through')::integer then 0
      else round(rate*(policy->>'child_percent')::numeric/100,2) end),0)
  from jsonb_array_elements_text(choice->'children') as children(age)
$$;
revoke all on function atithi_private.guest_meal_price(numeric,jsonb,jsonb) from public,anon,authenticated,service_role;

create or replace function public.atithi_hotel_selection(listing text,arrival date,departure date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  hotel atithi_private.properties%rowtype;
  offer jsonb;
begin
  select * into hotel from atithi_private.properties where slug=listing;
  if not found or hotel.status='draft' then return '{"status":"unavailable"}'; end if;
  if hotel.status='paused' then return '{"status":"paused"}'; end if;
  offer := public.atithi_marketplace(listing,arrival,departure,listing)->0;
  return offer || jsonb_build_object(
    'status','published','meal_policy',hotel.meal_policy,
    'address',concat_ws(', ',hotel.registration->>'address',offer->>'location',hotel.registration->>'pin'),
    'description',hotel.registration->>'description',
    'phone',hotel.registration->>'phone',
    'checkin',coalesce(hotel.registration->'policies'->>'arrival',atithi_private.registration_defaults()->>'arrival'),
    'checkout',coalesce(hotel.registration->'policies'->>'departure',atithi_private.registration_defaults()->>'departure'),
    'details',(select coalesce(jsonb_object_agg(t.id,jsonb_build_object('beds',t.beds,'photos',t.photos)),'{}')
      from atithi_private.room_types t where t.property_id=hotel.id
      and exists(select from public.rooms r where r.room_type_id=t.id and r.active)),
    'meals',(select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,
      'category',m.category,'price',m.price_per_serving_inr::text) order by m.category,m.name,m.id),'[]')
      from public.meal_options m where m.property_id=hotel.id and m.active and m.category is not null)
  );
end;
$$;
create or replace function atithi_private.atithi_checkout(caller_id uuid, selection jsonb, request_key uuid, reviewed text)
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
  meal_policy jsonb;
  guest_count integer;
  computed_servings jsonb;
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
  meal_policy:=nullif(listing->'meal_policy','null'::jsonb);
  for choice in select value from jsonb_array_elements(selection->'choices') loop
    select value into candidate from jsonb_array_elements(listing->'candidates')
      where value->>'type'=choice->>'type' and (value->>'unit')::uuid<>all(units) limit 1;
    cost := atithi_private.group_price(candidate,choice);
    if cost is null then
      raise sqlstate 'PT409' using message='Room availability changed. Check the room selection.';
    end if;
    units := array_append(units,(candidate->>'unit')::uuid);
    guest_count:=(choice->>'adults')::integer+jsonb_array_length(choice->'children');
    for menu in select value from jsonb_each(choice->'plan') loop
      if meal_policy is not null and exists(select from jsonb_each_text(menu) as item where item.value::integer<>guest_count) then
        raise sqlstate 'PT400' using message='Select meals for every guest assigned to the room.';
      end if;
      if (select count(distinct value->>'category') from jsonb_array_elements(listing->'meals')
        where menu ? (value->>'id')) <> (select count(*) from jsonb_object_keys(menu)) then
        raise sqlstate 'PT409' using message='Check available dishes and select one per category.';
      end if;
    end loop;
    if meal_policy is not null then
      select coalesce(jsonb_object_agg(id,servings),'{}'::jsonb) into computed_servings
      from (
        select dish_id as id,sum(quantity::integer) as servings
        from generate_series(0,departure-arrival-1) as night(offset_days)
        cross join lateral jsonb_each_text(coalesce(choice->'plan'->((arrival+offset_days)::text),choice->'plan'->'daily','{}'::jsonb))
          as menu_item(dish_id,quantity)
        group by dish_id
      ) as expected;
      if computed_servings is distinct from choice->'servings' then
        raise sqlstate 'PT400' using message='Meal quantities must match the scheduled guests and nights.';
      end if;
    end if;
    food := 0;
    dishes := '[]';
    for dish in select value from jsonb_array_elements(listing->'meals') where (choice->'servings') ? (value->>'id') loop
      if meal_policy is null then
        food := food+(dish->>'price')::numeric*(choice->'servings'->>(dish->>'id'))::numeric;
      else
        food := food+atithi_private.guest_meal_price((dish->>'price')::numeric,choice,meal_policy)*
          ((choice->'servings'->>(dish->>'id'))::numeric/guest_count);
      end if;
      dishes := dishes || dish;
    end loop;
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
  if meal_policy is not null then snapshot:=snapshot||jsonb_build_object('meal_policy',meal_policy); end if;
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

create or replace function public.atithi_property_inventory(caller_id uuid, hotel uuid, change jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  p atithi_private.properties%rowtype;
  kind text := change->>'kind';
  item uuid := (change->>'id')::uuid;
  expected text := change->>'version';
  category uuid;
  target atithi_private.room_types%rowtype;
  unit public.rooms%rowtype;
  number text;
  path text := change->>'path';
  floor_name text := coalesce(change->>'floor','');
  today date := (now() at time zone 'Asia/Kolkata')::date;
  advance numeric := (change->>'advance')::numeric;
  removed text;
begin
  if change is not null then
    perform 1 from atithi_private.properties where id=hotel for update;
  end if;
  select * into p from atithi_private.properties where id=hotel and status in ('published','paused');
  if not found or not exists(select from atithi_private.active_memberships
    where user_id=caller_id and property_id=hotel and role in ('owner','manager')) then
    raise sqlstate 'PT403' using message='Inventory requires owner or manager access to a published or paused hotel.';
  end if;

  if change is not null then
    if kind in ('type','photo','remove_photo') and item is not null then
      select t.* into target from atithi_private.room_types t join atithi_private.room_categories c on c.id=t.category_id
        where t.id=item and t.property_id=hotel and t.xmin::text||'-'||c.xmin::text=expected for update of t,c;
      if not found then raise sqlstate 'PT409' using message='Room type changed. Refresh and reopen it.'; end if;
    end if;
    if kind='meal_policy' then
      if (change->>'revision')::integer is distinct from p.revision then
        raise sqlstate 'PT409' using message='Meal policy changed. Refresh and try again.';
      end if;
      if not atithi_private.valid_meal_policy(nullif(change->'meal_policy','null'::jsonb)) then
        raise sqlstate 'PT400' using message='Check meal ages and child price percentage.';
      end if;
      update atithi_private.properties set meal_policy=nullif(change->'meal_policy','null'::jsonb),revision=revision+1
        where id=hotel returning * into p;
    elsif kind='type' then
      if change ? 'child_policy' and not atithi_private.valid_child_policy(nullif(change->'child_policy','null'::jsonb),(change->>'capacity')::integer) then
        raise sqlstate 'PT400' using message='Check age bands, capacity and child charges.';
      end if;
      if exists(select from atithi_private.inventory_types t where t.property_id=hotel
        and lower(t.name)=lower(change->>'name') and t.id is distinct from item) then
        raise sqlstate 'PT409' using message='Choose a different room type name.';
      end if;
      if item is null then
        insert into atithi_private.room_categories(property_id,name,advance_booking_enabled,advance_percent)
          values(hotel,change->>'name',advance is not null,advance) returning id into category;
        insert into atithi_private.room_types(property_id,category_id,label,beds,capacity,nightly_rate_inr,child_policy)
          values(hotel,category,change->>'name',change->>'beds',(change->>'capacity')::smallint,(change->>'rate')::numeric,nullif(change->'child_policy','null'::jsonb));
      else
        category := target.category_id;
        perform 1 from public.rooms where property_id=hotel and room_type_id=item for update;
        if target.capacity>(change->>'capacity')::int and exists(
          select from public.rooms r join public.bookings b on b.room_id=r.id
          where r.property_id=hotel and r.room_type_id=item and b.check_out>today and b.guest_count>(change->>'capacity')::int
          and (b.status in ('confirmed','awaiting_approval') or (b.status='held' and b.hold_expires_at>now()))) then
          raise sqlstate 'PT409' using message='This capacity would exclude guests on an existing booking or hold.';
        end if;
        if exists(select from atithi_private.room_types where category_id=category and id<>item) then
          -- V1 categories can contain several types. Isolate the edited policy.
          insert into atithi_private.room_categories(property_id,name,advance_booking_enabled,advance_percent)
            values(hotel,change->>'name',advance is not null,advance) returning id into category;
        else
          update atithi_private.room_categories set advance_booking_enabled=advance is not null,advance_percent=advance
            where id=category and property_id=hotel;
        end if;
        update atithi_private.room_types set label=change->>'name',beds=change->>'beds',category_id=category,
          capacity=(change->>'capacity')::smallint,nightly_rate_inr=(change->>'rate')::numeric,
          child_policy=case when change ? 'child_policy' then nullif(change->'child_policy','null'::jsonb) else target.child_policy end where id=item and property_id=hotel;
      end if;
    elsif kind in ('photo','remove_photo') then
      if item is null or path is null or path not like hotel::text||'/'||item::text||'/%' then
        raise sqlstate 'PT400' using message='Invalid room photo.';
      end if;
      if kind='photo' then
        if cardinality(target.photos)>=8 or path=any(target.photos) or not exists(
          select from storage.objects where bucket_id='room-photos' and name=path) then
          raise sqlstate 'PT409' using message='Check the photo and the eight-photo limit.';
        end if;
        update atithi_private.room_types set photos=array_append(photos,path) where id=item and property_id=hotel;
      else
        if not (path=any(target.photos)) then raise sqlstate 'PT409' using message='Photo already removed.'; end if;
        update atithi_private.room_types set photos=array_remove(photos,path) where id=item and property_id=hotel;
        removed := path;
      end if;
    elsif kind='room' then
      select * into target from atithi_private.room_types where property_id=hotel and id=(change->>'type_id')::uuid for share;
      if not found then raise sqlstate 'PT400' using message='Choose a room type from this hotel.'; end if;
      if jsonb_array_length(change->'numbers') not between 1 and 100 or
        (item is not null and jsonb_array_length(change->'numbers')<>1) then
        raise sqlstate 'PT400' using message='Enter one to 100 room numbers.';
      end if;
      if item is not null then
        select * into unit from public.rooms where property_id=hotel and id=item and xmin::text=expected for update;
        if not found then raise sqlstate 'PT409' using message='Room changed. Refresh and reopen it.'; end if;
        if (not (change->>'active')::boolean or target.id<>unit.room_type_id or unit.code<>change->'numbers'->>0)
          and exists(select from public.bookings where property_id=hotel and room_id=item and check_out>today
            and (status in ('confirmed','awaiting_approval') or (status='held' and hold_expires_at>now()))) then
          raise sqlstate 'PT409' using message='Resolve this room’s bookings and holds before changing its number, type or availability.';
        end if;
        if p.status='published' and unit.active and not (change->>'active')::boolean
          and not exists(select from public.rooms where property_id=hotel and active and id<>item) then
          raise sqlstate 'PT409' using message='Add another active room or pause the hotel first.';
        end if;
      end if;
      for number in select btrim(value) from jsonb_array_elements_text(change->'numbers') loop
        if exists(select from public.rooms where property_id=hotel and lower(code)=lower(number) and id is distinct from item) then
          raise sqlstate 'PT409' using message='Room number already exists in this hotel. No rooms were saved.';
        end if;
        if item is null then
          insert into public.rooms(property_id,code,name,category_id,room_type_id,capacity,nightly_rate_inr,active)
            values(hotel,number,coalesce(target.label,(select name from atithi_private.room_categories where id=target.category_id)),
              target.category_id,target.id,target.capacity,target.nightly_rate_inr,(change->>'active')::boolean) returning * into unit;
        else
          update public.rooms set code=number,room_type_id=target.id,category_id=target.category_id,capacity=target.capacity,
            nightly_rate_inr=target.nightly_rate_inr,active=(change->>'active')::boolean
            where id=item and property_id=hotel returning * into unit;
        end if;
        insert into atithi_private.unit_floors values(hotel,unit.id,floor_name)
          on conflict(room_id) do update set floor=excluded.floor;
      end loop;
    elsif kind='meal' then
      if item is null then
        insert into public.meal_options(property_id,code,name,category,price_per_serving_inr,active)
          values(hotel,change->>'code',change->>'name',change->>'category',(change->>'price')::numeric,(change->>'active')::boolean);
      else
        update public.meal_options set name=change->>'name',category=change->>'category',
          price_per_serving_inr=(change->>'price')::numeric, active=(change->>'active')::boolean
          where property_id=hotel and id=item and xmin::text=expected;
        if not found then raise sqlstate 'PT409' using message='Meal changed. Refresh and reopen it.'; end if;
      end if;
      insert into atithi_private.profile_milestones(property_id,section) values(hotel,'meal') on conflict do nothing;
    else raise sqlstate 'PT400' using message='Unknown inventory action.';
    end if;
  end if;
  return jsonb_build_object('property_id',hotel,'name',p.name,'removed',removed,'meal_policy',p.meal_policy,'meal_policy_revision',p.revision,
    'types',(select coalesce(jsonb_agg(to_jsonb(t) order by t.name,t.capacity,t.id),'[]')
      from atithi_private.inventory_types t where property_id=hotel),
    'rooms',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'number',r.code,'version',r.xmin::text,
      'type_id',r.room_type_id,'active',r.active,'floor',coalesce(f.floor,'')) order by r.code),'[]')
      from public.rooms r left join atithi_private.unit_floors f on f.room_id=r.id where r.property_id=hotel),
    'meals',(select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'code',m.code,'version',m.xmin::text,
      'name',m.name,'category',m.category,'price',m.price_per_serving_inr::text,'active',m.active) order by m.category,m.name),'[]')
      from public.meal_options m where m.property_id=hotel));
exception when unique_violation then
  raise sqlstate 'PT409' using message='This hotel already uses that room number, type name or meal code.';
end;
$$;
