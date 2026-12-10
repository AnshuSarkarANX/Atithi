create table atithi_private.inventory_settings (
  singleton boolean primary key default true check (singleton),
  max_stay_nights integer check (max_stay_nights > 0)
);
insert into atithi_private.inventory_settings default values;
revoke all on atithi_private.inventory_settings from public, anon, authenticated, service_role;

-- Only the Edge Function can supply the Auth-verified caller ID. Check its
-- current role in the same transaction as the read or edit.
create function public.atithi_owner_inventory(caller_id uuid, change jsonb default null)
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
          insert into public.rooms (code, name, capacity, nightly_rate_paise, active)
          values (change->>'code', change->>'name', (change->>'capacity')::smallint,
                  (change->>'nightly_rate_paise')::integer, (change->>'active')::boolean);
        else
          update public.rooms set name = change->>'name', capacity = (change->>'capacity')::smallint,
            nightly_rate_paise = (change->>'nightly_rate_paise')::integer, active = (change->>'active')::boolean
          where id = item_id;
          if not found then raise no_data_found; end if;
        end if;
      when 'meal' then
        if item_id is null then
          insert into public.meal_options (code, name, price_per_serving_paise, active)
          values (change->>'code', change->>'name', (change->>'price_per_serving_paise')::integer,
                  (change->>'active')::boolean);
        else
          update public.meal_options set name = change->>'name',
            price_per_serving_paise = (change->>'price_per_serving_paise')::integer,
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

create function public.atithi_availability(arrival date, departure date, guests integer)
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
      'nightly_rate_paise', r.nightly_rate_paise) order by r.nightly_rate_paise, r.code), '[]')
      from public.rooms r where r.active and r.capacity >= guests and not exists (
        select 1 from public.bookings b where b.room_id = r.id
          and b.status in ('awaiting_approval', 'confirmed')
          and daterange(b.check_in, b.check_out, '[)') && daterange(arrival, departure, '[)')
      )),
    'meals', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'code', m.code, 'name', m.name, 'price_per_serving_paise', m.price_per_serving_paise)
      order by m.code), '[]') from public.meal_options m where m.active)
  );
end;
$$;
revoke all on function public.atithi_owner_inventory(uuid, jsonb), public.atithi_availability(date, date, integer)
  from public, anon, authenticated;
grant execute on function public.atithi_owner_inventory(uuid, jsonb), public.atithi_availability(date, date, integer)
  to service_role;
