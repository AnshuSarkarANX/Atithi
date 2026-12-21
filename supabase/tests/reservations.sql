begin;
set local lock_timeout = '5s';

do $test$
declare
  guest uuid := gen_random_uuid();
  other_guest uuid := gen_random_uuid();
  room uuid := gen_random_uuid();
  category uuid := gen_random_uuid();
  second_room uuid := gen_random_uuid();
  second_category uuid := gen_random_uuid();
  meal uuid := gen_random_uuid();
  alternate uuid := gen_random_uuid();
  both_lunches jsonb;
  key uuid := gen_random_uuid();
  arrival date := (now() at time zone 'Asia/Kolkata')::date + 10;
  selection jsonb;
  preview jsonb;
  held jsonb;
  hold_started timestamptz;
  replacement jsonb;
  role_name text;
begin
  foreach role_name in array array['anon','authenticated'] loop
    if has_function_privilege(role_name,'public.atithi_reserve(uuid,jsonb,uuid,text)','EXECUTE')
      or has_function_privilege(role_name,'public.atithi_my_bookings(uuid,uuid)','EXECUTE') then
      raise exception 'Browser role can call a reservation RPC';
    end if;
  end loop;
  if not exists (select 1 from cron.job where jobname='atithi-expire-holds' and active) then
    raise exception 'Automatic cleanup is not scheduled';
  end if;
  insert into auth.users(id,email,email_confirmed_at) values (guest,guest::text||'@example.invalid',now()),
    (other_guest,other_guest::text||'@example.invalid',now());
  insert into auth.identities(user_id,provider_id,provider,identity_data)
    select id,id::text,'google',jsonb_build_object('email',email,'email_verified',true) from auth.users where id in (guest,other_guest);
  insert into atithi_private.room_categories(id,name) values(category,category::text);
  insert into public.rooms(id,code,name,capacity,nightly_rate_inr,category_id) values(room,room::text,'Test twin',2,101.05,category);
  insert into atithi_private.room_categories(id,name,advance_booking_enabled,advance_percent)
    values(second_category,second_category::text,true,0);
  insert into public.rooms(id,code,name,capacity,nightly_rate_inr,category_id)
    values(second_room,second_room::text,'Single',2,101.05,second_category);
  insert into public.meal_options(id,code,name,price_per_serving_inr,category) values
    (meal,meal::text,'Test lunch',2.03,'Lunch'),(alternate,alternate::text,'Other lunch',3,'Lunch');
  both_lunches := jsonb_build_object(meal::text,1,alternate::text,1);
  update atithi_private.inventory_settings set hold_minutes=30,max_stay_nights=1;
  selection := jsonb_build_object('room_id',room,'check_in',arrival,'check_out',arrival+2,'guests',2,
    'guest_name','Synthetic guest','special_requirements','Late arrival','meals',jsonb_build_object(meal::text,3));
  begin
    perform public.atithi_reserve(guest,selection);
    raise exception 'Disabled category accepted a quote';
  exception when sqlstate 'PT409' then null; end;
  update atithi_private.room_categories set advance_booking_enabled=true,advance_percent=10 where id=category;
  begin
    perform public.atithi_reserve(guest,selection || jsonb_build_object('meals',both_lunches,
      'meal_plan',jsonb_build_object(arrival::text,both_lunches)));
    raise exception 'Same-day duplicate lunch accepted';
  exception when sqlstate 'PT400' then null; end;
  begin
    perform public.atithi_reserve(guest,selection || jsonb_build_object('meals',both_lunches));
    raise exception 'Undated duplicate lunch accepted';
  exception when sqlstate 'PT400' then null; end;
  perform public.atithi_reserve(guest,selection || jsonb_build_object('meals',both_lunches,'meal_plan',
    jsonb_build_object('daily',jsonb_build_object(meal::text,1),(arrival+1)::text,jsonb_build_object(alternate::text,1))));
  preview := public.atithi_reserve(guest,selection);
  if (preview->'quote'->>'advance_inr')::numeric <> 20.82 then raise exception 'Wrong category advance'; end if;
  update atithi_private.room_categories set advance_percent=25 where id=category;
  if (public.atithi_reserve(guest,selection || jsonb_build_object('room_id',second_room))->'quote'->>'advance_inr')::numeric
    is distinct from 0 then raise exception 'One category changed the advance on another'; end if;
  begin
    perform public.atithi_reserve(guest,selection,key,preview->>'version');
    raise exception 'Held with obsolete category percentage';
  exception when sqlstate 'PT409' then null; end;
  preview := public.atithi_reserve(guest,selection);
  if not (preview->'quote' @> '{"room_total_inr":202.10,"meal_total_inr":6.09,"total_inr":208.19,"advance_inr":52.05,"nights":2}') then
    raise exception 'Wrong quote %',preview;
  end if;
  if exists (select from public.bookings where room_id=room) then raise exception 'Preview occupied room'; end if;
  begin
    perform public.atithi_reserve(guest,selection || jsonb_build_object('meals',jsonb_build_object(meal::text,0)));
    raise exception 'Invalid servings accepted';
  exception when sqlstate 'PT400' then null; end;
  begin
    perform public.atithi_reserve(guest,selection || '{"guests":3}');
    raise exception 'Room capacity was ignored';
  exception when sqlstate 'PT409' then null; end;
  update public.meal_options set price_per_serving_inr=3.03 where id=meal;
  begin
    perform public.atithi_reserve(guest,selection,key,preview->>'version');
    raise exception 'Obsolete price accepted';
  exception when sqlstate 'PT409' then null; end;
  preview := public.atithi_reserve(guest,selection);
  hold_started := clock_timestamp();
  selection := selection || jsonb_build_object('meal_plan',jsonb_build_object(
    arrival::text,jsonb_build_object(meal::text,2),(arrival+1)::text,jsonb_build_object(meal::text,1)));
  begin
    perform public.atithi_reserve(guest,selection,key,preview->>'version');
    raise exception 'Old quote accepted an altered meal schedule';
  exception when sqlstate 'PT409' then null; end;
  preview := public.atithi_reserve(guest,selection);
  held := public.atithi_reserve(guest,selection,key,preview->>'version');
  if public.atithi_my_bookings(guest,(held->>'id')::uuid)->0->'meal_plan' is distinct from selection->'meal_plan' then
    raise exception 'Booked meal dates missing from guest booking';
  end if;
  if not ((held->>'hold_expires_at')::timestamptz between hold_started + interval '30 minutes'
      and clock_timestamp() + interval '30 minutes') then raise exception 'Incorrect hold duration'; end if;
  if held->>'status' <> 'held' or held->'quote' is distinct from preview->'quote'
     or held->>'guest_email' <> guest::text||'@example.invalid' then raise exception 'Invalid stored hold'; end if;
  update atithi_private.room_categories set advance_booking_enabled=false where id=category;
  if public.atithi_reserve(guest,selection,key,preview->>'version') is distinct from held then
    raise exception 'Replay changed the hold';
  end if;
  update atithi_private.room_categories set advance_booking_enabled=true where id=category;
  begin
    perform public.atithi_reserve(guest,selection || '{"guests":1}',key,preview->>'version');
    raise exception 'Key reused with different data';
  exception when sqlstate 'PT409' then null; end;
  if public.atithi_my_bookings(other_guest,(held->>'id')::uuid) <> '[]'
    or public.atithi_my_bookings(other_guest) <> '[]' then raise exception 'Cross-guest disclosure'; end if;
  if public.atithi_availability(arrival,arrival+2,1)->'rooms' @> jsonb_build_array(jsonb_build_object('id',room)) then
    raise exception 'Active hold was searchable';
  end if;
  perform public.atithi_reserve(other_guest,(selection - 'meal_plan') || jsonb_build_object('check_in',arrival+2,'check_out',arrival+3));
  update public.bookings set hold_expires_at=now()-interval '1 second' where id=(held->>'id')::uuid;
  if public.atithi_my_bookings(guest)->0->>'status' <> 'expired' or not (
    public.atithi_availability(arrival,arrival+2,2)->'rooms' @> jsonb_build_array(jsonb_build_object('id',room))) then
    raise exception 'Expired hold remained active before scheduled cleanup';
  end if;
  replacement := public.atithi_reserve(other_guest,selection,gen_random_uuid(),preview->>'version');
  if replacement->>'status' <> 'held' or (select status from public.bookings where request_id=key) <> 'expired' then
    raise exception 'Expired inventory was not reclaimed';
  end if;
  if public.atithi_reserve(guest,selection,key,preview->>'version')->>'status' <> 'expired' then
    raise exception 'Retry revived an expired hold';
  end if;
  update public.bookings set hold_expires_at=now()-interval '1 second' where id=(replacement->>'id')::uuid;
  perform atithi_private.expire_holds();
  if exists(select from public.bookings where room_id=room and status='held') then
    raise exception 'Cleanup left expired holds active';
  end if;
end;
$test$;
rollback;
