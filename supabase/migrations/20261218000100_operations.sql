-- Platform privileges can only be provisioned by a database administrator.
create table atithi_private.operators(user_id uuid primary key references auth.users);
create table atithi_private.suspensions(user_id uuid primary key references auth.users);
create table atithi_private.duplicate_listings(
  property_id uuid primary key references atithi_private.properties,
  original uuid not null references atithi_private.properties, check(property_id<>original)
);
create table atithi_private.operator_events(
  request uuid primary key,actor uuid not null references auth.users,
  action text not null,reason text not null check(length(btrim(reason)) between 1 and 500),
  details jsonb not null,recorded_at timestamptz not null default clock_timestamp()
);
create table atithi_private.failed_payments(
  payment text primary key,reservation_id uuid not null references atithi_private.reservations,
  recorded_at timestamptz not null default clock_timestamp()
);
create index failed_by_booking on atithi_private.failed_payments(reservation_id);
revoke all on atithi_private.operators,atithi_private.suspensions,atithi_private.duplicate_listings,
  atithi_private.operator_events,atithi_private.failed_payments from public,anon,authenticated,service_role;

create function public.atithi_access_enabled(caller uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select caller is not null and not exists(select from atithi_private.suspensions where user_id=caller);
$$;
create function public.atithi_failed_payment(order_ref text,payment_ref text) returns boolean
language sql security definer set search_path='' as $$
  with saved as (
    insert into atithi_private.failed_payments(payment,reservation_id)
      select payment_ref,id from atithi_private.reservations where order_id=order_ref
      on conflict do nothing returning payment
  ) select exists(select from saved);
$$;

-- Arrival ledger and nightly performance have independent date bases.
create function atithi_private.hotel_report(hotel uuid,first_day date,last_day date)
returns jsonb language sql stable set search_path='' as $$
with bounds as (
  select (statement_timestamp() at time zone 'Asia/Kolkata')::date today
), bookings as (
  select r.*,r as reservation,(r.payload->>'check_in')::date arrival,(r.payload->>'check_out')::date departure
  from atithi_private.reservations r where r.property_id=hotel
), ledger as (
  select b.id,b.arrival,b.departure,b.source,
    case when (b.status='held' and b.expires_at<=now()) or (b.status='awaiting_approval' and b.decision_by<=now())
      then 'expired' else b.status end status,
    (select string_agg(l->>'name',', ' order by n) from jsonb_array_elements(b.snapshot->'lines') with ordinality x(l,n)) types,
    (b.snapshot->>'total')::numeric total,
    case when b.paid_at is not null then (b.snapshot->>'advance')::numeric else 0.00 end advance,
    coalesce((select sum(amount) from atithi_private.desk_events where reservation_id=b.id),0.00) offline,
    case when b.status in ('confirmed','checked_in','partially_completed','completed')
      then greatest(0.00,atithi_private.desk_balance(b.reservation)) else 0.00 end due,
    b.refund_state,case when b.refund_state='processed' then (b.snapshot->>'advance')::numeric else 0.00 end refunded,
    (select count(*) from atithi_private.failed_payments where reservation_id=b.id) failures,
    (select count(*) from atithi_private.guest_stays where reservation_id=b.id and arrived_at is null) no_shows
  from bookings b where b.arrival between first_day and last_day
), nights as (
  select first_day+n as night,today from bounds cross join generate_series(0,last_day-first_day) n
), sold as (
  select d.night,b.source,l.item->>'name' as room_type,
    case when d.night>=b.departure then 0.00
    when l.item ? 'base' then coalesce((select (o->>'rate')::numeric from jsonb_array_elements(l.item->'overrides') o
      where (o->>'from')::date<=d.night and (o->>'until')::date>d.night limit 1),(l.item->>'base')::numeric)
    else round((l.item->>'rate')::numeric*(d.night-b.arrival+1)/(b.departure-b.arrival),2)
        -round((l.item->>'rate')::numeric*(d.night-b.arrival)/(b.departure-b.arrival),2) end amount
  from bookings b cross join lateral jsonb_array_elements(b.snapshot->'lines') with ordinality l(item,n)
  left join atithi_private.room_allocations a on a.reservation_id=b.id and a.line_number=l.n
  left join atithi_private.guest_stays g on g.reservation_id=b.id and g.line_number=l.n
  join nights d on d.night>=b.arrival and (d.night<b.departure or (d.night<d.today and g.arrived_at is not null))
  where case when d.night<d.today then (g.arrived_at at time zone 'Asia/Kolkata')::date<=d.night
    and (g.departed_at is null or (g.departed_at at time zone 'Asia/Kolkata')::date>d.night)
    else a.id is not null and b.status in ('confirmed','checked_in','partially_completed') end
), daily as (
  select n.night,case when n.night<n.today then 'Actual' else 'Forecast' end basis,
    (select count(*) from public.rooms u where u.property_id=hotel and u.active
      and not exists(select from atithi_private.room_allocations a where a.room_id=u.id and a.booking_id is null
        and a.reservation_id is null and a.nights @> n.night)) capacity,
    count(s.night) used,coalesce(sum(s.amount),0.00) revenue
  from nights n left join sold s using(night) group by n.night,n.today
), performance as (
  select basis,sum(used) used,sum(capacity) capacity,round(sum(revenue),2)::text revenue,
    round(100.0*sum(used)/nullif(sum(capacity),0),1) occupancy,
    round(sum(revenue)/nullif(sum(used),0),2)::text adr,
    round(sum(revenue)/nullif(sum(capacity),0),2)::text revpar
  from daily group by basis
), mix as (
  select source,room_type,count(*) nights,round(sum(amount),2)::text revenue from sold group by source,room_type
)
select jsonb_build_object('hotel',hotel,'name',(select name from atithi_private.properties where id=hotel),
  'start',first_day,'end',last_day,
  'performance',(select jsonb_agg(to_jsonb(p) order by basis) from performance p),
  'mix',coalesce((select jsonb_agg(to_jsonb(m) order by source,room_type) from mix m),'[]'),
  'rows',coalesce((select jsonb_agg(to_jsonb(l)||jsonb_build_object('advance',advance::text,'offline',offline::text,
    'refunded',refunded::text,'total',total::text,'due',due::text) order by arrival,id) from ledger l),'[]'),
  'totals',(select jsonb_build_object('advance',coalesce(sum(advance),0.00)::text,
    'offline',coalesce(sum(offline),0.00)::text,'refunded',coalesce(sum(refunded),0.00)::text,
    'net',coalesce(sum(advance+offline-refunded),0.00)::text,'due',coalesce(sum(due),0.00)::text,
    'cancelled',count(*) filter(where status='cancelled'),'no_shows',coalesce(sum(no_shows),0),
    'failures',coalesce(sum(failures),0)) from ledger));
$$;
revoke all on function atithi_private.hotel_report(uuid,date,date) from public,anon,authenticated,service_role;

create function public.atithi_operations(caller uuid,op text,args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  hotel uuid:=(args->>'hotel')::uuid;
  target uuid:=(args->>'target')::uuid;
  token uuid:=(args->>'request')::uuid;
  first_day date:=(args->>'start')::date;
  last_day date:=(args->>'end')::date;
  explanation text:=nullif(btrim(args->>'reason'),'');
  prior atithi_private.operator_events%rowtype;
begin
  if not public.atithi_access_enabled(caller) or not exists(select from atithi_private.verified_accounts where id=caller) then
    raise sqlstate 'PT403' using message='Verified account access required.';
  end if;
  if op in ('report','export') then
    if not exists(select from atithi_private.active_memberships m join atithi_private.properties p on p.id=m.property_id
      where m.user_id=caller and p.id=hotel and p.status<>'draft' and m.role in ('owner','manager')) then
      raise sqlstate 'PT403' using message='Reports require owner or manager access for this hotel.';
    end if;
    if first_day is null or last_day is null or last_day-first_day not between 0 and 365 then
      raise sqlstate 'PT400' using message='Choose one to 366 days.';
    end if;
    return atithi_private.hotel_report(hotel,first_day,last_day);
  end if;
  if not exists(select from atithi_private.operators where user_id=caller) then
    raise sqlstate 'PT403' using message='Platform operator access required.';
  end if;
  if op='overview' then
    return jsonb_build_object(
      'hotels',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'status',p.status,
        'location',concat_ws(', ',p.locality,p.state),'paused',p.platform_paused,'revision',p.revision,
        'original',d.original) order by p.name,p.id) from atithi_private.properties p
        left join atithi_private.duplicate_listings d on d.property_id=p.id),'[]'),
      'accounts',(select count(*) from atithi_private.verified_accounts),
      'bookings',(select count(*) from atithi_private.reservations where status in ('confirmed','checked_in','partially_completed','completed')),
      'failed_mail',(select count(*) from atithi_private.alerts where delivery='failed'),
      'destinations',coalesce((select jsonb_agg(to_jsonb(d) order by priority,city) from atithi_private.destinations d),'[]'),
      'exceptions',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'hotel',p.name,'refund',r.refund_state,
        'provider',r.refund_id,'attempts',r.attempts,'failures',(select count(*) from atithi_private.failed_payments f where f.reservation_id=r.id),
        'advance',r.snapshot->>'advance') order by r.created_at desc)
        from atithi_private.reservations r join atithi_private.properties p on p.id=r.property_id
        where r.refund_state in ('queued','pending','failed') or
          (r.paid_at is null and exists(select from atithi_private.failed_payments f where f.reservation_id=r.id))),'[]'),
      'events',coalesce((select jsonb_agg(to_jsonb(e) order by recorded_at desc) from
        (select actor,action,reason,details,recorded_at from atithi_private.operator_events order by recorded_at desc limit 50) e),'[]'));
  elsif op='account' then
    return coalesce((select jsonb_build_object('id',id,'email',email,'enabled',public.atithi_access_enabled(id),
      'protected',exists(select from atithi_private.operators where user_id=id))
      from atithi_private.verified_accounts where email=lower(btrim(args->>'email')) limit 1),'{}');
  end if;
  if explanation is null or length(explanation)>500 or token is null then
    raise sqlstate 'PT400' using message='Supply a reason and request reference.';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(token::text,0));
  select * into prior from atithi_private.operator_events where request=token;
  if found then
    if prior.actor<>caller or prior.action<>op or prior.details<>(args-'reason'-'request') or prior.reason<>explanation then
      raise sqlstate 'PT409' using message='Request reference already used.';
    end if;
    return '{"ok":true}';
  end if;
  if op in ('pause','clear','flag','dismiss') then
    perform 1 from atithi_private.properties where id=hotel and revision=(args->>'revision')::int for update;
    if not found then raise sqlstate 'PT409' using message='Listing changed. Refresh before proceeding.'; end if;
    if op='pause' then
      update atithi_private.properties set status='paused',platform_paused=true,revision=revision+1
        where id=hotel and status<>'draft' and not platform_paused;
    elsif op='clear' then
      update atithi_private.properties set platform_paused=false,revision=revision+1 where id=hotel and platform_paused;
    elsif op='flag' then
      insert into atithi_private.duplicate_listings(property_id,original)
        select hotel,id from atithi_private.properties where id=target and id<>hotel on conflict do nothing;
    else
      delete from atithi_private.duplicate_listings where property_id=hotel and original=target;
    end if;
  elsif op='suspend' then
    insert into atithi_private.suspensions(user_id) select id from atithi_private.verified_accounts
      where id=target and not exists(select from atithi_private.operators where user_id=target) on conflict do nothing;
  elsif op='restore' then
    delete from atithi_private.suspensions where user_id=target;
  elsif op='retry' then
    -- Keep provider reference and reservation idempotency key. The worker owns provider calls.
    update atithi_private.reservations set attempts=0,retry_at=now(),
      refund_state=case when refund_id is null then 'queued' else 'pending' end
      where id=target and refund_state='failed' and payment_id is not null;
  elsif op='destination' then
    insert into atithi_private.destinations(city,district,state,priority)
      values(args->>'city',args->>'district',args->>'state',(args->>'priority')::int)
      on conflict(city,district,state) do update set priority=excluded.priority;
  elsif op='remove' then
    delete from atithi_private.destinations where city=args->>'city' and district=args->>'district'
      and state=args->>'state' and priority=(args->>'priority')::int;
  else raise sqlstate 'PT400' using message='Unknown operator action.';
  end if;
  if not found then raise sqlstate 'PT409' using message='Action unavailable or already applied. Refresh and review.'; end if;
  insert into atithi_private.operator_events(request,actor,action,reason,details)
    values(token,caller,op,explanation,args-'reason'-'request');
  return '{"ok":true}';
end;
$$;
revoke all on function public.atithi_access_enabled(uuid),public.atithi_failed_payment(text,text),
  public.atithi_operations(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.atithi_access_enabled(uuid),public.atithi_failed_payment(text,text),
  public.atithi_operations(uuid,text,jsonb) to service_role;
