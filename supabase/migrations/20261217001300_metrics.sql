-- The caller is authorized by atithi_team before this private helper runs.
create function atithi_private.hotel_metrics(hotel uuid,today date,first_day date,last_day date)
returns jsonb language sql stable set search_path='' as $$
with live as (
  select a.room_id,coalesce(a.reservation_id,a.booking_id) ref,a.booking_id is not null legacy,
    lower(a.nights) arrival,upper(a.nights) departure,
    coalesce(r.payload->>'name',v.guest_name) guest,
    coalesce(g.adults+g.children,v.guest_count,(c.item->>'adults')::int+
      coalesce((c.item->>'child_count')::int,jsonb_array_length(c.item->'children'),0)) people,
    case coalesce(r.status,v.status::text) when 'held' then 'held' when 'awaiting_approval' then 'pending'
      else 'booked' end state,
    g.arrived_at is not null present
  from atithi_private.room_allocations a
  left join public.bookings v on v.id=a.booking_id
  left join atithi_private.reservations r on r.id=a.reservation_id
  left join lateral (select r.snapshot->'lines'->(a.line_number-1)->'choice' item) c on true
  left join atithi_private.guest_stays g on g.reservation_id=r.id and g.line_number=a.line_number
  where a.property_id=hotel and (a.booking_id is not null or a.reservation_id is not null)
    and (a.expires_at is null or a.expires_at>statement_timestamp())
), units as (
  select id from public.rooms where property_id=hotel and active
), blocks as (
  select room_id,nights from atithi_private.room_allocations where property_id=hotel
    and booking_id is null and reservation_id is null
), operational as (
  select id from units where not exists(select from blocks where room_id=id and nights @> today)
), totals as (
  select count(distinct room_id) filter(where present) occupied,
    coalesce(sum(people) filter(where present),0) present,
    count(distinct ref) filter(where state='booked' and not present and arrival=today) arrivals,
    count(distinct ref) filter(where state='booked' and not present and arrival=today+1) tomorrow,
    count(distinct ref) filter(where state='booked' and departure=today) departures,
    count(distinct ref) filter(where state='pending') pending,
    count(distinct room_id) filter(where state='booked' and arrival<=today and departure>today) reserved,
    (select count(*) from operational) operational,
    (select count(*) from operational o where not exists(select from live l where l.room_id=o.id and l.present)) vacant
  from live
), daily as (
  select day,
    count(u.id) capacity,
    count(u.id) filter(where case when day<today then exists(
      select from atithi_private.guest_stays s where s.property_id=hotel and s.room_id=u.id
      and (s.arrived_at at time zone 'Asia/Kolkata')::date<=day
      and (s.departed_at is null or (s.departed_at at time zone 'Asia/Kolkata')::date>day))
    else exists(select from live b where b.room_id=u.id and b.state='booked' and b.arrival<=day
      and (b.departure>day or (day=today and b.present))) end) used
  from (select first_day+n as day from generate_series(0,last_day-first_day) n) dates
  left join units u on not exists(select from blocks where room_id=u.id and nights @> day)
  group by day
), movements as (
  select l.ref,l.legacy,l.guest,l.room_id,l.people,k.kind,k.day from live l
  cross join lateral (values
    ('present',today,l.present),
    ('tomorrow',today+1,l.state='booked' and not l.present and l.arrival=today+1),
    ('arrivals',l.arrival,l.state='booked' and not l.present and l.arrival between greatest(today,first_day) and last_day),
    ('departures',l.departure,l.state='booked' and l.departure between greatest(today,first_day) and last_day),
    ('pending',l.arrival,l.state='pending' and l.arrival<=last_day and l.departure>first_day),
    ('held',l.arrival,l.state='held' and l.arrival<=last_day and l.departure>first_day)
  ) k(kind,day,include) where k.include and first_day is not null
  union all
  select r.id,false,r.payload->>'name',s.room_id,s.adults+s.children,k.kind,k.day
  from atithi_private.guest_stays s join atithi_private.reservations r on r.id=s.reservation_id
  cross join lateral (values ('arrivals',(s.arrived_at at time zone 'Asia/Kolkata')::date),
    ('departures',(s.departed_at at time zone 'Asia/Kolkata')::date)) k(kind,day)
  where s.property_id=hotel and k.day between first_day and least(today-1,last_day)
), parties as (
  select kind,ref,legacy,guest,min(day) as day,sum(people) guests,array_agg(u.code order by u.code) rooms
  from movements join public.rooms u on u.id=room_id group by kind,ref,legacy,guest
), debt as (
  select b.id ref,b.payload->>'name' guest,atithi_private.desk_balance(b) amount
  from atithi_private.reservations b where first_day is not null and b.property_id=hotel
    and b.status in ('confirmed','checked_in','partially_completed','completed')
)
select to_jsonb(t) || jsonb_build_object('occupancy',round(100.0*t.occupied/nullif(t.operational,0),1))
  || case when first_day is null then '{}'::jsonb else jsonb_build_object('report',jsonb_build_object(
    'first',first_day,'last',last_day,'today',today,
    'days',(select jsonb_agg(to_jsonb(d) order by day) from daily d),
    'parties',coalesce((select jsonb_agg(to_jsonb(p) order by day,guest,ref) from parties p),'[]'),
    'due',(select coalesce(sum(amount),0.00)::text from debt where amount>0),
    'balances',coalesce((select jsonb_agg(jsonb_build_object('ref',ref,'guest',guest,'amount',amount::text)
      order by amount desc,ref) from debt where amount>0),'[]')
  )) end from totals t;
$$;
revoke all on function atithi_private.hotel_metrics(uuid,date,date,date) from public,anon,authenticated,service_role;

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
    'activity',atithi_private.hotel_metrics(p.id,today,
      case when p.id=selected and p.status<>'draft' then first_day end,
      case when p.id=selected and p.status<>'draft' then last_day end)
  ) order by p.name,p.id),'[]') into hotels
  from jsonb_array_elements(result->'hotels') item
  join atithi_private.properties p on p.id=(item->>'id')::uuid;
  return result || jsonb_build_object('hotels',hotels,'as_of',statement_timestamp());
end;
$$;
revoke all on function public.atithi_team(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.atithi_team(uuid,text,jsonb) to service_role;
