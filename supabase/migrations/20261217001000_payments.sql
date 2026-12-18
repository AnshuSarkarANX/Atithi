-- Marketplace only. Legacy payment and hold records remain untouched.
alter table atithi_private.reservations
  drop constraint reservations_status_check,
  add check(status in ('held','awaiting_approval','confirmed','expired','declined','cancelled')),
  add column decision_by timestamptz,
  add column reason text,
  add column order_id text unique,
  add column ordering_until timestamptz,
  add column payment_id text unique,
  add column paid_at timestamptz,
  add column refund_state text not null default 'none' check(refund_state in ('none','queued','pending','processed','failed')),
  add column refund_id text unique,
  add column attempts integer not null default 0,
  add column retry_at timestamptz default now(),
  add check((payment_id is null)=(paid_at is null)),
  add check(refund_state='none' or payment_id is not null),
  add check(status<>'awaiting_approval' or decision_by is not null);
create index hotel_stay_status on atithi_private.reservations(property_id,status,decision_by);
create table atithi_private.payment_events(
  property_id uuid not null,
  reservation_id uuid not null,
  kind text not null,
  actor uuid,
  amount numeric(18,2) not null check(amount>=0),
  recorded_at timestamptz not null default clock_timestamp(),
  primary key(reservation_id,kind),
  foreign key(property_id,reservation_id) references atithi_private.reservations(property_id,id)
);
revoke all on atithi_private.payment_events from public,anon,authenticated,service_role;

create function atithi_private.transition_stay(target uuid, next_status text, actor_id uuid,
  refund boolean default false, explanation text default null)
returns void language plpgsql set search_path='' as $$
declare
  r atithi_private.reservations%rowtype;
begin
  update atithi_private.reservations set status=next_status,reason=explanation,
    decision_by=case when next_status='awaiting_approval' then clock_timestamp()+interval '2 hours' else decision_by end,
    refund_state=case when refund and payment_id is not null then 'queued' else refund_state end
    where id=target returning * into strict r;
  if next_status in ('confirmed','awaiting_approval') then
    update atithi_private.room_allocations set expires_at=case when next_status='awaiting_approval' then r.decision_by end
      where reservation_id=target;
    if (select count(*) from atithi_private.room_allocations where reservation_id=target)<>jsonb_array_length(r.snapshot->'lines') then
      raise sqlstate 'PT409' using message='Room allocations changed. Check booking status.';
    end if;
  else
    delete from atithi_private.room_allocations where reservation_id=target;
  end if;
  insert into atithi_private.payment_events(property_id,reservation_id,kind,actor,amount)
    values(r.property_id,target,next_status,actor_id,0);
end;
$$;
revoke all on function atithi_private.transition_stay(uuid,text,uuid,boolean,text) from public,anon,authenticated,service_role;

