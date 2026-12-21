-- Phase 18.9: historical daily room-night occupancy, with explicitly bounded coverage.
-- Properties previously had no first-publication timestamp. Historical coverage
-- begins at the earliest recorded physical arrival, otherwise today. New listings
-- record first publication; previous months without observation remain unavailable.
alter table atithi_private.properties add column occupancy_tracking_since date;
update atithi_private.properties p set occupancy_tracking_since=coalesce(
  (select min((s.arrived_at at time zone 'Asia/Kolkata')::date)
    from atithi_private.guest_stays s where s.property_id=p.id and s.arrived_at is not null),
  (statement_timestamp() at time zone 'Asia/Kolkata')::date)
where p.status in ('published','paused');

create function atithi_private.track_occupancy_start() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.status in ('published','paused') and new.occupancy_tracking_since is null then
    new.occupancy_tracking_since := (statement_timestamp() at time zone 'Asia/Kolkata')::date;
  end if;
  return new;
end;
$$;
revoke all on function atithi_private.track_occupancy_start() from public,anon,authenticated,service_role;
create trigger track_occupancy_start before insert or update of status on atithi_private.properties
  for each row execute function atithi_private.track_occupancy_start();

-- Actual completed local nights only. Current room activity and retained maintenance
-- are the available historical capacity approximation; an actually occupied room
-- always contributes one available night, even if subsequently deactivated.
create function atithi_private.hotel_occupancy_days(hotel uuid,today date,months integer)
returns jsonb language sql stable set search_path='' as $$
with timeline as (
  select day::date,p.status<>'draft' and p.occupancy_tracking_since is not null
    and day::date>=p.occupancy_tracking_since as observed
  from atithi_private.properties p
  cross join generate_series((today-make_interval(months=>months))::date,today-1,interval '1 day') day
  where p.id=hotel
), room_days as (
  select d.day,u.id,
    exists(select from atithi_private.guest_stays s
      where s.property_id=hotel and s.room_id=u.id
        and (s.arrived_at at time zone 'Asia/Kolkata')::date<=d.day
        and (s.departed_at is null or (s.departed_at at time zone 'Asia/Kolkata')::date>d.day)) used,
    u.active and not exists(select from atithi_private.room_allocations a
      where a.property_id=hotel and a.room_id=u.id and a.booking_id is null
        and a.reservation_id is null and a.nights @> d.day) available
  from timeline d left join public.rooms u on u.property_id=hotel where d.observed
), daily as (
  select day,count(id) filter(where used) used,count(id) filter(where available or used) capacity
  from room_days group by day
)
select coalesce(jsonb_agg(jsonb_build_object('day',t.day,'used',coalesce(d.used,0),
  'capacity',coalesce(d.capacity,0),'observed',t.observed) order by t.day),'[]')
from timeline t left join daily d on d.day=t.day;
$$;
revoke all on function atithi_private.hotel_occupancy_days(uuid,date,integer) from public,anon,authenticated,service_role;

-- Effective guest capacity in today's active rooms, honoring type-level guest
-- limits and the same maintenance exclusions as the existing room metric.
create function atithi_private.hotel_guest_capacity(hotel uuid,today date)
returns bigint language sql stable set search_path='' as $$
  select coalesce(sum(coalesce((t.child_policy->>'max_total')::int,u.capacity)),0)
  from public.rooms u join atithi_private.room_types t on t.id=u.room_type_id and t.property_id=u.property_id
  where u.property_id=hotel and u.active and not exists(select from atithi_private.room_allocations a
    where a.property_id=hotel and a.room_id=u.id and a.booking_id is null and a.reservation_id is null
      and a.nights @> today);
$$;
revoke all on function atithi_private.hotel_guest_capacity(uuid,date) from public,anon,authenticated,service_role;

-- Count reservations with remaining scheduled arrivals, including today's arrivals.
create function atithi_private.hotel_upcoming(hotel uuid,today date)
returns bigint language sql stable set search_path='' as $$
  select count(*) from (
    select distinct a.booking_id,a.reservation_id
    from atithi_private.room_allocations a
    left join public.bookings v on v.id=a.booking_id
    left join atithi_private.reservations r on r.id=a.reservation_id
    left join atithi_private.guest_stays g on g.reservation_id=r.id and g.line_number=a.line_number
    where a.property_id=hotel and lower(a.nights)>=today
      and (a.expires_at is null or a.expires_at>statement_timestamp())
      and (v.status='confirmed' or
        (r.status in ('confirmed','checked_in','partially_completed') and g.arrived_at is null))
  ) upcoming;
$$;
revoke all on function atithi_private.hotel_upcoming(uuid,date) from public,anon,authenticated,service_role;

