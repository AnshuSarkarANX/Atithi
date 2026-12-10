create table atithi_private.room_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 100),
  advance_booking_enabled boolean not null default false,
  advance_percent numeric(5,2) check (advance_percent between 0 and 100),
  check (not advance_booking_enabled or advance_percent is not null)
);
create unique index room_categories_name_idx on atithi_private.room_categories(lower(name));
revoke all on atithi_private.room_categories from public, anon, authenticated, service_role;

-- Preserve any previously configured policy for existing rooms.
insert into atithi_private.room_categories(id,name,advance_booking_enabled,advance_percent)
select '40000000-0000-4000-8000-000000000001','General',advance_percent is not null,advance_percent
from atithi_private.inventory_settings where singleton;
alter table public.rooms add column category_id uuid not null
  default '40000000-0000-4000-8000-000000000001' references atithi_private.room_categories(id);
create index rooms_category_idx on public.rooms(category_id);
comment on column atithi_private.inventory_settings.advance_percent is 'Historical property-wide setting; current policy belongs to room_categories.';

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
            advance_percent=(change->>'advance_percent')::numeric where id=item_id;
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
          where id = item_id;
          if not found then raise no_data_found; end if;
        end if;
        if change ? 'category_id' then
          update public.rooms set category_id=(change->>'category_id')::uuid where id=item_id;
        end if;
      when 'meal' then
        if item_id is null then
          insert into public.meal_options (code, name, price_per_serving_inr, active)
          values (change->>'code', change->>'name', (change->>'price_per_serving_inr')::numeric,
                  (change->>'active')::boolean);
        else
          update public.meal_options set name = change->>'name',
            price_per_serving_inr = (change->>'price_per_serving_inr')::numeric,
            active = (change->>'active')::boolean where id = item_id;
          if not found then raise no_data_found; end if;
        end if;
      when 'settings' then
        update atithi_private.inventory_settings set max_stay_nights = (change->>'max_stay_nights')::integer
        where singleton;
      else raise invalid_parameter_value;
    end case;
  end if;

  return jsonb_build_object(
    'categories', (select coalesce(jsonb_agg(to_jsonb(c) order by c.name), '[]') from atithi_private.room_categories c),
    'rooms', (select coalesce(jsonb_agg(to_jsonb(r) order by r.code), '[]') from public.rooms r),
    'meals', (select coalesce(jsonb_agg(to_jsonb(m) order by m.code), '[]') from public.meal_options m),
    'max_stay_nights', (select max_stay_nights from atithi_private.inventory_settings where singleton)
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
    select * into previous from public.bookings where guest_user_id=caller_id and request_id=request_key;
    if found then
      if previous.selections is distinct from selection then
        raise exception using errcode='PT409', message='This request was used for a different stay.';
      end if;
      return public.atithi_my_bookings(caller_id,previous.id)->0;
    end if;
  end if;

  select * into strict settings from atithi_private.inventory_settings where singleton for share;
  if settings.hold_minutes is null then
    raise exception using errcode='PT503', message='Reservation settings have not been configured yet.';
  end if;
  if arrival is null or departure is null or arrival < (clock_timestamp() at time zone 'Asia/Kolkata')::date
    or departure <= arrival or departure-arrival > settings.max_stay_nights
    or guests is null or guests not between 1 and 32767 then
    raise exception using errcode='PT400', message='Check your dates and guest count.';
  end if;

  select * into unit from public.rooms where id=(selection->>'room_id')::uuid for update;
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

  for dish in select m.* from public.meal_options m where m.active
    and (selection->'meals') ? m.id::text order by m.id for share loop
    servings := (selection->'meals'->>dish.id::text)::integer;
    if servings is null or servings not between 1 and 32767 then
      raise exception using errcode='PT400', message='Invalid meal quantity.';
    end if;
    meal_cost := meal_cost + servings * dish.price_per_serving_inr;
    meal_lines := meal_lines || jsonb_build_object('meal_id',dish.id,'name',dish.name,
      'servings',servings,'price_per_serving_inr',dish.price_per_serving_inr,
      'line_total_inr',servings * dish.price_per_serving_inr);
  end loop;
  if jsonb_array_length(meal_lines) <> (select count(*) from jsonb_object_keys(selection->'meals')) then
    raise exception using errcode='PT409', message='A selected meal is no longer available.';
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
declare
  night_limit integer;
begin
  select max_stay_nights into strict night_limit from atithi_private.inventory_settings where singleton;
  if arrival is null or departure is null or arrival < (now() at time zone 'Asia/Kolkata')::date
     or departure <= arrival or guests is null or guests not between 1 and 32767 then
    raise invalid_parameter_value using message = 'Enter a current or future stay and a positive guest count.';
  end if;
  if departure - arrival > night_limit then
    raise invalid_parameter_value using message = format('The maximum stay is %s nights.', night_limit);
  end if;

  return jsonb_build_object(
    'rooms', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id, 'code', r.code, 'name', r.name, 'capacity', r.capacity,
      'nightly_rate_inr', r.nightly_rate_inr, 'category_name', c.name,
      'advance_booking_enabled', c.advance_booking_enabled,
      'advance_percent', case when c.advance_booking_enabled then c.advance_percent end) order by r.nightly_rate_inr, r.code), '[]')
      from public.rooms r join atithi_private.room_categories c on c.id=r.category_id
      where r.active and r.capacity >= guests and not atithi_private.room_occupied(r.id,arrival,departure)),
    'meals', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'code', m.code, 'name', m.name, 'price_per_serving_inr', m.price_per_serving_inr)
      order by m.code), '[]') from public.meal_options m where m.active)
  );
end;
$$;
