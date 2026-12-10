set local search_path = public, extensions, pg_catalog;

alter table atithi_private.inventory_settings
  add column hold_minutes integer check (hold_minutes between 1 and 1440),
  add column advance_percent numeric(5,2) check (advance_percent between 0 and 100);

alter table public.bookings
  add column request_id uuid,
  add column selections jsonb,
  add column quote jsonb,
  add column hold_expires_at timestamptz,
  add column created_at timestamptz default now() not null,
  add constraint guest_request_unique unique (guest_user_id, request_id),
  add constraint hold_has_snapshot check (status not in ('held', 'expired') or
    (guest_user_id is not null and request_id is not null and selections is not null
     and quote is not null and hold_expires_at is not null)),
  drop constraint room_stays_do_not_overlap,
  add constraint room_stays_do_not_overlap exclude using gist (
    room_id with =, daterange(check_in, check_out, '[)') with &&
  ) where (status in ('held', 'awaiting_approval', 'confirmed'));
create index bookings_due_holds on public.bookings(hold_expires_at) where status = 'held';

create function atithi_private.expire_holds() returns void
language sql set search_path = '' as $$
  update public.bookings set status = 'expired'
    where status = 'held' and hold_expires_at <= statement_timestamp();
$$;
revoke all on function atithi_private.expire_holds() from public, anon, authenticated, service_role;

create function atithi_private.room_occupied(unit uuid, arrival date, departure date)
returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from public.bookings b where b.room_id = unit
    and b.status in ('held','awaiting_approval','confirmed')
    and (b.status <> 'held' or b.hold_expires_at > statement_timestamp())
    and daterange(b.check_in,b.check_out,'[)') && daterange(arrival,departure,'[)'));
$$;
revoke all on function atithi_private.room_occupied(uuid,date,date) from public, anon, authenticated, service_role;

create function public.atithi_my_bookings(caller_id uuid, booking_id uuid default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',b.id, 'room_name',coalesce(b.quote->>'room_name',r.name),
    'guest_name',b.guest_name, 'guest_email',b.guest_email, 'guests',b.guest_count,
    'check_in',b.check_in, 'check_out',b.check_out, 'hold_expires_at',b.hold_expires_at,
    'special_requirements',coalesce(b.selections->>'special_requirements',''),
    'status',case when b.status = 'held' and b.hold_expires_at <= statement_timestamp()
                  then 'expired' else b.status::text end, 'quote',b.quote
  ) order by b.created_at desc,b.id), '[]') from public.bookings b join public.rooms r on r.id=b.room_id
  where b.guest_user_id=caller_id and (booking_id is null or b.id=booking_id);
$$;
revoke all on function public.atithi_my_bookings(uuid,uuid) from public, anon, authenticated;
grant execute on function public.atithi_my_bookings(uuid,uuid) to service_role;

-- Null request_key previews the selection. A hold compares the reviewed quote
-- and writes the exact price snapshot in the same transaction as the room lock.
create function public.atithi_reserve(caller_id uuid, selection jsonb, request_key uuid default null,
  reviewed_quote text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  unit public.rooms%rowtype;
  settings atithi_private.inventory_settings%rowtype;
  previous public.bookings%rowtype;
  arrival date := (selection->>'check_in')::date;
  departure date := (selection->>'check_out')::date;
  guests integer := (selection->>'guests')::integer;
  email_address text;
  dish record;
  servings integer;
  meal_lines jsonb := '[]';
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
  if settings.hold_minutes is null or settings.advance_percent is null then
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
  snapshot := jsonb_build_object('currency','INR','room_name',unit.name,'nights',departure-arrival,
    'nightly_rate_inr',unit.nightly_rate_inr,'room_total_inr',room_cost,'meals',meal_lines,
    'meal_total_inr',meal_cost,'total_inr',total,'advance_percent',settings.advance_percent,
    'advance_inr',round(total * settings.advance_percent / 100,2),'hold_minutes',settings.hold_minutes);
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
revoke all on function public.atithi_reserve(uuid,jsonb,uuid,text) from public, anon, authenticated;
grant execute on function public.atithi_reserve(uuid,jsonb,uuid,text) to service_role;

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
      from public.rooms r where r.active and r.capacity >= guests and not atithi_private.room_occupied(r.id,arrival,departure)),
    'meals', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'code', m.code, 'name', m.name, 'price_per_serving_inr', m.price_per_serving_inr)
      order by m.code), '[]') from public.meal_options m where m.active)
  );
end;
$$;
