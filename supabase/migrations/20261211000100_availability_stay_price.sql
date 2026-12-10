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
    'nights', departure - arrival,
    'rooms', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id, 'code', r.code, 'name', r.name, 'capacity', r.capacity,
      'nightly_rate_inr', r.nightly_rate_inr, 'category_name', c.name,
      'room_total_inr', r.nightly_rate_inr * (departure - arrival),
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
