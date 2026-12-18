-- Staff timeline. Historical departures never reserve inventory.
create function public.atithi_calendar(caller uuid,hotel uuid,op text,args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  staff text;
  title text;
  today date:=(statement_timestamp() at time zone 'Asia/Kolkata')::date;
  first_day date:=(args->>'arrival')::date;
  last_day date:=(args->>'departure')::date;
  period daterange;
  target uuid:=(args->>'target')::uuid;
  ref uuid:=(args->>'id')::uuid;
  token uuid:=(args->>'request')::uuid;
  pos int:=(args->>'line')::int;
  prior atithi_private.desk_events%rowtype;
  alloc atithi_private.room_allocations%rowtype;
  choice jsonb;
begin
  if op<>'calendar' then perform 1 from atithi_private.properties where id=hotel for update; end if;
  select p.name,m.role into title,staff from atithi_private.properties p
    join atithi_private.active_memberships m on m.property_id=p.id
    where p.id=hotel and p.status in ('published','paused') and m.user_id=caller;
  if staff is null or staff not in ('owner','manager','receptionist') then
    raise sqlstate 'PT403' using message='Calendar access unavailable for this hotel.';
  end if;
  if op='calendar' then
    if first_day is null or last_day is null or last_day-first_day not between 1 and 30 then
      raise sqlstate 'PT400' using message='Choose one to thirty days.';
    end if;
    period:=daterange(first_day,last_day);
    return (with spans as (
      select a.room_id,a.nights,a.reservation_id,a.line_number,b.payload->>'name' as guest,
        case coalesce(b.status,v.status::text) when 'held' then 'Held' when 'awaiting_approval' then 'Pending'
          else case when a.booking_id is null and a.reservation_id is null then 'Maintenance' else 'Confirmed' end end as state
      from atithi_private.room_allocations a
      left join atithi_private.reservations b on b.id=a.reservation_id
      left join public.bookings v on v.id=a.booking_id
      where a.property_id=hotel and a.nights && period and (a.expires_at is null or a.expires_at>statement_timestamp())
        and not exists(select from atithi_private.guest_stays g where g.reservation_id=a.reservation_id and g.line_number=a.line_number)
      union all
      select g.room_id,daterange((b.payload->>'check_in')::date,
        case when g.departed_at is null then greatest(today+1,(b.payload->>'check_out')::date)
          else greatest((b.payload->>'check_in')::date+1,(g.departed_at at time zone 'Asia/Kolkata')::date) end),
        b.id,g.line_number,b.payload->>'name',case when g.departed_at is null then 'Checked in' else 'Completed' end
      from atithi_private.guest_stays g join atithi_private.reservations b on b.id=g.reservation_id
      where g.property_id=hotel and g.arrived_at is not null
      union all
      select u.id,x.nights,null,null,null,'Closed' from atithi_private.rate_rules x
        join public.rooms u on u.room_type_id=x.type_id
        where x.property_id=hotel and x.kind='closure' and x.nights && period
    ), events as (
      select room_id,jsonb_agg(jsonb_build_object('start',lower(nights),'end',upper(nights),
        'id',reservation_id,'line',line_number,'guest',guest,'state',state) order by lower(nights),state) items
      from spans where nights && period group by room_id
    )
    select jsonb_build_object('property_id',hotel,'name',title,'role',staff,'today',today,'rooms',
      coalesce(jsonb_agg(jsonb_build_object('id',u.id,'number',u.code,'active',u.active,'type',t.id,
        'name',t.name,'events',coalesce(e.items,'[]')) order by t.name,u.code),'[]'))
    from public.rooms u join atithi_private.inventory_types t on t.id=u.room_type_id
      left join events e on e.room_id=u.id where u.property_id=hotel);
  end if;

  if op in ('arrive','no_show') then
    -- Serialize against moves and let the desk validate retries even after release.
    if not exists(select from atithi_private.desk_events where property_id=hotel and actor=caller and request_id=token)
      and not exists(select from atithi_private.room_allocations a join public.rooms u on u.id=a.room_id
        where a.property_id=hotel and a.reservation_id=ref and a.line_number=pos and u.code=args->>'expectedRoom') then
      raise sqlstate 'PT409' using message='Room assignment changed. Refresh the stay.';
    end if;
    return public.atithi_front_desk(caller,hotel,op,args);
  end if;
  if op is distinct from 'move' or token is null or pos is null or pos<1 or ref is null or target is null then
    raise sqlstate 'PT400' using message='Choose a reservation and destination.';
  end if;
  select * into prior from atithi_private.desk_events where property_id=hotel and actor=caller and request_id=token;
  if found then
    if prior.action<>op or prior.body<>args then raise sqlstate 'PT409' using message='Request changed. Refresh the stay.'; end if;
    return jsonb_build_object('id',ref);
  end if;
  select snapshot->'lines'->(pos-1)->'choice' into choice from atithi_private.reservations
    where property_id=hotel and id=ref and status in ('confirmed','checked_in','partially_completed') for update;
  select * into alloc from atithi_private.room_allocations where property_id=hotel and reservation_id=ref
    and line_number=pos and room_id=(args->>'from')::uuid for update;
  if choice is null or alloc.id is null or upper(alloc.nights)<=today or
    exists(select from atithi_private.guest_stays where reservation_id=ref and line_number=pos) then
    raise sqlstate 'PT409' using message='Room assignment changed or stay already started. Refresh calendar.';
  end if;
  perform 1 from public.rooms u join public.rooms original on original.id=alloc.room_id
    where u.id=target and u.property_id=hotel and u.active and u.id<>alloc.room_id
      and u.room_type_id=original.room_type_id and u.room_type_id=coalesce((choice->>'type')::uuid,original.room_type_id)
      and u.capacity >= (choice->>'adults')::int+coalesce((choice->>'child_count')::int,jsonb_array_length(choice->'children'),0)
    for update of u;
  if not found or atithi_private.room_occupied(target,lower(alloc.nights),upper(alloc.nights)) then
    raise sqlstate 'PT409' using message='Choose a free room of the same type for the entire stay.';
  end if;
  update public.bookings set status='expired' where room_id=target and status='held' and hold_expires_at<=statement_timestamp();
  delete from atithi_private.room_allocations where room_id=target and reservation_id is not null and expires_at<=statement_timestamp();
  update atithi_private.room_allocations set room_id=target where id=alloc.id;
  insert into atithi_private.desk_events(property_id,reservation_id,actor,request_id,action,body)
    values(hotel,ref,caller,token,op,args);
  return jsonb_build_object('id',ref);
exception when exclusion_violation then
  raise sqlstate 'PT409' using message='Destination just filled. Refresh calendar.';
end;
$$;
revoke all on function public.atithi_calendar(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.atithi_calendar(uuid,uuid,text,jsonb) to service_role;
