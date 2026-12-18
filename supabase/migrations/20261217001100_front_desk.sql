-- Offline records share the V2 parent and the existing physical room exclusion.
alter table atithi_private.reservations
  alter column guest_id drop not null,
  add column source text not null default 'online' check(source in ('online','walk_in','phone','external')),
  add check((source='online')=(guest_id is not null)),
  drop constraint reservations_status_check,
  add check(status in ('held','awaiting_approval','confirmed','expired','declined','cancelled',
    'checked_in','partially_completed','completed','no_show'));

create table atithi_private.guest_stays(
  property_id uuid not null,
  reservation_id uuid not null,
  line_number integer not null check(line_number>0),
  room_id uuid not null,
  adults integer not null,
  children integer not null,
  arrived_at timestamptz,
  departed_at timestamptz,
  primary key(reservation_id,line_number),
  foreign key(property_id,reservation_id) references atithi_private.reservations(property_id,id),
  foreign key(property_id,room_id) references public.rooms(property_id,id),
  check(children>=0 and ((arrived_at is null and adults=0 and children=0 and departed_at is null)
    or (arrived_at is not null and adults>0 and (departed_at is null or departed_at>=arrived_at))))
);
create unique index one_open_visit on atithi_private.guest_stays(room_id)
  where arrived_at is not null and departed_at is null;
create table atithi_private.desk_events(
  property_id uuid not null,
  reservation_id uuid not null,
  actor uuid not null,
  request_id uuid not null,
  action text not null,
  body jsonb not null,
  amount numeric(14,2) not null default 0 check(amount>=0),
  recorded_at timestamptz not null default clock_timestamp(),
  primary key(property_id,actor,request_id),
  foreign key(property_id,reservation_id) references atithi_private.reservations(property_id,id)
);
create index desk_history on atithi_private.desk_events(reservation_id,recorded_at);
revoke all on atithi_private.guest_stays,atithi_private.desk_events from public,anon,authenticated,service_role;

-- Scheduled departure never implies actual departure. Keep overdue units out of same-day availability.
create or replace function atithi_private.room_occupied(unit uuid,arrival date,departure date)
returns boolean language sql stable set search_path='' as $$
  select exists(select from atithi_private.room_allocations a
    where a.room_id=unit and a.nights && daterange(arrival,departure,'[)')
      and (a.expires_at is null or a.expires_at>statement_timestamp()))
    or exists(select from public.rooms r join atithi_private.rate_rules x on x.type_id=r.room_type_id
      where r.id=unit and x.kind='closure' and x.nights && daterange(arrival,departure,'[)'))
    or (arrival<=(statement_timestamp() at time zone 'Asia/Kolkata')::date and exists(
      select from atithi_private.guest_stays where room_id=unit and arrived_at is not null and departed_at is null));
$$;

create function atithi_private.desk_balance(b atithi_private.reservations)
returns numeric language sql stable set search_path='' as $$
  select round((b.snapshot->>'total')::numeric
    -case when b.paid_at is null then 0 else (b.snapshot->>'advance')::numeric end
    -coalesce((select sum(amount) from atithi_private.desk_events where reservation_id=b.id),0),2);
$$;
revoke all on function atithi_private.desk_balance(atithi_private.reservations) from public,anon,authenticated,service_role;