-- Finish a zero-advance submission inside the original allocation transaction.
alter function public.atithi_checkout(uuid,jsonb,uuid,text) set schema atithi_private;
revoke all on function atithi_private.atithi_checkout(uuid,jsonb,uuid,text) from public,anon,authenticated,service_role;
create function public.atithi_checkout(caller_id uuid, selection jsonb, request_key uuid, reviewed text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  result jsonb := atithi_private.atithi_checkout(caller_id,selection,request_key,reviewed);
  r atithi_private.reservations%rowtype;
begin
  if request_key is not null then
    select * into strict r from atithi_private.reservations where id=(result->>'id')::uuid for update;
    if r.status='held' and r.expires_at>clock_timestamp() and (r.snapshot->>'advance')::numeric=0 then
      perform atithi_private.transition_stay(r.id,case when r.snapshot->>'confirmation'='instant'
        then 'confirmed' else 'awaiting_approval' end,caller_id);
    end if;
  end if;
  return result;
end;
$$;
revoke all on function public.atithi_checkout(uuid,jsonb,uuid,text) from public,anon,authenticated;
grant execute on function public.atithi_checkout(uuid,jsonb,uuid,text) to service_role;

create or replace function atithi_private.expire_holds() returns void language plpgsql set search_path='' as $$
declare target uuid;
begin
  update public.bookings set status='expired' where status='held' and hold_expires_at<=statement_timestamp();
  for target in select id from atithi_private.reservations where
    (status='held' and expires_at<=statement_timestamp()) or
    (status='awaiting_approval' and decision_by<=statement_timestamp()) order by id for update skip locked loop
    perform atithi_private.transition_stay(target,'expired',null,true);
  end loop;
end;
$$;

create function atithi_private.payment_info(r atithi_private.reservations)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('decision_by',r.decision_by,'reason',r.reason,'paid_at',r.paid_at,
    'ordered',r.order_id is not null,'refund',r.refund_state,'events',(
      select coalesce(jsonb_agg(jsonb_build_object('kind',kind,'at',recorded_at,'amount',amount::text)
        order by recorded_at),'[]') from atithi_private.payment_events where reservation_id=r.id));
$$;
revoke all on function atithi_private.payment_info(atithi_private.reservations) from public,anon,authenticated,service_role;

create function public.atithi_payments(caller uuid, op text, args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  r atithi_private.reservations%rowtype;
  hotel uuid := (args->>'hotel')::uuid;
  target uuid := (args->>'id')::uuid;
  due numeric;
  eligible boolean;
  reason_text text := nullif(btrim(args->>'reason'),'');
  result jsonb;
  moment timestamptz;
begin
  if op='work' and caller is null then
    perform atithi_private.expire_holds();
    return (select coalesce(jsonb_agg(job),'[]') from (
      select id,order_id,refund_state from atithi_private.reservations
      where (refund_state in ('queued','pending') and retry_at<=now())
         or (retry_at<=now() and order_id is not null and payment_id is null and expires_at>now()-interval '24 hours')
      order by (refund_state in ('queued','pending')) desc,retry_at limit 30
    ) job);
  end if;
  if op in ('ledger','approve','decline','hotel_cancel') then
    if not exists(select from atithi_private.active_memberships where property_id=hotel and user_id=caller
      and role in ('owner','manager')) then raise sqlstate 'PT403' using message='Hotel manager access required.'; end if;
    if op='ledger' then
      return (select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.payload->>'name',
        'arrival',b.payload->>'check_in','departure',b.payload->>'check_out','advance',b.snapshot->>'advance',
        'deadline',b.snapshot->'deadline','status',case
          when b.status='held' and b.expires_at<=statement_timestamp() then 'expired'
          when b.status='awaiting_approval' and b.decision_by<=statement_timestamp() then 'expired'
          else b.status end) || atithi_private.payment_info(b)
        order by (b.status='awaiting_approval') desc,b.decision_by,b.created_at desc),'[]')
        from atithi_private.reservations b where b.property_id=hotel);
    end if;
    select * into r from atithi_private.reservations where id=target and property_id=hotel for update;
  elsif caller is not null and op in ('order','lookup','preview','cancel') then
    select * into r from atithi_private.reservations where id=target and guest_id=caller for update;
  elsif caller is null and op in ('bind','capture','refund','settle','check') then
    select * into r from atithi_private.reservations where
      case when op='capture' then order_id=args->>'order' else id=target end for update;
  else raise sqlstate 'PT403' using message='Access denied.'; end if;
  if r.id is null then raise sqlstate 'PT404' using message='Booking unavailable.'; end if;
  target := r.id;
  due := (r.snapshot->>'advance')::numeric;
  moment := clock_timestamp();
  if (r.status='held' and r.expires_at<=moment) or (r.status='awaiting_approval' and r.decision_by<=moment) then
    perform atithi_private.transition_stay(target,'expired',null,true);
    select * into r from atithi_private.reservations where id=target;
  end if;
  result := jsonb_build_object('id',target,'order',r.order_id,'amount',due::text);
  if op='lookup' then return result; end if;
  if op='check' then
    update atithi_private.reservations set retry_at=moment+interval '2 minutes' where id=target;
    return result;
  end if;
  if op='order' and r.status='held' and due>0 then
    if r.order_id is null then
      if r.ordering_until>moment then raise sqlstate 'PT409' using message='Order creation pending. Retry shortly.'; end if;
      update atithi_private.reservations set ordering_until=moment+interval '45 seconds' where id=target;
    end if;
    return result;
  elsif op='bind' and r.status='held' and due>0 and r.order_id is null and args->>'order' like 'order_%' then
    update atithi_private.reservations set order_id=args->>'order' where id=target;
    insert into atithi_private.payment_events(property_id,reservation_id,kind,actor,amount)
      values(r.property_id,target,'order',r.guest_id,due);
    return result || jsonb_build_object('order',args->>'order');
  elsif op='capture' then
    if due<=0 or args->>'currency' is distinct from 'INR' or (args->>'paise')::numeric is distinct from due*100
      or args->>'payment' is null then raise sqlstate 'PT409' using message='Payment does not match order.'; end if;
    if r.payment_id is not null then
      if r.payment_id<>args->>'payment' then raise sqlstate 'PT409' using message='Payment already recorded.'; end if;
    else
      update atithi_private.reservations set payment_id=args->>'payment',paid_at=moment,
        refund_state=case when status='held' then 'none' else 'queued' end,retry_at=moment where id=target;
      insert into atithi_private.payment_events(property_id,reservation_id,kind,amount)
        values(r.property_id,target,'captured',due);
      if r.status='held' then
        perform atithi_private.transition_stay(target,case when r.snapshot->>'confirmation'='instant'
          then 'confirmed' else 'awaiting_approval' end,null);
      end if;
    end if;
  elsif op='refund' then
    if r.refund_state not in ('queued','pending') or r.retry_at>moment then return null; end if;
    if r.attempts>=10 then
      update atithi_private.reservations set refund_state='failed' where id=target;
      return null;
    end if;
    update atithi_private.reservations set attempts=attempts+1,
      retry_at=moment+least(3600,30*power(2,attempts))*interval '1 second' where id=target;
    return result || jsonb_build_object('payment',r.payment_id,'refund',r.refund_id);
  elsif op='settle' and r.refund_state in ('queued','pending') and args->>'state' in ('processed','pending','failed')
     and (r.refund_id is null or r.refund_id=args->>'refund') then
    update atithi_private.reservations set refund_state=args->>'state',refund_id=args->>'refund' where id=target;
    insert into atithi_private.payment_events(property_id,reservation_id,kind,amount)
      values(r.property_id,target,'refund_'||(args->>'state'),due) on conflict do nothing;
  elsif op='approve' and r.status='awaiting_approval' then
    perform atithi_private.transition_stay(target,'confirmed',caller);
  elsif op in ('decline','hotel_cancel') and length(reason_text) between 1 and 500 and
    ((op='decline' and r.status='awaiting_approval') or (op='hotel_cancel' and r.status='confirmed')) then
    perform atithi_private.transition_stay(target,case when op='decline' then 'declined' else 'cancelled' end,caller,true,reason_text);
  elsif op in ('preview','cancel') and r.status in ('held','awaiting_approval','confirmed') then
    eligible := r.status<>'confirmed' or coalesce(moment<(r.snapshot->>'deadline')::timestamptz,false);
    result := jsonb_build_object('status',r.status,'refund',case when eligible and r.payment_id is not null then due::text else '0.00' end);
    if op='preview' then return result; end if;
    if args->'preview' is distinct from result then raise sqlstate 'PT409' using message='Cancellation terms changed. Check again.'; end if;
    perform atithi_private.transition_stay(target,'cancelled',caller,eligible);
  else raise sqlstate 'PT409' using message='Booking status changed. Refresh before continuing.'; end if;
  return jsonb_build_object('id',target);
end;
$$;
revoke all on function public.atithi_payments(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.atithi_payments(uuid,text,jsonb) to service_role;

create or replace function public.atithi_guest_stays(caller_id uuid, booking_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  with stays as (
    select b.created_at,b.id,old.value || jsonb_build_object('hotel',p.name) as item
    from jsonb_array_elements(public.atithi_my_bookings(caller_id,booking_id)) old(value)
    join public.bookings b on b.id=(old.value->>'id')::uuid
    join atithi_private.properties p on p.id=b.property_id
    union all
    select r.created_at,r.id,jsonb_build_object('id',r.id,'hotel',snapshot->>'hotel','stay',snapshot,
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
    'activity',stats.counts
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
      select status,(v.payload->>'check_in')::date,(v.payload->>'check_out')::date,jsonb_array_length(snapshot->'lines')
        from atithi_private.reservations v where property_id=p.id and
        (status='confirmed' or (status='awaiting_approval' and decision_by>statement_timestamp()))
    ) stays
  ) stats;
  return result || jsonb_build_object('hotels',hotels,'as_of',statement_timestamp());
end;
$$;
revoke all on function public.atithi_team(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.atithi_team(uuid,text,jsonb) to service_role;
