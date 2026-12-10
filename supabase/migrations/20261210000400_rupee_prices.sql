-- Convert each stored amount independently, including the rate captured on each booking.

alter table public.rooms rename column nightly_rate_paise to nightly_rate_inr;
alter table public.rooms
  drop constraint rooms_nightly_rate_paise_check,
  alter column nightly_rate_inr type numeric(10,2) using (nightly_rate_inr::numeric / 100),
  add constraint rooms_nightly_rate_inr_check check (nightly_rate_inr between 0 and 99999999.99);

alter table public.meal_options rename column price_per_serving_paise to price_per_serving_inr;
alter table public.meal_options
  drop constraint meal_options_price_per_serving_paise_check,
  alter column price_per_serving_inr type numeric(10,2) using (price_per_serving_inr::numeric / 100),
  add constraint meal_options_price_per_serving_inr_check check (price_per_serving_inr between 0 and 99999999.99);

alter table public.bookings rename column nightly_rate_paise to nightly_rate_inr;
alter table public.bookings
  drop constraint bookings_nightly_rate_paise_check,
  alter column nightly_rate_inr type numeric(10,2) using (nightly_rate_inr::numeric / 100),
  add constraint bookings_nightly_rate_inr_check check (nightly_rate_inr between 0 and 99999999.99);

-- Only the Edge Function can supply the Auth-verified caller ID. Check its
-- current role in the same transaction as the read or edit.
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
      when 'room' then
        if item_id is null then
          insert into public.rooms (code, name, capacity, nightly_rate_inr, active)
          values (change->>'code', change->>'name', (change->>'capacity')::smallint,
                  (change->>'nightly_rate_inr')::numeric, (change->>'active')::boolean);
        else
          update public.rooms set name = change->>'name', capacity = (change->>'capacity')::smallint,
            nightly_rate_inr = (change->>'nightly_rate_inr')::numeric, active = (change->>'active')::boolean
          where id = item_id;
          if not found then raise no_data_found; end if;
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
    'rooms', (select coalesce(jsonb_agg(to_jsonb(r) order by r.code), '[]') from public.rooms r),
    'meals', (select coalesce(jsonb_agg(to_jsonb(m) order by m.code), '[]') from public.meal_options m),
    'max_stay_nights', (select max_stay_nights from atithi_private.inventory_settings where singleton)
  );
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
      'nightly_rate_inr', r.nightly_rate_inr) order by r.nightly_rate_inr, r.code), '[]')
      from public.rooms r where r.active and r.capacity >= guests and not exists (
        select 1 from public.bookings b where b.room_id = r.id
          and b.status in ('awaiting_approval', 'confirmed')
          and daterange(b.check_in, b.check_out, '[)') && daterange(arrival, departure, '[)')
      )),
    'meals', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'code', m.code, 'name', m.name, 'price_per_serving_inr', m.price_per_serving_inr)
      order by m.code), '[]') from public.meal_options m where m.active)
  );
end;
$$;