create function atithi_private.desk_view(hotel uuid, access_role text, first_day date, last_day date)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('property_id',p.id,'name',p.name,'role',access_role,'today',(now() at time zone 'Asia/Kolkata')::date,
    'occupied',live.rooms,'present',live.people,
    'units',(select coalesce(jsonb_agg(jsonb_build_object('id',u.id,'number',u.code,'capacity',u.capacity,
      'name',t.name,'price',atithi_private.stay_price(t.id,u.nightly_rate_inr,first_day,last_day)::text)
      order by u.code),'[]') from public.rooms u join atithi_private.inventory_types t on t.id=u.room_type_id
      where u.property_id=hotel and u.active and not atithi_private.room_occupied(u.id,first_day,last_day)),
    'bookings',(select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.payload->>'name',
      'phone',b.payload->>'phone','source',b.source,'arrival',b.payload->>'check_in','departure',b.payload->>'check_out',
      'requests',b.payload->>'requests','status',case when b.status='held' and b.expires_at<=now() or
        b.status='awaiting_approval' and b.decision_by<=now() then 'expired' else b.status end,
      'total',b.snapshot->>'total','paid',case when b.paid_at is not null then b.snapshot->>'advance' else '0.00' end,
      'due',atithi_private.desk_balance(b)::text,'refund',b.refund_state,
      'history',(select coalesce(jsonb_agg(jsonb_build_object('action',e.action,'at',e.recorded_at,'line',e.body->'line',
        'reason',e.body->>'reason','method',e.body->>'method','amount',e.amount::text) order by recorded_at desc),'[]')
        from atithi_private.desk_events e where e.reservation_id=b.id),
      'rooms',(select coalesce(jsonb_agg(jsonb_build_object('line',l.n,'number',u.code,'capacity',u.capacity,
        'type',l.item->>'name','adults',coalesce(v.adults,(l.item->'choice'->>'adults')::integer),
        'children',coalesce(v.children,(l.item->'choice'->>'child_count')::integer,jsonb_array_length(l.item->'choice'->'children'),0),
        'arrived',v.arrived_at,'departed',v.departed_at,
        'state',case when v.departed_at is not null then 'departed' when v.arrived_at is not null then 'in house'
          when v.reservation_id is not null then 'no show' when a.id is not null then 'reserved' else 'released' end,
        'overdue',v.arrived_at is not null and v.departed_at is null and
          ((b.payload->>'check_out')::date+coalesce((b.snapshot->>'departure')::time,time '11:00'))<=now() at time zone 'Asia/Kolkata')
        order by l.n),'[]')
        from jsonb_array_elements(b.snapshot->'lines') with ordinality as l(item,n)
        left join atithi_private.room_allocations a on a.reservation_id=b.id and a.line_number=l.n
        left join atithi_private.guest_stays v on v.reservation_id=b.id and v.line_number=l.n
        left join public.rooms u on u.id=coalesce(v.room_id,a.room_id))
    ) order by (b.status='checked_in') desc,b.created_at desc),'[]') from atithi_private.reservations b where b.property_id=hotel))
  from atithi_private.properties p cross join lateral (
    select count(*) rooms,coalesce(sum(adults+children),0) people from atithi_private.guest_stays
    where property_id=p.id and arrived_at is not null and departed_at is null
  ) live where p.id=hotel;
$$;
revoke all on function atithi_private.desk_view(uuid,text,date,date) from public,anon,authenticated,service_role;