create or replace function public.atithi_team(caller_id uuid,operation text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  result jsonb := atithi_private.atithi_team(caller_id,operation,payload);
  today date := (statement_timestamp() at time zone 'Asia/Kolkata')::date;
  hotels jsonb;
  selected uuid:=(payload->>'property_id')::uuid;
  first_day date;
  last_day date;
begin
  if operation <> 'read' then return result; end if;
  if payload ? 'period' then
    first_day:=case payload->>'period' when 'tomorrow' then today+1
      when 'custom' then (payload->>'start')::date else today end;
    last_day:=case payload->>'period' when 'week' then today+6 when 'month' then today+29
      when 'custom' then (payload->>'end')::date else first_day end;
    if selected is null or first_day is null or last_day is null or last_day-first_day not between 0 and 365
      or payload->>'period' not in ('today','tomorrow','week','month','custom') then
      raise sqlstate 'PT400' using message='Choose a hotel and one to 366 days.';
    end if;
  end if;
  select coalesce(jsonb_agg(item || jsonb_build_object(
    'status',p.status,'platform_paused',p.platform_paused,'cover_path',p.cover_path,
    'location',concat_ws(', ',p.locality,nullif(p.registration->>'city',p.locality),p.state),
    'completed',coalesce((select jsonb_agg(section order by section) from atithi_private.profile_milestones
      where property_id=p.id),'[]'),
    'missing',case when p.status='draft' then array_remove(array[
      case when not (p.registration ?& array['kind','description','phone']) then 'Property details' end,
      case when not (p.registration ?& array['address','locality','city','district','state','pin']) then 'Address' end,
      case when not (p.registration ?& array['room_type','room_number','capacity','rate']) then 'Priced room' end,
      case when not exists(select from storage.objects where bucket_id='property-covers' and name=p.cover_path)
        then 'Cover photo' end],null) end,
    'rooms',(select count(*) from public.rooms where property_id=p.id and active),
    'daily',case when p.id=selected then atithi_private.hotel_occupancy_days(p.id,today,12) end,
    'activity',atithi_private.hotel_metrics(p.id,today,
      case when p.id=selected and p.status<>'draft' then first_day end,
      case when p.id=selected and p.status<>'draft' then last_day end)
      || jsonb_build_object('upcoming',atithi_private.hotel_upcoming(p.id,today),'guest_capacity',atithi_private.hotel_guest_capacity(p.id,today))
  ) order by p.name,p.id),'[]') into hotels
  from jsonb_array_elements(result->'hotels') item
  join atithi_private.properties p on p.id=(item->>'id')::uuid;
  return result || jsonb_build_object('hotels',hotels,'as_of',statement_timestamp());
end;
$$;
revoke all on function public.atithi_team(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.atithi_team(uuid,text,jsonb) to service_role;

-- Owner-only aggregate, scoped through the existing hotel membership read.
create function public.atithi_owner_portfolio(caller_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  today date:=(statement_timestamp() at time zone 'Asia/Kolkata')::date;
  base jsonb;
  hotels jsonb;
  portfolio_history jsonb;
  totals jsonb;
begin
  if not exists(select from public.atithi_marketplace_account_profile(caller_id) p where p.role='owner') then
    raise sqlstate 'PT403' using message='Owner account required.';
  end if;
  base:=public.atithi_team(caller_id,'read','{}');
  select coalesce(jsonb_agg(item || jsonb_build_object(
    'daily',atithi_private.hotel_occupancy_days((item->>'id')::uuid,today,12))
    order by item->>'name',item->>'id'),'[]') into hotels
  from jsonb_array_elements(base->'hotels') item where item->>'role'='owner';
  select jsonb_build_object(
    'present',coalesce(sum((item#>>'{activity,present}')::bigint),0),
    'upcoming',coalesce(sum((item#>>'{activity,upcoming}')::bigint),0),
    'occupied',coalesce(sum((item#>>'{activity,occupied}')::bigint),0),
    'operational',coalesce(sum((item#>>'{activity,operational}')::bigint),0))
    into totals from jsonb_array_elements(hotels) item where item->>'status'<>'draft';
  select coalesce(jsonb_agg(to_jsonb(m) order by m.day),'[]') into portfolio_history
  from (
    select day_item->>'day' as "day",sum((day_item->>'used')::bigint) used,
      sum((day_item->>'capacity')::bigint) capacity,bool_or((day_item->>'observed')::boolean) observed,
      bool_or(not (day_item->>'observed')::boolean) partial
    from jsonb_array_elements(hotels) h cross join lateral jsonb_array_elements(h->'daily') day_item
    where h->>'status'<>'draft' group by day_item->>'day'
  ) m;
  return jsonb_build_object('hotels',hotels,'as_of',base->'as_of',
    'portfolio',totals || jsonb_build_object('daily',portfolio_history));
end;
$$;
revoke all on function public.atithi_owner_portfolio(uuid) from public,anon,authenticated;
grant execute on function public.atithi_owner_portfolio(uuid) to service_role;