create function public.atithi_front_desk(caller uuid,hotel uuid,op text,args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  staff text;
  today date := (statement_timestamp() at time zone 'Asia/Kolkata')::date;
  arrival date := (args->>'arrival')::date;
  departure date := (args->>'departure')::date;
  target uuid := (args->>'id')::uuid;
  token uuid := (args->>'request')::uuid;
  pos integer := (args->>'line')::integer;
  prior atithi_private.desk_events%rowtype;
  b atithi_private.reservations%rowtype;
  unit public.rooms%rowtype;
  room jsonb;
  lines jsonb := '[]';
  total numeric := 0;
  paid numeric := 0;
  amount numeric;
  remaining numeric;
  adults integer := (args->>'adults')::integer;
  children integer := (args->>'children')::integer;
  walk boolean := args->>'source'='walk_in';
  next_status text;
  prop atithi_private.properties%rowtype;
begin
  if op<>'read' then perform 1 from atithi_private.properties where id=hotel for update; end if;
  select * into prop from atithi_private.properties where id=hotel and status in ('paused','published');
  select role into staff from atithi_private.active_memberships where property_id=hotel and user_id=caller;
  if prop.id is null or staff is null or staff not in ('owner','manager','receptionist') then
    raise sqlstate 'PT403' using message='Front desk access unavailable for this hotel.';
  end if;
  if op='read' then
    arrival:=coalesce(arrival,today);
    departure:=coalesce(departure,arrival+1);
    if arrival<today or departure<=arrival then raise sqlstate 'PT400' using message='Choose valid stay dates.'; end if;
    return atithi_private.desk_view(hotel,staff,arrival,departure);
  end if;
  if token is null then raise sqlstate 'PT400' using message='Missing request ID.'; end if;
  select * into prior from atithi_private.desk_events where property_id=hotel and actor=caller and request_id=token;
  if found then
    if prior.action<>op or prior.body<>args then raise sqlstate 'PT409' using message='Request changed. Refresh the stay.'; end if;
    return jsonb_build_object('id',prior.reservation_id);
  end if;
  if op='create' then
    if arrival is null or departure is null or arrival<today or departure<=arrival or (walk and arrival<>today)
      or coalesce(jsonb_array_length(args->'rooms'),0)<1 then raise sqlstate 'PT400' using message='Check dates and rooms.'; end if;
    for room in select value from jsonb_array_elements(args->'rooms') loop
      select * into unit from public.rooms where property_id=hotel and id=(room->>'unit')::uuid and active for update;
      if not found or atithi_private.room_occupied(unit.id,arrival,departure) then
        raise sqlstate 'PT409' using message='Room unavailable. Refresh and select another room.';
      end if;
      adults:=(room->>'adults')::integer;
      children:=(room->>'children')::integer;
      amount:=(room->>'price')::numeric;
      if adults<1 or children<0 or adults+children>unit.capacity or amount<0 or amount<>round(amount,2) then
        raise sqlstate 'PT400' using message='Check room capacity and agreed amount.';
      end if;
      total:=total+amount;
      lines:=lines||jsonb_build_object('name',(select name from atithi_private.inventory_types where id=unit.room_type_id),
        'rate',round(amount,2)::text,'choice',jsonb_build_object('adults',adults,'child_count',children));
    end loop;
    target:=gen_random_uuid();
    insert into atithi_private.reservations(id,property_id,source,request_id,payload,snapshot,version,expires_at,status)
      values(target,hotel,args->>'source',token,(args-'request')||jsonb_build_object('check_in',arrival,'check_out',departure),jsonb_build_object('hotel',prop.name,
        'lines',lines,'total',round(total,2)::text,'advance','0.00','departure',coalesce(prop.registration->'policies'->>'departure','11:00')),
        'desk',now(),case when walk then 'checked_in' else 'confirmed' end);
    pos:=0;
    for room in select value from jsonb_array_elements(args->'rooms') loop
      pos:=pos+1;
      update public.bookings set status='expired' where room_id=(room->>'unit')::uuid and status='held' and hold_expires_at<=now();
      insert into atithi_private.room_allocations(property_id,reservation_id,line_number,room_id,nights)
        values(hotel,target,pos,(room->>'unit')::uuid,daterange(arrival,departure,'[)'));
      if walk then
        insert into atithi_private.guest_stays values(hotel,target,pos,(room->>'unit')::uuid,
          (room->>'adults')::integer,(room->>'children')::integer,clock_timestamp(),null);
      end if;
    end loop;
  else
    select * into b from atithi_private.reservations where property_id=hotel and id=target for update;
    if not found then raise sqlstate 'PT404' using message='Stay unavailable.'; end if;
    remaining:=atithi_private.desk_balance(b);
    if op='receipt' then
      paid:=(args->>'amount')::numeric;
      if b.status not in ('confirmed','checked_in','partially_completed','completed') or paid<=0 or paid>remaining
        or paid<>round(paid,2) then raise sqlstate 'PT409' using message='Check current balance and receipt amount.'; end if;
    else
      if b.status not in ('confirmed','checked_in','partially_completed') or (b.payload->>'check_in')::date>today then
        raise sqlstate 'PT409' using message='Stay is not ready for this action.';
      end if;
      select u.* into unit from public.rooms u join atithi_private.room_allocations a on u.id=a.room_id
        where a.reservation_id=target and a.line_number=pos for update of u;
      if not found then raise sqlstate 'PT409' using message='Room assignment changed. Refresh stay.'; end if;
      if op in ('arrive','no_show') then
        if op='arrive' and (not unit.active or today>=(b.payload->>'check_out')::date or
          adults<1 or children<0 or adults+children>unit.capacity) then
          raise sqlstate 'PT409' using message='Check stay dates, room activity and actual guest count.';
        end if;
        insert into atithi_private.guest_stays values(hotel,target,pos,unit.id,
          case when op='arrive' then adults else 0 end,case when op='arrive' then children else 0 end,
          case when op='arrive' then clock_timestamp() end,null);
      elsif op='depart' then
        update atithi_private.guest_stays set departed_at=clock_timestamp()
          where reservation_id=target and line_number=pos and arrived_at is not null and departed_at is null;
        if not found then raise sqlstate 'PT409' using message='Room is not checked in.'; end if;
      else raise sqlstate 'PT400' using message='Unknown desk action.'; end if;
      if op<>'arrive' then delete from atithi_private.room_allocations where reservation_id=target and line_number=pos; end if;
      if exists(select from atithi_private.guest_stays where reservation_id=target and arrived_at is not null and departed_at is null) then
        next_status:='checked_in';
      elsif exists(select from atithi_private.room_allocations where reservation_id=target) then
        next_status:='partially_completed';
      elsif exists(select from atithi_private.guest_stays where reservation_id=target and arrived_at is not null) then
        next_status:='completed';
      else next_status:='no_show'; end if;
      if next_status='completed' and remaining>0 and (staff='receptionist' or nullif(btrim(args->>'reason'),'') is null) then
        raise sqlstate 'PT409' using message='Settle remaining balance or ask a manager to record an exception.';
      end if;
      update atithi_private.reservations set status=next_status where id=target;
    end if;
  end if;
  insert into atithi_private.desk_events(property_id,reservation_id,actor,request_id,action,body,amount)
    values(hotel,target,caller,token,op,args,paid);
  return jsonb_build_object('id',target);
exception when exclusion_violation or unique_violation then
  raise sqlstate 'PT409' using message='Room already assigned or occupied. Refresh and check current stays.';
end;
$$;
revoke all on function public.atithi_front_desk(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.atithi_front_desk(uuid,uuid,text,jsonb) to service_role;

create or replace function public.atithi_guest_stays(caller_id uuid, booking_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  with stays as (
    select b.created_at,b.id,old.value || jsonb_build_object('hotel',p.name) as item
    from jsonb_array_elements(public.atithi_my_bookings(caller_id,booking_id)) old(value)
    join public.bookings b on b.id=(old.value->>'id')::uuid
    join atithi_private.properties p on p.id=b.property_id
    union all
    select r.created_at,r.id,jsonb_build_object('id',r.id,'hotel',snapshot->>'hotel','stay',snapshot,'outstanding',atithi_private.desk_balance(r)::text,
      'guest_name',payload->>'name','guest_email',snapshot->>'email','phone',payload->>'phone',
      'special_requirements',payload->>'requests','check_in',payload->>'check_in','check_out',payload->>'check_out',
      'guests',payload->'guests','hold_expires_at',expires_at,
      'status',case when (status='held' and expires_at<=statement_timestamp()) or
        (status='awaiting_approval' and decision_by<=statement_timestamp()) then 'expired' else status end) || atithi_private.payment_info(r)
    from atithi_private.reservations r where r.guest_id=caller_id and (booking_id is null or r.id=booking_id)
  )
  select coalesce(jsonb_agg(item order by created_at desc,id),'[]') from stays;
$$;
revoke all on function public.atithi_guest_stays(uuid,uuid) from public,anon,authenticated;
grant execute on function public.atithi_guest_stays(uuid,uuid) to service_role;


create or replace function public.atithi_team(caller_id uuid,operation text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  result jsonb := atithi_private.atithi_team(caller_id,operation,payload);
  today date := (statement_timestamp() at time zone 'Asia/Kolkata')::date;
  hotels jsonb;
begin
  if operation <> 'read' then return result; end if;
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
    'activity',stats.counts||jsonb_build_object('present',(
      select coalesce(sum(adults+children),0) from atithi_private.guest_stays
      where property_id=p.id and arrived_at is not null and departed_at is null),'occupied',(
      select count(*) from atithi_private.guest_stays
      where property_id=p.id and arrived_at is not null and departed_at is null))
  ) order by p.name,p.id),'[]') into hotels
  from jsonb_array_elements(result->'hotels') item
  join atithi_private.properties p on p.id=(item->>'id')::uuid
  cross join lateral (
    select jsonb_build_object(
      'arrivals',count(*) filter(where status='confirmed' and check_in=today),
      'tomorrow',count(*) filter(where status='confirmed' and check_in=today+1),
      'departures',count(*) filter(where status='confirmed' and check_out=today),
      'pending',count(*) filter(where status='awaiting_approval'),
      'reserved',coalesce(sum(room_count) filter(where status='confirmed' and check_in<=today and check_out>today),0)
    ) counts from (
      select status::text,check_in,check_out,1 room_count from public.bookings
        where property_id=p.id and status in ('confirmed','awaiting_approval')
      union all
      select case when status='awaiting_approval' then status else 'confirmed' end,(v.payload->>'check_in')::date,(v.payload->>'check_out')::date,(select count(*) from atithi_private.room_allocations where reservation_id=v.id)
        from atithi_private.reservations v where property_id=p.id and
        (status in ('confirmed','checked_in','partially_completed') or (status='awaiting_approval' and decision_by>statement_timestamp()))
    ) stays
  ) stats;
  return result || jsonb_build_object('hotels',hotels,'as_of',statement_timestamp());
end;
$$;
revoke all on function public.atithi_team(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.atithi_team(uuid,text,jsonb) to service_role;
